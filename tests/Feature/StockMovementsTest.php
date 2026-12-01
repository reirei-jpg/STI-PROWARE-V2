<?php

use App\Enums\StockCorrectionReason;
use App\Enums\StockMovementType;
use App\Models\Order;
use App\Models\OrderItem;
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
    $order = Order::factory()->for(User::factory()->student()->create(['name' => 'Juan Dela Cruz']), 'student')->create();
    $item = OrderItem::factory()->for($order)->create(['product_variant_id' => $this->variant->id, 'product_name' => 'STI Bucket Hat', 'quantity' => 5]);
    $move(StockMovementType::Sale, -5, '2026-11-02 10:00', ['order_item_id' => $item->id]);
    $move(StockMovementType::FreePromo, -2, '2026-11-05 10:00', ['recipient_name' => 'Juan Dela Cruz']);
    $move(StockMovementType::Correction, -1, '2026-11-10 10:00', ['reason' => StockCorrectionReason::Damaged, 'note' => 'Torn seam']);
    $move(StockMovementType::Correction, 3, '2026-11-11 10:00', ['reason' => StockCorrectionReason::Recount, 'note' => 'Found 3 in the back room']);
    // Last month: only under All Time (the default).
    $move(StockMovementType::Delivery, 9, '2026-10-20 09:00');
});

test('Stock Movements lists every entry of the period, newest first, with the cards as the filter', function () {
    // All Time by default, from the first stock entry.
    $this->actingAs($this->specialist)->get(route('products.movements.index'))->assertInertia(fn (Assert $page) => $page
        ->where('filters.period', 'all')
        ->where('filters.date_from', '2026-10-20')
        ->where('rows.total', 6)
        ->where('counts.received.entries', 2)
        ->where('counts.received.pieces', 29));

    $this->get(route('products.movements.index', ['period' => 'month']))
        ->assertInertia(fn (Assert $page) => $page
            ->component('products/movements')
            ->where('rows.total', 5)
            ->where('rows.data.0.type_label', 'Adjustment')
            ->where('rows.data.0.reason_label', 'Recount')
            ->where('rows.data.0.details', 'Found 3 in the back room')
            ->where('rows.data.1.reason_label', 'Damaged')
            ->where('rows.data.1.note', 'Damaged: Torn seam')
            ->where('rows.data.2.type_label', 'Issued Free')
            ->where('rows.data.2.details', 'Issued to Juan Dela Cruz')
            ->where('rows.data.3.type_label', 'Sale')
            ->where('rows.data.3.buyer', 'Juan Dela Cruz')
            ->where('rows.data.4.type_label', 'Received')
            ->where('rows.data.4.recorded_by', $this->specialist->name)
            ->where('counts.received.pieces', 20)
            ->where('counts.sold.pieces', 5)
            ->where('counts.free.pieces', 2)
            // Adjustments: pieces taken out and added, apart.
            ->where('counts.adjusted', ['entries' => 2, 'pieces' => 2, 'added' => 3, 'removed' => 1]));

    $this->get(route('products.movements.index', ['period' => 'month', 'group' => 'sold']))
        ->assertInertia(fn (Assert $page) => $page->where('rows.total', 1)->where('rows.data.0.type_label', 'Sale'));
    $this->get(route('products.movements.index', ['period' => 'month', 'search' => 'seam']))
        ->assertInertia(fn (Assert $page) => $page->where('rows.total', 1));
    $this->get(route('products.movements.index', ['group' => 'returned']))
        ->assertSessionHasErrors(['group' => 'Choose Received, Sold, Issued Free or Adjustments.']);
});

