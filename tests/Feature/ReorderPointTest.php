<?php

use App\Enums\ProductStatus;
use App\Enums\StockMovementType;
use App\Models\Product;
use App\Models\ProductPack;
use App\Models\ProductVariant;
use App\Models\Setting;
use App\Models\StockMovement;
use App\Models\User;
use App\Services\Stock\LowStockAlerts;
use App\Services\Stock\ReorderPoints;
use Inertia\Testing\AssertableInertia as Assert;

/*
 * The Reorder Point is set by the Specialist for each size on Edit Product
 * (1 Dec 2026); PROWARE never changes it on its own and only suggests one:
 * pieces used per day × days Head Office takes to deliver + safety stock.
 */

beforeEach(function () {
    $this->specialist = User::factory()->specialist()->create();
});

/**
 * An Available STI Classic Tee (Black / M) with this many pieces, a safety
 * stock of 5, the pieces it sold this many days ago, and the Reorder Point
 * the Specialist set (19 unless given).
 *
 * @param  array<int, int>  $soldDaysAgo  pieces by days ago, e.g. [5 => 30]
 */
function classicTee(int $pieces, array $soldDaysAgo = [], ?ProductPack $pack = null, int $reorderPoint = 19): ProductVariant
{
    $product = Product::factory()->create(['name' => 'STI Classic Tee', 'status' => ProductStatus::Available, 'low_stock_alert_at' => 5]);
    $variant = ProductVariant::factory()->for($product)->create([
        'combination' => 'Color: Black | Size: M',
        'choices' => [['option' => 'Color', 'choice' => 'Black'], ['option' => 'Size', 'choice' => 'M']],
        'estore_item_code' => 'CT-01-BLACK-M',
        'estore_pack_id' => $pack?->id,
        'stock_on_hand' => $pieces,
    ]);

    foreach ($soldDaysAgo as $daysAgo => $sold) {
        StockMovement::factory()->for($variant, 'variant')->create([
            'type' => StockMovementType::Sale,
            'quantity' => -$sold,
            'balance_after' => $pieces,
            'units_received' => null,
            'created_at' => now()->subDays($daysAgo),
        ]);
    }

    app(ReorderPoints::class)->refreshVariant($variant);
    $variant->forceFill(['reorder_point' => $reorderPoint])->save();

    return $variant->refresh();
}

test('the Reorder Point is the Specialist\'s; PROWARE only suggests one from the last 30 days', function () {
    // 30 sold in the last 30 days = 1 a day; 14 days to deliver; 5 safety stock = 19 suggested.
    $tee = classicTee(40, [5 => 20, 25 => 10, 45 => 50], reorderPoint: 8);

    expect($tee->used_last_30_days)->toBe(30)
        ->and($tee->reorder_point)->toBe(8)
        ->and(ReorderPoints::suggestedFor($tee))->toBe(19)
        ->and(ReorderPoints::view($tee))->toMatchArray(['reorder_point' => 8, 'suggested_point' => 19])
        ->and(ReorderPoints::formula($tee))->toBe('Set on Edit Product: 8 pcs. Suggested: 30 pcs used in the last 30 days (1 a day) × 14 days to deliver + 5 pcs safety stock = 19 pcs.');

    // More sales are counted for the suggestion; the Reorder Point stays.
    StockMovement::factory()->for($tee, 'variant')->create(['type' => StockMovementType::Sale, 'quantity' => -30, 'balance_after' => 10, 'units_received' => null]);
    app(ReorderPoints::class)->refreshVariant($tee);

    expect($tee->refresh()->reorder_point)->toBe(8)
        ->and(ReorderPoints::suggestedFor($tee))->toBe(33);
});

test('a size that sold nothing in 30 days is suggested its safety stock', function () {
    $tee = classicTee(40, [60 => 30], reorderPoint: 5);

    expect($tee->reorder_point)->toBe(5)
        ->and(ReorderPoints::formula($tee))->toBe('Set on Edit Product: 5 pcs. Suggested: nothing used in the last 30 days, so the safety stock, 5 pcs.');
});

