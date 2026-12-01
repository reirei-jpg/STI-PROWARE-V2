<?php

use App\Enums\StockMovementType;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\StockMovement;
use App\Models\User;
use Carbon\CarbonImmutable;
use Inertia\Testing\AssertableInertia as Assert;

/*
 * Products > Stock Movements (1 Dec 2026): every stock entry, one line each.
 */

beforeEach(function () {
    $this->travelTo(CarbonImmutable::parse('2026-11-24 15:00', 'Asia/Manila'));
    $this->specialist = User::factory()->specialist()->create();
    $this->variant = ProductVariant::factory()->for(Product::factory()->create(['name' => 'STI Bucket Hat']))->create(['stock_on_hand' => 12]);
    $move = fn (StockMovementType $type, int $quantity, string $at, array $more = []) => StockMovement::factory()->for($this->variant, 'variant')->create(['type' => $type, 'quantity' => $quantity, 'balance_after' => 0, 'created_at' => $at, 'recorded_by' => $this->specialist->id, ...$more]);
    $move(StockMovementType::Delivery, 20, '2026-11-02 09:00');
    $move(StockMovementType::Sale, -5, '2026-11-02 10:00');
    $move(StockMovementType::FreePromo, -2, '2026-11-05 10:00', ['recipient_name' => 'Juan Dela Cruz']);
    $move(StockMovementType::Correction, -1, '2026-11-10 10:00', ['note' => 'Torn seam']);
    // Last month: only under All Time (the default).
    $move(StockMovementType::Delivery, 9, '2026-10-20 09:00');
});

test('Stock Movements lists every entry of the period, newest first, with the cards as the filter', function () {
    // All Time by default, from the first stock entry.
    $this->actingAs($this->specialist)->get(route('products.movements.index'))->assertInertia(fn (Assert $page) => $page
        ->where('filters.period', 'all')
        ->where('filters.date_from', '2026-10-20')
        ->where('rows.total', 5)
        ->where('counts.received', ['entries' => 2, 'pieces' => 29]));

    $this->get(route('products.movements.index', ['period' => 'month']))
        ->assertInertia(fn (Assert $page) => $page
            ->component('products/movements')
            ->where('rows.total', 4)
            ->where('rows.data.0.type_label', 'Adjustment')
            ->where('rows.data.0.note', 'Torn seam')
            ->where('rows.data.1.type_label', 'Issued Free')
            ->where('rows.data.1.note', 'Issued to Juan Dela Cruz')
            ->where('rows.data.3.type_label', 'Received')
            ->where('rows.data.3.recorded_by', $this->specialist->name)
            ->where('counts.received', ['entries' => 1, 'pieces' => 20])
            ->where('counts.sold', ['entries' => 1, 'pieces' => 5])
            ->where('counts.free', ['entries' => 1, 'pieces' => 2])
            ->where('counts.adjusted', ['entries' => 1, 'pieces' => 1]));

    $this->get(route('products.movements.index', ['period' => 'month', 'group' => 'sold']))
        ->assertInertia(fn (Assert $page) => $page->where('rows.total', 1)->where('rows.data.0.type_label', 'Sale'));
    $this->get(route('products.movements.index', ['period' => 'month', 'search' => 'seam']))
        ->assertInertia(fn (Assert $page) => $page->where('rows.total', 1));
    $this->get(route('products.movements.index', ['group' => 'returned']))
        ->assertSessionHasErrors(['group' => 'Choose Received, Sold, Issued Free or Adjustments.']);
});

test('Stock Movements downloads as a CSV file for Excel, and only the Specialist and the School Admin open it', function () {
    $csv = $this->actingAs($this->specialist)->get(route('products.movements.export', ['group' => 'received']))->assertOk()->streamedContent();

    expect($csv)->toContain('Date,Product,"Size / Color","Item Code",Entry,Pieces,"Balance After",Reference,Note,"Recorded By"')
        ->toContain('"STI Bucket Hat"')
        ->toContain(',Received,20,')
        ->not->toContain(',Sale,');

    $this->actingAs(User::factory()->schoolAdmin()->create())->get(route('products.movements.index'))->assertOk();
    $this->actingAs(User::factory()->cashier()->create())->get(route('products.movements.index'))->assertForbidden();
});

test('Stock In > Stock History lists the products to choose from, and a product\'s page has every product in its picker', function () {
    $this->actingAs($this->specialist)
        ->get(route('products.stock-history', ['search' => 'bucket']))
        ->assertInertia(fn (Assert $page) => $page
            ->component('products/stock-history')
            ->where('products.total', 1)
            ->where('products.data.0.name', 'STI Bucket Hat')
            ->where('products.data.0.stock', 12));

    $this->get(route('products.stock', $this->variant->product_id))
        ->assertInertia(fn (Assert $page) => $page->has('product_options', 1)->where('product_options.0.name', 'STI Bucket Hat'));

    $this->actingAs(User::factory()->cashier()->create())->get(route('products.stock-history'))->assertForbidden();
});

test('Stock History > View loads the product\'s sizes and every stock entry, for every size or one', function () {
    $product = $this->variant->product;
    $other = ProductVariant::factory()->for($product)->create(['combination' => 'Size: L', 'choices' => [['option' => 'Size', 'choice' => 'L']], 'stock_on_hand' => 2]);
    StockMovement::factory()->for($other, 'variant')->create(['type' => StockMovementType::Delivery, 'quantity' => 2, 'balance_after' => 2]);
    $this->actingAs($this->specialist);

    $this->get(route('products.stock-history'))->assertInertia(fn (Assert $page) => $page->missing('history'));
    $this->get(route('products.stock-history', ['product' => $product->id]))->assertInertia(fn (Assert $page) => $page
        ->reloadOnly('history', fn (Assert $reload) => $reload
            ->where('history.product.name', 'STI Bucket Hat')
            ->has('history.variants', 2)
            ->where('history.variant', null)
            ->where('history.movements.total', 6)
            ->where('history.movements.data.0.type', 'delivery')));

    $this->get(route('products.stock-history', ['product' => $product->id, 'variant' => $this->variant->id]))->assertInertia(fn (Assert $page) => $page
        ->reloadOnly('history', fn (Assert $reload) => $reload
            ->where('history.variant', $this->variant->id)
            ->where('history.movements.total', 5)
            ->where('history.movements.data.0.reason_label', null)));

    // A size of another product shows every size of this one.
    $stranger = ProductVariant::factory()->create();
    $this->get(route('products.stock-history', ['product' => $product->id, 'variant' => $stranger->id]))->assertInertia(fn (Assert $page) => $page
        ->reloadOnly('history', fn (Assert $reload) => $reload->where('history.variant', null)->where('history.movements.total', 6)));
});
