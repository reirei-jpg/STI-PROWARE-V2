<?php

use App\Enums\StockCorrectionReason;
use App\Enums\StockMovementType;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\StockMovement;
use App\Models\User;
use Inertia\Testing\AssertableInertia as Assert;

/*
 * Stock In > Stock Adjustments (redone 1 Dec 2026): the products; View shows
 * a product's sizes, Edit adjusts several of them at once.
 */

beforeEach(function () {
    $this->specialist = User::factory()->specialist()->create(['name' => 'Carlo Mendoza']);
    $this->product = Product::factory()->create(['name' => 'STI Polo']);
    $this->medium = ProductVariant::factory()->for($this->product)
        ->create(['combination' => 'Size: M', 'choices' => [['option' => 'Size', 'choice' => 'M']], 'estore_item_code' => 'POLO-M', 'stock_on_hand' => 10]);
    $this->large = ProductVariant::factory()->for($this->product)
        ->create(['combination' => 'Size: L', 'choices' => [['option' => 'Size', 'choice' => 'L']], 'estore_item_code' => 'POLO-L', 'stock_on_hand' => 5]);
});

test('Stock Adjustments lists the products with their stock, and View or Edit loads a product\'s sizes', function () {
    ProductVariant::factory()->for(Product::factory()->create(['name' => 'STI Tumbler']))->create(['stock_on_hand' => 4]);

    $this->actingAs($this->specialist)->get(route('products.corrections.index'))->assertOk()->assertInertia(fn (Assert $page) => $page
        ->component('products/corrections')
        ->where('products.total', 2)
        ->where('products.data.0.name', 'STI Polo')
        ->where('products.data.0.variants_count', 2)
        ->where('products.data.0.stock', 15)
        ->missing('product_stock'));

    $this->get(route('products.corrections.index', ['search' => 'polo-l']))->assertInertia(fn (Assert $page) => $page->where('products.total', 1));
    $this->get(route('products.corrections.index', ['product' => $this->product->id]))->assertInertia(fn (Assert $page) => $page
        ->reloadOnly('product_stock', fn (Assert $reload) => $reload
            ->where('product_stock.product.name', 'STI Polo')
            ->where('product_stock.product.stock_on_hand', 15)
            ->has('product_stock.variants', 2)));
});

test('Edit adjusts several sizes at once with one Reason, all or none', function () {
    $this->actingAs($this->specialist);
    $adjust = fn (array $data) => $this->post(route('products.corrections.store', $this->product), $data);
    $lost = ['reason' => 'lost', 'items' => [
        ['product_variant_id' => $this->medium->id, 'amount' => '3'],
        ['product_variant_id' => $this->large->id, 'amount' => '1'],
    ]];

    $adjust([...$lost, 'reason' => ''])->assertSessionHasErrors(['reason' => 'Choose the reason for the adjustment.']);
    $adjust(['reason' => 'lost', 'items' => []])->assertSessionHasErrors(['items' => 'Enter a number for at least one size or color.']);
    $adjust(['reason' => 'lost', 'items' => [...$lost['items'], ['product_variant_id' => $this->large->id, 'amount' => '6']]])
        ->assertSessionHasErrors(['items.2.product_variant_id' => 'Each size or color can be adjusted once.']);
    // One size wrong: nothing is saved.
    $adjust(['reason' => 'lost', 'items' => [$lost['items'][0], ['product_variant_id' => $this->large->id, 'amount' => '6']]])
        ->assertSessionHasErrors(['items.1.amount' => 'Only 5 pcs are in stock.']);
    // Another product's size cannot be adjusted here.
    $other = ProductVariant::factory()->create(['stock_on_hand' => 3]);
    $adjust(['reason' => 'lost', 'items' => [['product_variant_id' => $other->id, 'amount' => '1']]])
        ->assertSessionHasErrors(['items.0.product_variant_id' => 'Choose one of this product\'s sizes or colors.']);
    expect(StockMovement::count())->toBe(0);

    // No description needed for Lost.
    $adjust($lost)
        ->assertSessionHasNoErrors()
        ->assertInertiaFlash('toast.message', 'Stock of STI Polo adjusted (Lost): M 10 → 7 pcs (−3 pcs); L 5 → 4 pcs (−1 pc).');

    expect($this->medium->refresh()->stock_on_hand)->toBe(7)
        ->and($this->large->refresh()->stock_on_hand)->toBe(4);
    expect(StockMovement::query()->where('type', StockMovementType::Correction)->get())
        ->toHaveCount(2)
        ->each(fn ($movement) => $movement->reason->toBe(StockCorrectionReason::Lost)->note->toBeNull()->recorded_by->toBe($this->specialist->id));
});

test('Other needs a description of what happened, at least 5 characters', function () {
    $this->actingAs($this->specialist);
    $other = fn (?string $note) => $this->post(route('products.corrections.store', $this->product), ['reason' => 'other', 'note' => $note, 'items' => [['product_variant_id' => $this->medium->id, 'amount' => '9']]]);

    $other('')->assertSessionHasErrors(['note' => 'Describe what happened, since the reason is Other.']);
    $other('mix')->assertSessionHasErrors(['note' => 'Write at least 5 characters.']);
    expect($this->medium->refresh()->stock_on_hand)->toBe(10);

    $other('  One was mixed up with the L pile  ')->assertSessionHasNoErrors();
    expect(StockMovement::sole())->reason->toBe(StockCorrectionReason::Other)->note->toBe('One was mixed up with the L pile')
        ->and($this->medium->refresh()->stock_on_hand)->toBe(9);
});

test('a Recount sets the count on the shelf; added pieces need their eStore price per piece', function () {
    $this->actingAs($this->specialist);
    $recount = fn (array $items) => $this->post(route('products.corrections.store', $this->product), ['reason' => 'recount', 'items' => $items]);

    $recount([['product_variant_id' => $this->medium->id, 'amount' => '10']])
        ->assertSessionHasErrors(['items.0.amount' => 'The stock is already 10 pcs, so nothing would change.']);
    $recount([['product_variant_id' => $this->medium->id, 'amount' => '8'], ['product_variant_id' => $this->large->id, 'amount' => '7']])
        ->assertSessionHasErrors(['items.1.unit_cost' => 'Enter the eStore price per piece of the 2 pcs being added, so every piece has a cost.']);

    $recount([['product_variant_id' => $this->medium->id, 'amount' => '8'], ['product_variant_id' => $this->large->id, 'amount' => '7', 'unit_cost' => '250']])
        ->assertSessionHasNoErrors();

    expect($this->medium->refresh()->stock_on_hand)->toBe(8)
        ->and($this->large->refresh()->stock_on_hand)->toBe(7)
        ->and(StockMovement::query()->where('product_variant_id', $this->large->id)->sole()->cost_centavos)->toBe(2 * 25000);
});

test('Stock Adjustments are the Specialist\'s and the School Admin\'s only', function () {
    $this->actingAs(User::factory()->schoolAdmin()->create())->get(route('products.corrections.index'))->assertOk();

    foreach ([User::factory()->cashier()->create(), User::factory()->student()->create()] as $other) {
        $this->actingAs($other)->get(route('products.corrections.index'))->assertForbidden();
        $this->post(route('products.corrections.store', $this->product), ['reason' => 'lost', 'items' => [['product_variant_id' => $this->medium->id, 'amount' => 1]]])->assertForbidden();
    }

    expect($this->medium->refresh()->stock_on_hand)->toBe(10);
});