test('the Specialist sets each size\'s Reorder Point on Edit Product; empty keeps it', function () {
    $tee = classicTee(40, [5 => 30]);
    $photo = $tee->product->photos()->create(['path' => 'products/tee.jpg', 'position' => 0]);
    $form = fn (array $variant) => [
        'name' => 'STI Classic Tee', 'category' => 'proware_merchandise', 'sold_by_piece' => '1', 'price' => '350',
        'status' => 'available', 'low_stock_alert_at' => '5', 'packs' => [], 'photos' => [['id' => $photo->id, 'label' => '']],
        'options' => [['name' => 'Color', 'choices' => ['Black']], ['name' => 'Size', 'choices' => ['M']]],
        'variants' => [['combination' => 'Color: Black | Size: M', 'status' => 'available', 'estore_item_code' => 'CT-01-BLACK-M', 'estore_pack_key' => '', 'price' => '', ...$variant]],
    ];
    $this->actingAs($this->specialist);

    $this->get(route('products.edit', $tee->product))->assertInertia(fn (Assert $page) => $page
        ->where('product.variants.0.reorder_point', '19')
        ->where('product.variants.0.suggested_reorder_point', 19));

    $this->put(route('products.update', $tee->product), $form(['reorder_point' => '-1']))
        ->assertSessionHasErrors(['variants.0.reorder_point' => 'The Reorder Point cannot be below 0.']);
    $this->put(route('products.update', $tee->product), $form(['reorder_point' => '2.5']))
        ->assertSessionHasErrors(['variants.0.reorder_point' => 'Enter the Reorder Point as a whole number of pieces.']);
    expect($tee->refresh()->reorder_point)->toBe(19);

    $this->put(route('products.update', $tee->product), $form(['reorder_point' => '12']))->assertSessionHasNoErrors();
    expect($tee->refresh()->reorder_point)->toBe(12);

    $this->put(route('products.update', $tee->product), $form(['reorder_point' => '']))->assertSessionHasNoErrors();
    expect($tee->refresh()->reorder_point)->toBe(12);
});

test('each size gets a status and a suggested order', function (int $pieces, int $coming, string $status, int $suggested) {
    $tee = classicTee($pieces, [5 => 30]);

    if ($coming > 0) {
        orderWith(['CT-01-BLACK-M' => $coming]);
    }

    expect(ReorderPoints::view($tee, ReorderPoints::onOrder([$tee])[$tee->id] ?? 0))
        ->toMatchArray(['reorder_point' => 19, 'status' => $status, 'suggested' => $suggested, 'on_order' => $coming]);
})->with([
    // Above the Reorder Point of 19.
    'enough' => [20, 0, 'ok', 0],
    // 19 + 30 days of sales (30) - 15 left = 34.
    'at the Reorder Point' => [15, 0, 'reorder', 34],
    'none left' => [0, 0, 'out_of_stock', 49],
    // 20 already coming on an eStore order: 34 - 20 = 14 more.
    'partly on order' => [15, 20, 'reorder', 14],
    'enough on order' => [15, 40, 'on_order', 0],
]);

test('the suggested order is rounded up to the packs Head Office sends', function () {
    $pack = ProductPack::factory()->create(['pieces' => 10]);
    $tee = classicTee(15, [5 => 30], $pack);

    // 34 pieces needed = 4 packs of 10.
    expect(ReorderPoints::view($tee)['suggested'])->toBe(40);
});

test('the Specialist is warned at the Reorder Point, before the safety stock is reached', function () {
    $tee = classicTee(25, [5 => 30]);
    $this->actingAs($this->specialist);

    $this->post(route('products.stock.correct', $tee->product_id), ['product_variant_id' => $tee->id, 'reason' => 'damaged', 'pieces_to_remove' => '6'])
        ->assertSessionHasNoErrors();

    expect($this->specialist->notifications()->sole()->data)->toMatchArray([
        'kind' => 'low_stock',
        'stock_on_hand' => 19,
        'alert_at' => 19,
        'suggested' => 30,
    ]);
});

test('the Products list shows the sizes to reorder with their Reorder Point and suggested order', function () {
    classicTee(15, [5 => 30]);
    classicTee(20, [5 => 30])->product->update(['name' => 'STI Classic Tee Two']);

    $this->actingAs($this->specialist)
        ->get(route('products.index', ['stock' => 'low']))
        ->assertInertia(fn (Assert $page) => $page
            ->where('lowStockCount', 1)
            ->where('products.data.0.name', 'STI Classic Tee')
            ->where('products.data.0.stock_sizes.0.label', 'Black / M')
            ->where('products.data.0.stock_sizes.0.reorder.reorder_point', 19)
            ->where('products.data.0.stock_sizes.0.reorder.status_label', 'Reorder now')
            ->where('products.data.0.stock_sizes.0.reorder.suggested', 34));
});

