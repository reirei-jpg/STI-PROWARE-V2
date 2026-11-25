<?php

use App\Enums\StockCorrectionReason;
use App\Enums\StockMovementType;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\StockMovement;
use App\Models\User;
use Inertia\Testing\AssertableInertia as Assert;

beforeEach(function () {
    $this->specialist = User::factory()->specialist()->create(['name' => 'Carlo Mendoza']);
    $this->polo = ProductVariant::factory()
        ->for(Product::factory()->create(['name' => 'STI Polo']))
        ->create(['combination' => 'Size: M', 'choices' => [['option' => 'Size', 'choice' => 'M']], 'estore_item_code' => 'POLO-M', 'stock_on_hand' => 10]);
});

/**
 * A correction already made: pieces taken out (negative) or added.
 */
function correctionOf(ProductVariant $variant, int $quantity, StockCorrectionReason $reason, string $note = 'Counted the shelf'): StockMovement
{
    return StockMovement::factory()->for($variant, 'variant')->create([
        'type' => StockMovementType::Correction,
        'quantity' => $quantity,
        'balance_after' => $variant->stock_on_hand,
        'units_received' => null,
        'reason' => $reason,
        'note' => $note,
        'recorded_by' => test()->specialist->id,
    ]);
}

test('Corrections lists every stock correction, newest first, found by product, item code, reason or kind', function () {
    $tumbler = ProductVariant::factory()->for(Product::factory()->create(['name' => 'STI Tumbler']))->create(['stock_on_hand' => 4]);
    correctionOf($this->polo, -2, StockCorrectionReason::Damaged, 'Torn at the seams');
    correctionOf($tumbler, 3, StockCorrectionReason::Recount, 'Found in the back room');
    // Deliveries and sales are not corrections.
    StockMovement::factory()->for($tumbler, 'variant')->create();

    $this->actingAs($this->specialist)->get(route('products.corrections.index'))->assertOk()->assertInertia(fn (Assert $page) => $page
        ->component('products/corrections')
        ->where('corrections.total', 2)
        ->where('corrections.data.0.product_name', 'STI Tumbler')
        ->where('corrections.data.0.quantity', 3)
        ->where('corrections.data.0.balance_before', 1)
        ->where('corrections.data.1.product_name', 'STI Polo')
        ->where('corrections.data.1.variant_label', 'M')
        ->where('corrections.data.1.reason_label', 'Damaged')
        ->where('corrections.data.1.note', 'Torn at the seams')
        ->where('corrections.data.1.recorded_by', 'Carlo Mendoza')
        ->where('corrections.data.1.can_edit', true)
        ->missing('products'));

    $this->get(route('products.corrections.index', ['search' => 'polo-m']))->assertInertia(fn (Assert $page) => $page->where('corrections.total', 1));
    $this->get(route('products.corrections.index', ['search' => 'back room']))->assertInertia(fn (Assert $page) => $page->where('corrections.data.0.product_name', 'STI Tumbler'));
    $this->get(route('products.corrections.index', ['reason' => 'damaged']))->assertInertia(fn (Assert $page) => $page->where('corrections.total', 1));
    $this->get(route('products.corrections.index', ['reason' => 'stolen']))->assertSessionHasErrors(['reason' => 'Choose one of the kinds of correction.']);
});

test('Add Correction loads the products, then the chosen product\'s sizes, and saves with the reason typed', function () {
    $this->actingAs($this->specialist);

    $this->get(route('products.corrections.index'))->assertInertia(fn (Assert $page) => $page
        ->reloadOnly('products', fn (Assert $reload) => $reload->where('products.0.name', 'STI Polo')));
    $this->get(route('products.corrections.index', ['add' => $this->polo->product_id]))->assertInertia(fn (Assert $page) => $page
        ->reloadOnly('add_stock', fn (Assert $reload) => $reload
            ->where('add_stock.product.name', 'STI Polo')
            ->where('add_stock.variants.0.stock_on_hand', 10)));

    $correction = ['product_variant_id' => $this->polo->id, 'reason' => 'lost', 'pieces_to_remove' => '3'];
    $this->post(route('products.corrections.store'), $correction)->assertSessionHasErrors(['note' => 'Type the reason for the correction.']);
    $this->post(route('products.corrections.store'), [...$correction, 'note' => 'gone'])->assertSessionHasErrors(['note' => 'Write at least 5 characters.']);
    $this->post(route('products.corrections.store'), [...$correction, 'pieces_to_remove' => '11', 'note' => 'Missing after the fair'])
        ->assertSessionHasErrors(['pieces_to_remove' => 'Only 10 pcs are in stock.']);
    expect(StockMovement::count())->toBe(0)->and($this->polo->refresh()->stock_on_hand)->toBe(10);

    $this->post(route('products.corrections.store'), [...$correction, 'note' => '  Missing after the fair  '])
        ->assertRedirect(route('products.corrections.index'))
        ->assertInertiaFlash('toast.message', 'Stock of STI Polo (M) corrected: 10 → 7 pcs (−3 pcs). Reason: Lost.');

    expect($this->polo->refresh()->stock_on_hand)->toBe(7)
        ->and(StockMovement::sole())->quantity->toBe(-3)->note->toBe('Missing after the fair')->recorded_by->toBe($this->specialist->id);
});

