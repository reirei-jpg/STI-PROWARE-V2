<?php

use App\Enums\ProductStatus;
use App\Models\Preorder;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\User;
use App\Notifications\LowStockAlert;
use App\Services\Stock\LowStockAlerts;
use Inertia\Testing\AssertableInertia as Assert;

beforeEach(function () {
    $this->specialist = User::factory()->specialist()->create();
});

/**
 * A variant of a product with this many pieces, warned at 5 by default.
 *
 * @param  array<string, mixed>  $product
 */
function stockedVariant(int $pieces, array $product = []): ProductVariant
{
    return ProductVariant::factory()
        ->for(Product::factory()->create(['name' => 'Chibi Keychain IT', 'status' => ProductStatus::Available, 'low_stock_alert_at' => 5, ...$product]))
        ->create(['estore_item_code' => 'PRCU01-01', 'stock_on_hand' => $pieces]);
}

/**
 * Take pieces out of a variant's stock through Correct stock.
 */
function takeOut(ProductVariant $variant, int $pieces): void
{
    test()->post(route('products.stock.correct', $variant->product_id), [
        'product_variant_id' => $variant->id,
        'reason' => 'damaged',
        'pieces_to_remove' => (string) $pieces,
    ])->assertSessionHasNoErrors();
}

test('the specialist is warned once when a variant falls to the low-stock number', function () {
    $variant = stockedVariant(8);
    $schoolAdmin = User::factory()->schoolAdmin()->create();
    $this->actingAs($this->specialist);

    takeOut($variant, 2);
    expect($this->specialist->notifications()->count())->toBe(0);

    takeOut($variant, 2);
    takeOut($variant, 1);

    expect($this->specialist->notifications()->count())->toBe(1)
        ->and($this->specialist->notifications()->sole()->data)->toBe([
            'kind' => 'low_stock',
            'product_id' => $variant->product_id,
            'product_name' => 'Chibi Keychain IT',
            'stock_on_hand' => 4,
            // The Reorder Point: nothing sold, so the safety stock.
            'alert_at' => 5,
            // Enough to be above the Reorder Point again: 6 - 4.
            'suggested' => 2,
        ])
        ->and($schoolAdmin->notifications()->count())->toBe(0);
});

test('a Coming Soon product that arrives at or below the low-stock number warns the specialist at the delivery', function () {
    $product = Product::factory()->create(['name' => 'STI Intramurals Shirt 2026', 'status' => ProductStatus::Preorder, 'low_stock_alert_at' => 5]);
    $xl = ProductVariant::factory()->for($product)->create(['estore_item_code' => 'PRIS26-01', 'stock_on_hand' => 0]);
    $order = orderWith(['PRIS26-01' => 20]);
    $this->actingAs($this->specialist);

    $this->post(route('deliveries.store'), [...papers(),
        'received_on' => now()->toDateString(),
        'items' => [['purchase_order_item_id' => itemOf($order, 'PRIS26-01'), 'quantity_received' => 2]],
    ])->assertSessionHasNoErrors();

    expect($product->refresh()->status)->toBe(ProductStatus::Available)
        ->and($this->specialist->notifications()->count())->toBe(1)
        ->and($this->specialist->notifications()->sole()->data['stock_on_hand'])->toBe(2)
        ->and($xl->refresh()->low_stock_notified_at)->not->toBeNull();
});

test('pieces set aside for paid preorders at a delivery count as gone for the low-stock warning', function () {
    $variant = stockedVariant(0);
    markPreorderPaid(Preorder::factory()->forVariant($variant)->create(['quantity' => 4]));
    $order = orderWith(['PRCU01-01' => 20]);
    $this->actingAs($this->specialist);

    // 8 arrive, 4 are held for the preorder: 4 free, at or below 5.
    $this->post(route('deliveries.store'), [...papers(),
        'received_on' => now()->toDateString(),
        'items' => [['purchase_order_item_id' => itemOf($order, 'PRCU01-01'), 'quantity_received' => 8]],
    ])->assertSessionHasNoErrors();

    expect($variant->refresh()->preorder_held_pieces)->toBe(4)
        ->and($this->specialist->notifications()->where('type', LowStockAlert::class)->count())->toBe(1);
});