test('Draft sizes and products not for sale have no Reorder status', function () {
    $tee = classicTee(2, [5 => 30]);

    $tee->forceFill(['status' => ProductStatus::Draft])->save();
    expect(ReorderPoints::view($tee->refresh()))->toBeNull();

    $tee->forceFill(['status' => ProductStatus::Available])->save();
    $tee->product->update(['status' => ProductStatus::Preorder]);
    expect(ReorderPoints::view($tee->refresh()))->toBeNull();
});

test('changing the safety stock changes the suggestion, not the Reorder Point set', function () {
    $tee = classicTee(40, [5 => 30]);

    $tee->product->update(['low_stock_alert_at' => 10]);
    app(LowStockAlerts::class)->rearm($tee->product);

    expect($tee->refresh()->reorder_point)->toBe(19)
        ->and(ReorderPoints::suggestedFor($tee))->toBe(24);
});

test('the Specialist sets the days Head Office takes to deliver on the Maintenance page', function () {
    $tee = classicTee(40, [5 => 30]);
    $this->actingAs($this->specialist);

    $this->get(route('maintenance.index'))
        ->assertInertia(fn (Assert $page) => $page->where('reorderLeadDays.value', 14)->where('reorderLeadDays.changed_by', null));

    $this->from(route('maintenance.index'))
        ->patch(route('maintenance.reorder-lead-days'), ['lead_days' => '7'])
        ->assertRedirect(route('maintenance.index'))
        ->assertInertiaFlash('toast.message', 'Head Office now takes 7 days to deliver. The suggested Reorder Points use it; the Reorder Points set on Edit Product are kept.');

    // 1 a day × 7 days + 5 safety stock is suggested; the one set stays.
    expect($tee->refresh()->reorder_point)->toBe(19)
        ->and(ReorderPoints::suggestedFor($tee))->toBe(12)
        ->and(Setting::integer(Setting::REORDER_LEAD_DAYS, 0))->toBe(7);

    $this->get(route('maintenance.index'))
        ->assertInertia(fn (Assert $page) => $page->where('reorderLeadDays.value', 7)->where('reorderLeadDays.changed_by', $this->specialist->name));
});

test('the delivery days must be a whole number from 1 to 180', function (mixed $days) {
    $this->actingAs($this->specialist)
        ->from(route('maintenance.index'))
        ->patch(route('maintenance.reorder-lead-days'), ['lead_days' => $days])
        ->assertSessionHasErrors(['lead_days' => 'Enter a whole number of days from 1 to 180.']);

    expect(Setting::query()->find(Setting::REORDER_LEAD_DAYS))->toBeNull();
})->with(['empty' => [''], 'zero' => ['0'], 'too many' => ['181'], 'not a number' => ['two weeks'], 'decimal' => ['1.5']]);

test('only the Specialist changes the delivery days', function () {
    foreach ([User::factory()->schoolAdmin()->create(), User::factory()->cashier()->create(), User::factory()->student()->create()] as $user) {
        $this->actingAs($user)->patch(route('maintenance.reorder-lead-days'), ['lead_days' => '7'])->assertForbidden();
    }

    expect(Setting::query()->find(Setting::REORDER_LEAD_DAYS))->toBeNull();
});

test('each night the pieces used are counted again for the suggestion; the Reorder Points set stay', function () {
    $tee = classicTee(15, [5 => 30], reorderPoint: 5);
    // Counted yesterday, before these sales.
    $tee->forceFill(['used_last_30_days' => 0])->save();

    $this->artisan('stock:reorder-points')->assertSuccessful();

    expect($tee->refresh()->reorder_point)->toBe(5)
        ->and($tee->used_last_30_days)->toBe(30)
        ->and($this->specialist->notifications()->count())->toBe(0);
});

test('the first run without notices changes no Reorder Point and sends no notice', function () {
    $tee = classicTee(15, [5 => 30], reorderPoint: 5);

    $this->artisan('stock:reorder-points', ['--without-notices' => true])->assertSuccessful();

    expect($tee->refresh()->reorder_point)->toBe(5)
        ->and($this->specialist->notifications()->count())->toBe(0);
});