test('Edit changes only the kind and the typed reason, never the pieces, and records who edited it', function () {
    $correction = correctionOf($this->polo, -2, StockCorrectionReason::Damaged, 'Torn at the seams');
    $this->actingAs($this->specialist);

    $this->patch(route('products.corrections.update', $correction), ['reason' => 'lost', 'note' => ''])
        ->assertSessionHasErrors(['note' => 'Type the reason for the correction.']);
    $this->patch(route('products.corrections.update', $correction), ['reason' => 'given_free', 'note' => 'Given to a student'])
        ->assertSessionHasErrors(['reason' => 'Choose one of the kinds of correction. Free uniforms are recorded on the Free Uniforms page.']);

    // Pieces sent with the edit are ignored: the stock stays as it is.
    $this->patch(route('products.corrections.update', $correction), ['reason' => 'returned_to_head_office', 'note' => 'Sent back with the eStore return', 'quantity' => -9])
        ->assertSessionHasNoErrors()
        ->assertInertiaFlash('toast.message', "The correction of STI Polo (M) on {$correction->created_at->format('M j, Y')} has been updated. Kind: Returned to Head Office.");

    expect($correction->refresh())
        ->reason->toBe(StockCorrectionReason::ReturnedToHeadOffice)
        ->note->toBe('Sent back with the eStore return')
        ->quantity->toBe(-2)
        ->edited_by->toBe($this->specialist->id)
        ->edited_at->not->toBeNull()
        ->and($this->polo->refresh()->stock_on_hand)->toBe(10);

    $this->get(route('products.corrections.index'))->assertInertia(fn (Assert $page) => $page
        ->where('corrections.data.0.edited_by', 'Carlo Mendoza')
        ->where('corrections.data.0.reason_label', 'Returned to Head Office'));
});

test('a correction that added pieces can only become a Recount or Other; old free-uniform ones and other stock changes cannot be edited', function () {
    $added = correctionOf($this->polo, 3, StockCorrectionReason::Recount);
    $this->actingAs($this->specialist);

    $this->patch(route('products.corrections.update', $added), ['reason' => 'damaged', 'note' => 'Torn at the seams'])
        ->assertSessionHasErrors(['reason' => 'Pieces were added in this correction, so its kind can only be Recount or Other.']);
    $this->patch(route('products.corrections.update', $added), ['reason' => 'other', 'note' => 'Found in the back room'])->assertSessionHasNoErrors();

    $free = correctionOf($this->polo, -1, StockCorrectionReason::GivenFree, 'To a student');
    $this->patch(route('products.corrections.update', $free), ['reason' => 'lost', 'note' => 'It was lost'])
        ->assertSessionHasErrors(['reason' => 'This free uniform correction is kept as it was. Free uniforms are recorded on the Free Uniforms page.']);
    expect($free->refresh()->reason)->toBe(StockCorrectionReason::GivenFree);
    $this->get(route('products.corrections.index'))->assertInertia(fn (Assert $page) => $page->where('corrections.data.0.can_edit', false));

    $delivery = StockMovement::factory()->for($this->polo, 'variant')->create();
    $this->patch(route('products.corrections.update', $delivery), ['reason' => 'lost', 'note' => 'It was lost'])->assertNotFound();
});

test('Corrections are the Specialist\'s and the School Admin\'s, like Correct stock', function () {
    $correction = correctionOf($this->polo, -2, StockCorrectionReason::Damaged);

    $this->actingAs(User::factory()->schoolAdmin()->create())->get(route('products.corrections.index'))->assertOk();

    foreach ([User::factory()->cashier()->create(), User::factory()->student()->create()] as $other) {
        $this->actingAs($other)->get(route('products.corrections.index'))->assertForbidden();
        $this->post(route('products.corrections.store'), ['product_variant_id' => $this->polo->id, 'reason' => 'lost', 'pieces_to_remove' => 1, 'note' => 'Lost one'])->assertForbidden();
        $this->patch(route('products.corrections.update', $correction), ['reason' => 'lost', 'note' => 'Lost them'])->assertForbidden();
    }

    expect($correction->refresh()->reason)->toBe(StockCorrectionReason::Damaged);
});
