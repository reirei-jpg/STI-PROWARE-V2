<?php

use App\Enums\OrderStatus;
use App\Enums\PreorderStatus;
use App\Enums\ProductStatus;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Preorder;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\User;
use Carbon\CarbonImmutable;
use Inertia\Testing\AssertableInertia as Assert;

beforeEach(function () {
    $this->travelTo(CarbonImmutable::parse('2026-11-25 10:00', 'Asia/Manila'));
    $this->specialist = User::factory()->specialist()->create(['name' => 'Carlo Mendoza']);
});

/**
 * A size of an Available product with this many pieces and Reorder Point.
 */
function sizeAtReorderPoint(string $productName, string $size, int $pieces, int $reorderPoint, ProductStatus $status = ProductStatus::Available): ProductVariant
{
    $product = Product::factory()->create(['name' => $productName, 'status' => $status, 'low_stock_alert_at' => $reorderPoint]);

    return ProductVariant::factory()->for($product)->create([
        'combination' => "Size: {$size}",
        'choices' => [['option' => 'Size', 'choice' => $size]],
        'estore_item_code' => strtoupper(str_replace(' ', '', $productName)."-{$size}"),
        'stock_on_hand' => $pieces,
        'reorder_point' => $reorderPoint,
    ]);
}

test('Reorder Products lists the sizes at or below their Reorder Point, Out of stock first, with what to order', function () {
    sizeAtReorderPoint('STI Polo', 'M', 2, 5);
    sizeAtReorderPoint('STI Cap', 'Free', 0, 3);
    // Above its Reorder Point, a Draft product, or already on an eStore order: not to reorder now.
    sizeAtReorderPoint('STI Tumbler', 'Free', 40, 5);
    sizeAtReorderPoint('STI Hoodie', 'L', 0, 5, ProductStatus::Draft);
    sizeAtReorderPoint('STI Lanyard', 'Free', 1, 5);
    orderWith(['STILANYARD-FREE' => 50]);

    $this->actingAs($this->specialist)->get(route('sales-reports.reorder'))->assertOk()->assertInertia(fn (Assert $page) => $page
        ->component('sales-reports/reorder')
        ->where('counts', ['all' => 3, 'out_of_stock' => 1, 'reorder' => 1, 'on_order' => 1])
        ->where('rows.total', 3)
        ->where('rows.data.0.product_name', 'STI Cap')
        ->where('rows.data.0.reorder.status_label', 'Out of stock')
        ->where('rows.data.1.product_name', 'STI Polo')
        ->where('rows.data.1.variant_label', 'M')
        ->where('rows.data.1.free_to_sell', 2)
        ->where('rows.data.1.reorder.status', 'reorder')
        ->where('rows.data.1.reorder.suggested', 4)
        ->where('rows.data.2.product_name', 'STI Lanyard')
        ->where('rows.data.2.reorder.status_label', 'On order'));

    $this->get(route('sales-reports.reorder', ['status' => 'reorder']))->assertInertia(fn (Assert $page) => $page
        ->where('rows.total', 1)
        ->where('rows.data.0.product_name', 'STI Polo')
        ->where('counts.all', 3));
    $this->get(route('sales-reports.reorder', ['search' => 'stipolo-m']))->assertInertia(fn (Assert $page) => $page->where('rows.total', 1));
    $this->get(route('sales-reports.reorder', ['status' => 'ok']))->assertSessionHasErrors(['status' => 'Choose Items to Reorder, Out of Stock, Below Reorder Point or Awaiting Delivery.']);

    // Export to Excel: the list as shown (here, only the items below their reorder point).
    $csv = $this->get(route('sales-reports.reorder.export', ['status' => 'reorder']))->assertOk()->streamedContent();
    expect($csv)->toContain('Product,"Size / Color","Item Code",Status,"Available Stock (pcs)","Reorder Point (pcs)","Awaiting Delivery (pcs)","Suggested Qty (pcs)","Order By"')
        ->toContain('Below Reorder Point')
        ->not->toContain('Out of Stock,');
});