test('Stock Movements downloads as a CSV file for Excel, and only the Specialist and the School Admin open it', function () {
    $csv = $this->actingAs($this->specialist)->get(route('products.movements.export', ['group' => 'received']))->assertOk()->streamedContent();

    expect($csv)->toContain('Date,Product,"Size / Color","Item Code",Entry,Pieces,"Balance After",Reference,Buyer,Note,"Recorded By"')
        ->toContain('"STI Bucket Hat"')
        ->toContain(',Received,20,')
        ->not->toContain(',Sale,');

    $this->actingAs(User::factory()->schoolAdmin()->create())->get(route('products.movements.index'))->assertOk();
    $this->actingAs(User::factory()->cashier()->create())->get(route('products.movements.index'))->assertForbidden();
});

test('Stock In > Stock History lists the products, and a link naming one opens its pop-up', function () {
    $this->actingAs($this->specialist)
        ->get(route('products.stock-history', ['search' => 'bucket']))
        ->assertInertia(fn (Assert $page) => $page
            ->component('products/stock-history')
            ->where('products.total', 1)
            ->where('products.data.0.name', 'STI Bucket Hat')
            ->where('products.data.0.stock', 12));

    // A link naming a product (notices, Products, reports) opens its pop-up at once.
    $this->get(route('products.stock-history', ['product' => $this->variant->product_id]))
        ->assertInertia(fn (Assert $page) => $page->where('history.row.name', 'STI Bucket Hat')->where('history.row.stock', 12));

    $this->actingAs(User::factory()->cashier()->create())->get(route('products.stock-history'))->assertForbidden();
});

test('the Stock History pop-up opened in place (e.g. on Products) loads the same data, for the Specialist and the School Admin only', function () {
    $product = $this->variant->product;

    $this->actingAs($this->specialist)->getJson(route('products.stock-history.show', $product))
        ->assertOk()
        ->assertJsonPath('row.name', 'STI Bucket Hat')
        ->assertJsonPath('variant', null)
        ->assertJsonPath('movements.total', 6)
        ->assertJsonPath('movements.data.1.reason_label', 'Recount');
    $this->getJson(route('products.stock-history.show', ['product' => $product, 'variant' => $this->variant->id, 'page' => 1]))
        ->assertJsonPath('variant', $this->variant->id);

    $this->actingAs(User::factory()->schoolAdmin()->create())->getJson(route('products.stock-history.show', $product))->assertOk();
    $this->actingAs(User::factory()->cashier()->create())->getJson(route('products.stock-history.show', $product))->assertForbidden();
});

test('Stock History > View loads the product\'s sizes and every stock entry, for every size or one', function () {
    $product = $this->variant->product;
    $other = ProductVariant::factory()->for($product)->create(['combination' => 'Size: L', 'choices' => [['option' => 'Size', 'choice' => 'L']], 'stock_on_hand' => 2]);
    StockMovement::factory()->for($other, 'variant')->create(['type' => StockMovementType::Delivery, 'quantity' => 2, 'balance_after' => 2]);
    $this->actingAs($this->specialist);

    $this->get(route('products.stock-history'))->assertInertia(fn (Assert $page) => $page->where('history', null));
    $this->get(route('products.stock-history', ['product' => $product->id]))->assertInertia(fn (Assert $page) => $page
        ->reloadOnly('history', fn (Assert $reload) => $reload
            ->where('history.product.name', 'STI Bucket Hat')
            ->has('history.variants', 2)
            ->where('history.variant', null)
            ->where('history.movements.total', 7)
            ->where('history.movements.data.0.type', 'delivery')));

    $this->get(route('products.stock-history', ['product' => $product->id, 'variant' => $this->variant->id]))->assertInertia(fn (Assert $page) => $page
        ->reloadOnly('history', fn (Assert $reload) => $reload
            ->where('history.variant', $this->variant->id)
            ->where('history.movements.total', 6)
            ->where('history.movements.data.1.reason_label', 'Recount')));

    // A size of another product shows every size of this one.
    $stranger = ProductVariant::factory()->create();
    $this->get(route('products.stock-history', ['product' => $product->id, 'variant' => $stranger->id]))->assertInertia(fn (Assert $page) => $page
        ->reloadOnly('history', fn (Assert $reload) => $reload->where('history.variant', null)->where('history.movements.total', 7)));
});