test('after a delivery brings the stock back up, the next drop warns again', function () {
    $variant = stockedVariant(6);
    $order = orderWith(['PRCU01-01' => 20]);
    $this->actingAs($this->specialist);

    takeOut($variant, 2);
    $this->post(route('deliveries.store'), [...papers(),
        'received_on' => now()->toDateString(),
        'items' => [['purchase_order_item_id' => itemOf($order, 'PRCU01-01'), 'quantity_received' => 10]],
    ]);

    expect($variant->refresh()->low_stock_notified_at)->toBeNull();

    takeOut($variant, 12);

    expect($this->specialist->notifications()->get()->pluck('data.stock_on_hand')->sort()->values()->all())->toBe([2, 4]);
});

test('after the warned pieces were sold, a smaller delivery still lets the next drop warn', function () {
    $variant = stockedVariant(10);
    $order = orderWith(['PRCU01-01' => 20]);
    $this->actingAs($this->specialist);

    // Orders hold 6 (4 left: warned at a shelf of 10), then are released.
    $variant->forceFill(['held_pieces' => 6])->save();
    app(LowStockAlerts::class)->check($variant);
    $variant->refresh()->forceFill(['stock_on_hand' => 4, 'held_pieces' => 0])->save();

    // 5 arrive: 9 on the shelf, fewer than the 10 when it was warned.
    $this->post(route('deliveries.store'), [...papers(),
        'received_on' => now()->toDateString(),
        'items' => [['purchase_order_item_id' => itemOf($order, 'PRCU01-01'), 'quantity_received' => 5]],
    ])->assertSessionHasNoErrors();

    expect($variant->refresh()->low_stock_notified_at)->toBeNull();

    takeOut($variant, 5);

    expect($this->specialist->notifications()->count())->toBe(2);
});

test('a recount that finds more pieces lets the next drop warn again', function () {
    $variant = stockedVariant(10);
    $this->actingAs($this->specialist);

    // Warned at a shelf of 10 while orders held 6; then those were released.
    $variant->forceFill(['held_pieces' => 6])->save();
    app(LowStockAlerts::class)->check($variant);
    $variant->refresh()->forceFill(['stock_on_hand' => 4, 'held_pieces' => 0])->save();

    $this->post(route('products.stock.correct', $variant->product_id), [
        'product_variant_id' => $variant->id,
        'reason' => 'recount',
        'actual_count' => '8',
        'unit_cost' => '50',
    ])->assertSessionHasNoErrors();

    expect($variant->refresh()->low_stock_notified_at)->toBeNull();
});

test('orders taking and freeing the last pieces warn only once, until more pieces come in', function () {
    $variant = stockedVariant(6);
    $alerts = app(LowStockAlerts::class);
    $holdFor = function (int $pieces) use ($variant, $alerts): void {
        $variant->refresh()->forceFill(['held_pieces' => $pieces])->save();
        $alerts->check($variant);
    };

    // Orders placed, cancelled and placed again: the free pieces go 3, 6, 3, 6, 3.
    foreach ([3, 0, 3, 0, 3] as $held) {
        $holdFor($held);
    }

    expect($this->specialist->notifications()->count())->toBe(1);

    // A delivery adds pieces: the next drop warns again.
    $variant->refresh()->forceFill(['stock_on_hand' => 16])->save();
    $holdFor(0);
    $holdFor(12);

    expect($this->specialist->notifications()->count())->toBe(2);
});