test('Cancelled lists the orders and preorders cancelled in the period, who cancelled them and why', function () {
    $juan = User::factory()->student()->create(['name' => 'Juan Dela Cruz', 'student_id' => '02000123456']);
    $byBuyer = Order::factory()->for($juan, 'student')->create([
        'status' => OrderStatus::Cancelled, 'total_centavos' => 16000, 'cancelled_at' => now()->subDay(), 'cancel_reason' => 'Ordered by mistake.',
    ]);
    OrderItem::factory()->for($byBuyer)->create(['product_name' => 'STI Lanyard', 'quantity' => 2, 'line_total_centavos' => 16000]);
    $byStaff = Order::factory()->for($juan, 'student')->create([
        'status' => OrderStatus::Cancelled, 'cancelled_at' => now()->subHours(2), 'cancel_reason' => 'Sold out.', 'handled_by' => $this->specialist->id, 'paid_at' => now()->subDays(2),
    ]);
    OrderItem::factory()->for($byStaff)->create();
    $expired = Order::factory()->for($juan, 'student')->create(['status' => OrderStatus::Cancelled, 'cancelled_at' => now()->subHour(), 'expired_at' => now()->subHour()]);
    OrderItem::factory()->for($expired)->create();
    // Last month, or not cancelled: not listed this month.
    Order::factory()->for($juan, 'student')->create(['status' => OrderStatus::Cancelled, 'cancelled_at' => now()->subMonths(2)]);
    Order::factory()->for($juan, 'student')->create();
    $variant = sizeAtReorderPoint('STI Varsity Jacket', 'L', 0, 0);
    Preorder::factory()->forVariant($variant)->create(['user_id' => $juan->id, 'quantity' => 2, 'price_centavos' => 65000, 'status' => PreorderStatus::Cancelled, 'cancelled_at' => now()->subMinutes(30)]);

    $this->actingAs($this->specialist)->get(route('sales-reports.cancelled', ['period' => 'month']))->assertOk()->assertInertia(fn (Assert $page) => $page
        ->component('sales-reports/cancelled')
        ->where('filters.period', 'month')
        ->where('counts', ['order' => 3, 'preorder' => 1, 'all' => 4])
        // 160.00 + the factory's 350.00 twice.
        ->where('totals.order_centavos', 86000)
        ->where('totals.preorder_centavos', 130000)
        ->where('rows.data.0.kind', 'preorder')
        ->where('rows.data.0.items_text', 'STI Varsity Jacket (L)')
        ->where('rows.data.0.cancelled_by', 'Buyer')
        ->where('rows.data.1.cancelled_by', 'Expired (not released in time)')
        ->where('rows.data.2.number', $byStaff->number)
        ->where('rows.data.2.cancelled_by', 'Carlo Mendoza')
        ->where('rows.data.2.was_paid', true)
        ->where('rows.data.3.cancelled_by', 'Buyer')
        ->where('rows.data.3.reason', 'Ordered by mistake.')
        ->where('rows.data.3.items.0.name', 'STI Lanyard')
        ->where('rows.data.3.items.0.quantity', 2));

    $this->get(route('sales-reports.cancelled', ['type' => 'preorder']))->assertInertia(fn (Assert $page) => $page->where('rows.total', 1));
    $this->get(route('sales-reports.cancelled', ['type' => 'order', 'search' => (string) $byStaff->number]))->assertInertia(fn (Assert $page) => $page
        ->where('rows.total', 1)
        ->where('rows.data.0.id', $byStaff->id));
    // All Time by default.
    $this->get(route('sales-reports.cancelled'))->assertInertia(fn (Assert $page) => $page->where('filters.period', 'all')->where('counts.order', 4));
    $this->get(route('sales-reports.cancelled', ['type' => 'refund']))->assertSessionHasErrors(['type' => 'Choose Cancelled Orders or Cancelled Preorders.']);

    // Export to Excel: the cancellations as filtered on the screen.
    $csv = $this->get(route('sales-reports.cancelled.export', ['period' => 'all', 'type' => 'order']))->assertOk()->streamedContent();
    expect($csv)->toContain('"Date Cancelled",Reference,Type,Buyer,ID,Items,Pieces,"Cancelled By",Reason')
        ->not->toContain('Amount')
        ->toContain(',Order,')
        ->not->toContain('Back Order');
});

test('Reorder Products and Cancelled are the Specialist\'s, like the Sales Reports', function () {
    foreach ([User::factory()->schoolAdmin()->create(), User::factory()->cashier()->create(), User::factory()->student()->create()] as $other) {
        $this->actingAs($other)->get(route('sales-reports.reorder'))->assertForbidden();
        $this->get(route('sales-reports.cancelled'))->assertForbidden();
    }
});