test('a product warned at 0 is only warned when it runs out', function () {
    $variant = stockedVariant(3, ['low_stock_alert_at' => 0]);
    $this->actingAs($this->specialist);

    takeOut($variant, 2);
    expect($this->specialist->notifications()->count())->toBe(0);

    takeOut($variant, 1);

    expect($this->specialist->notifications()->sole()->data)
        ->toMatchArray(['stock_on_hand' => 0, 'alert_at' => 0]);
});

test('products students cannot buy yet are not watched', function (ProductStatus $status) {
    $variant = stockedVariant(6, ['status' => $status]);
    $this->actingAs($this->specialist);

    takeOut($variant, 5);

    expect($this->specialist->notifications()->count())->toBe(0);
})->with([
    'draft' => [ProductStatus::Draft],
    'preorder' => [ProductStatus::Preorder],
]);

test('lowering the Reorder Point below the stock lets it be warned again', function () {
    $variant = stockedVariant(6);
    $this->actingAs($this->specialist);
    takeOut($variant, 2);

    // Set on Edit Product (1 Dec 2026), which re-arms the warnings.
    $variant->refresh()->forceFill(['reorder_point' => 3])->save();
    app(LowStockAlerts::class)->rearm($variant->product);

    expect($variant->refresh()->low_stock_notified_at)->toBeNull();

    takeOut($variant, 1);

    expect($this->specialist->notifications()->count())->toBe(2);
});

test('opening a low-stock notice shows the product\'s stock history', function () {
    $variant = stockedVariant(5);
    $this->actingAs($this->specialist);
    takeOut($variant, 1);
    $notice = $this->specialist->notifications()->sole();

    $this->post(route('notifications.open', $notice->id))
        ->assertRedirect(route('products.stock-history', ['product' => $variant->product_id]));

    expect($notice->fresh()->read_at)->not->toBeNull();
});

test('the products list marks and filters products that are low on stock', function () {
    stockedVariant(3);
    $plenty = Product::factory()->create(['name' => 'Lanyard']);
    ProductVariant::factory()->for($plenty)->create(['stock_on_hand' => 40]);
    $draft = Product::factory()->create(['name' => 'Anniversary Shirt', 'status' => ProductStatus::Draft]);
    ProductVariant::factory()->for($draft)->create(['stock_on_hand' => 0]);

    $this->actingAs($this->specialist)
        ->get(route('products.index'))
        ->assertInertia(fn (Assert $page) => $page
            ->where('lowStockCount', 1)
            ->where('products.data', fn ($rows) => collect($rows)->pluck('low_stock', 'name')->sortKeys()->all() === [
                'Anniversary Shirt' => false,
                'Chibi Keychain IT' => true,
                'Lanyard' => false,
            ])
        );

    $this->get(route('products.index', ['stock' => 'low']))
        ->assertInertia(fn (Assert $page) => $page
            ->has('products.data', 1)
            ->where('products.data.0.name', 'Chibi Keychain IT')
            ->where('filters.stock', 'low')
        );
});

test('the product form saves the low-stock number', function () {
    $product = Product::factory()->create(['low_stock_alert_at' => 5]);
    ProductVariant::factory()->for($product)->create();
    $this->actingAs($this->specialist);

    $this->get(route('products.edit', $product))
        ->assertInertia(fn (Assert $page) => $page->where('product.low_stock_alert_at', '5'));

    $this->put(route('products.update', $product), [
        'name' => 'Lanyard',
        'sold_by_piece' => '1',
        'price' => '50',
        'status' => 'draft',
        'sale_price' => '',
        'low_stock_alert_at' => '12',
        'category' => 'proware_merchandise', 'store_type' => 'accessories',
        'photos' => [],
        'packs' => [],
        'options' => [],
        'variants' => [['combination' => '', 'estore_item_code' => '', 'estore_pack_key' => '', 'price' => '']],
    ])->assertSessionHasNoErrors();

    expect($product->refresh()->low_stock_alert_at)->toBe(12);
});
