<?php

use App\Enums\DeliveryStatus;
use App\Enums\OrderStatus;
use App\Enums\PreorderStatus;
use App\Enums\ProductStatus;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Preorder;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\PurchaseOrder;
use App\Models\User;
use Carbon\CarbonImmutable;
use Inertia\Testing\AssertableInertia as Assert;
use Laravel\Sanctum\Sanctum;

beforeEach(function () {
    $this->travelTo(CarbonImmutable::parse('2026-10-03 10:00', 'Asia/Manila'));
    $this->specialist = User::factory()->specialist()->create(['name' => 'Carlo Mendoza']);
});

/** An order released at the given time: one line of the given price, with a Cost when given. */
function dashboardSale(string $releasedAt, int $priceCentavos, ?int $costCentavos = null): Order
{
    $order = Order::factory()->create(['status' => OrderStatus::PickedUp, 'picked_up_at' => CarbonImmutable::parse($releasedAt, 'Asia/Manila')]);
    $variant = ProductVariant::factory()->create();
    OrderItem::factory()->for($order)->for($variant, 'variant')->create([
        'product_id' => $variant->product_id,
        'quantity' => 1,
        'pieces_per_unit' => 1,
        'line_total_centavos' => $priceCentavos,
        'cost_centavos' => $costCentavos,
    ]);

    return $order;
}

test('the Today cards count the orders placed today, waiting for payment and ready for release', function () {
    Order::factory()->create(['created_at' => now()->subDays(2)]);
    Order::factory()->create();
    Order::factory()->create(['status' => OrderStatus::Paid, 'paid_at' => now()]);
    Order::factory()->create(['status' => OrderStatus::Paid, 'paid_at' => now(), 'created_at' => now()->subDay()]);
    Order::factory()->create(['status' => OrderStatus::PickedUp, 'picked_up_at' => now()]);

    $this->actingAs($this->specialist)
        ->get(route('dashboard'))
        ->assertInertia(fn (Assert $page) => $page
            ->component('dashboard')
            ->where('today', ['orders_today' => 3, 'waiting_for_payment' => 2, 'ready_for_release' => 2])
            // The old to-do list and order cards are on the phone only.
            ->missing('tasks')
            ->missing('orderCards')
        );
});

test('the sales graph opens on This Month with every day up to today, and totals that match the Sales Report', function () {
    dashboardSale('2026-10-01 09:00', 30000, 20000);
    dashboardSale('2026-10-03 08:00', 50000, 30000);
    dashboardSale('2026-10-03 09:00', 10000);
    // Last month and not yet released: not on the graph.
    dashboardSale('2026-09-30 15:00', 99900, 10000);
    Order::factory()->create(['status' => OrderStatus::Paid, 'paid_at' => now()]);

    $this->actingAs($this->specialist)
        ->get(route('dashboard'))
        ->assertInertia(fn (Assert $page) => $page
            ->where('salesGraph.period', 'this_month')
            ->where('salesGraph.from', '2026-10-01')
            ->where('salesGraph.to', '2026-10-03')
            ->has('salesGraph.days', 3)
            ->where('salesGraph.days.0', ['date' => '2026-10-01', 'label' => 'Oct 1', 'orders' => 1, 'sales_centavos' => 30000, 'profit_centavos' => 10000])
            ->where('salesGraph.days.1', ['date' => '2026-10-02', 'label' => 'Oct 2', 'orders' => 0, 'sales_centavos' => 0, 'profit_centavos' => null])
            ->where('salesGraph.days.2.sales_centavos', 60000)
            ->where('salesGraph.days.2.orders', 2)
            ->where('salesGraph.totals', ['orders' => 3, 'sales_centavos' => 90000, 'profit_centavos' => 30000])
        );

    $this->get(route('sales-reports.index', ['period' => 'month']))->assertInertia(fn (Assert $page) => $page
        ->where('summary.price_centavos', 90000));
});

test('the sales graph shows the last 7 or 30 days when chosen', function () {
    dashboardSale('2026-09-27 10:00', 10000, 5000);
    dashboardSale('2026-09-26 10:00', 20000, 5000);

    $this->actingAs($this->specialist)
        ->get(route('dashboard', ['sales' => 'last_7_days']))
        ->assertInertia(fn (Assert $page) => $page
            ->where('salesGraph.period', 'last_7_days')
            ->where('salesGraph.from', '2026-09-27')
            ->has('salesGraph.days', 7)
            ->where('salesGraph.days.6.label', 'Oct 3')
            ->where('salesGraph.totals.sales_centavos', 10000)
        );

    $this->get(route('dashboard', ['sales' => 'last_30_days']))
        ->assertInertia(fn (Assert $page) => $page
            ->where('salesGraph.period', 'last_30_days')
            ->where('salesGraph.from', '2026-09-04')
            ->has('salesGraph.days', 30)
            ->where('salesGraph.totals.sales_centavos', 30000)
        );
});

test('the This Month button lists the earlier months with sales, and a chosen month shows the whole month', function () {
    dashboardSale('2026-08-20 10:00', 10000, 4000);
    // September had no sales, so it is not listed.
    dashboardSale('2026-10-02 10:00', 20000, 5000);
    dashboardSale('2026-10-03 09:00', 30000, 10000);
    $this->travelTo(CarbonImmutable::parse('2026-12-06 10:00', 'Asia/Manila'));
    dashboardSale('2026-12-01 10:00', 50000, 10000);

    $this->actingAs($this->specialist)
        ->get(route('dashboard'))
        ->assertInertia(fn (Assert $page) => $page
            ->where('salesGraph.period', 'this_month')
            ->where('salesGraph.months', [
                ['value' => '2026-10', 'label' => 'October 2026'],
                ['value' => '2026-08', 'label' => 'August 2026'],
            ])
            ->where('salesGraph.totals.sales_centavos', 50000)
        );

    $this->get(route('dashboard', ['sales' => '2026-10']))
        ->assertInertia(fn (Assert $page) => $page
            ->where('salesGraph.period', '2026-10')
            ->where('salesGraph.from', '2026-10-01')
            ->where('salesGraph.to', '2026-10-31')
            ->has('salesGraph.days', 31)
            ->where('salesGraph.days.30.label', 'Oct 31')
            ->where('salesGraph.totals', ['orders' => 2, 'sales_centavos' => 50000, 'profit_centavos' => 35000])
        );
});

test('a month that is not on the list opens the dashboard on This Month and says why', function (string $month) {
    dashboardSale('2026-08-20 10:00', 10000, 4000);
    $this->travelTo(CarbonImmutable::parse('2026-12-06 10:00', 'Asia/Manila'));

    $this->actingAs($this->specialist)
        ->get(route('dashboard', ['sales' => $month]))
        ->assertRedirect(route('dashboard'))
        ->assertInertiaFlash('toast.message', 'Invalid sales period. Showing This Month.');
})->with([
    'a month without sales' => '2026-09',
    'this month written as a month' => '2026-12',
    'a future month' => '2027-01',
    'not a month' => 'november',
]);

test('with no sales the graph still has every day at zero', function () {
    $this->actingAs($this->specialist)
        ->get(route('dashboard', ['sales' => 'last_7_days']))
        ->assertInertia(fn (Assert $page) => $page
            ->has('salesGraph.days', 7)
            ->where('salesGraph.days.0.sales_centavos', 0)
            ->where('salesGraph.totals', ['orders' => 0, 'sales_centavos' => 0, 'profit_centavos' => null])
        );
});

test('a wrong sales graph period in the address opens the dashboard on This Month and says why', function () {
    $this->actingAs($this->specialist)
        ->get(route('dashboard', ['sales' => 'last_year']))
        ->assertRedirect(route('dashboard'))
        ->assertInertiaFlash('toast.message', 'Invalid sales period. Showing This Month.');

    $this->get(route('dashboard'))->assertInertia(fn (Assert $page) => $page
        ->where('salesGraph.period', 'this_month'));
});

test('the phone To-do has an empty task list and empty order cards when nothing needs doing', function () {
    Sanctum::actingAs($this->specialist);

    $this->getJson(route('api.v1.specialist.tasks'))
        ->assertJsonPath('now', [])
        ->assertJsonPath('today', [])
        ->assertJsonPath('week', [])
        ->assertJsonMissingPath('cash')
        ->assertJsonPath('order_cards', ['waiting' => ['count' => 0, 'orders' => []], 'paid' => ['count' => 0, 'orders' => []], 'released_today' => ['count' => 0, 'orders' => []]]);
});

test('the phone To-do puts each task in its group, and the order cards show orders waiting for payment and released today', function () {
    $student = User::factory()->student()->create(['name' => 'Juan Dela Cruz']);
    $order = Order::factory()->for($student, 'student')->create(['total_centavos' => 27000]);
    Order::factory()->for($student, 'student')->create(['total_centavos' => 30000]);
    Order::factory()->for($student, 'student')->create(['status' => OrderStatus::PickedUp, 'total_centavos' => 15000, 'picked_up_at' => now()]);

    $lanyard = Product::factory()->create(['name' => 'STI Lanyard', 'status' => ProductStatus::Available, 'low_stock_alert_at' => 5]);
    ProductVariant::factory()->for($lanyard)->create(['stock_on_hand' => 2]);

    PurchaseOrder::factory()->create(['order_number' => '30801', 'delivery_status' => DeliveryStatus::Awaiting, 'date_ordered' => '2026-08-20']);
    PurchaseOrder::factory()->create(['order_number' => '30802', 'delivery_status' => DeliveryStatus::Awaiting, 'date_ordered' => '2026-09-25']);

    $shirt = Product::factory()->create(['name' => 'Anniversary Shirt', 'status' => ProductStatus::Preorder, 'preorders_close_on' => '2026-10-05']);
    Preorder::factory()->for($shirt)->for(ProductVariant::factory()->for($shirt), 'variant')->create(['quantity' => 3, 'status' => PreorderStatus::Active]);

    Sanctum::actingAs($this->specialist);
    $this->getJson(route('api.v1.specialist.tasks'))
        // The buyer orders are in the order cards, not in the tasks.
        ->assertJsonPath('now.0.title', 'Reorder now: STI Lanyard')
        ->assertJsonCount(1, 'now')
        ->assertJsonPath('today.0.title', 'Not complete after 30 days: Order #30801')
        ->assertJsonPath('today.0.detail', 'Ordered Aug 20 (44 days ago) · 0% received. Ask Head Office about the rest.')
        ->assertJsonCount(1, 'today')
        ->assertJsonPath('week.0.title', 'Preorders for Anniversary Shirt close Mon, Oct 5')
        ->assertJsonPath('week.0.detail', '3 pcs preordered so far. Order them in the eStore after it closes.')
        ->assertJsonPath('order_cards.waiting.count', 2)
        ->assertJsonPath('order_cards.waiting.orders.0.number', $order->number)
        ->assertJsonPath('order_cards.waiting.orders.0.student_name', 'Juan Dela Cruz')
        ->assertJsonPath('order_cards.waiting.orders.0.status_label', 'Waiting for payment')
        ->assertJsonPath('order_cards.released_today.count', 1);
});

test('an order card lists the first orders and counts them all', function () {
    Order::factory()->count(10)->create();
    Sanctum::actingAs($this->specialist);

    $this->getJson(route('api.v1.specialist.tasks'))
        ->assertJsonPath('order_cards.waiting.count', 10)
        ->assertJsonCount(8, 'order_cards.waiting.orders');
});

test('low stock is one row per product, naming its variants', function () {
    $umbrella = Product::factory()->create(['name' => 'STI Umbrella', 'status' => ProductStatus::Available, 'low_stock_alert_at' => 5]);
    foreach (['Black' => 4, 'White' => 0, 'Red' => 0, 'Gray' => 0, 'Green' => 0, 'Navy Blue' => 20] as $color => $stock) {
        ProductVariant::factory()->for($umbrella)->create([
            'combination' => "Color: {$color}",
            'choices' => [['option' => 'Color', 'choice' => $color]],
            'stock_on_hand' => $stock,
            'position' => $umbrella->variants()->count(),
        ]);
    }
    Sanctum::actingAs($this->specialist);

    $this->getJson(route('api.v1.specialist.tasks'))
        ->assertJsonCount(1, 'now')
        ->assertJsonPath('now.0.title', 'Reorder now: STI Umbrella')
        ->assertJsonPath('now.0.detail', 'White, Red, Gray and 1 more out of stock · Black 4 pcs left. Order more in the eStore.');
});

test('a long list shows the first five and how many more', function () {
    foreach (range(1, 7) as $number) {
        $product = Product::factory()->create(['name' => "Product {$number}", 'status' => ProductStatus::Available, 'low_stock_alert_at' => 5]);
        ProductVariant::factory()->for($product)->create(['stock_on_hand' => 1]);
    }
    Sanctum::actingAs($this->specialist);

    $this->getJson(route('api.v1.specialist.tasks'))
        ->assertJsonCount(6, 'now')
        ->assertJsonPath('now.5.title', 'And 2 more products to reorder')
        ->assertJsonPath('now.5.hidden', 2)
        ->assertJsonPath('now.5.action.url', route('products.index', ['stock' => 'low']))
        ->assertJsonPath('now.0.hidden', 0);
});

test('a product that just sold out is shown before ones that ran out long ago', function () {
    foreach (range(1, 6) as $number) {
        $old = Product::factory()->create(['name' => "Old Item {$number}", 'status' => ProductStatus::Available, 'low_stock_alert_at' => 5]);
        ProductVariant::factory()->for($old)->create(['stock_on_hand' => 0, 'low_stock_notified_at' => now()->subWeeks(3)]);
    }
    $tee = Product::factory()->create(['name' => 'STI Classic Tee', 'status' => ProductStatus::Available, 'low_stock_alert_at' => 3]);
    ProductVariant::factory()->for($tee)->create(['stock_on_hand' => 0, 'low_stock_notified_at' => now()->subMinutes(5)]);
    Sanctum::actingAs($this->specialist);

    $this->getJson(route('api.v1.specialist.tasks'))
        ->assertJsonPath('now.0.title', 'Out of stock: STI Classic Tee')
        ->assertJsonPath('now.5.title', 'And 2 more products to reorder');
});

test('preorders closing this week show the preordered products first, and how many more', function () {
    foreach (['Notebook' => 0, 'Tote Bag' => 0, 'Jersey' => 0, 'Lanyard' => 0, 'Pin Set' => 0, 'Mug' => 4, 'Cap' => 1] as $name => $pieces) {
        $product = Product::factory()->create(['name' => $name, 'status' => ProductStatus::Preorder, 'preorders_close_on' => '2026-10-05']);

        if ($pieces > 0) {
            Preorder::factory()->for($product)->for(ProductVariant::factory()->for($product), 'variant')->create(['quantity' => $pieces, 'status' => PreorderStatus::Active]);
        }
    }
    Sanctum::actingAs($this->specialist);

    $this->getJson(route('api.v1.specialist.tasks'))
        ->assertJsonCount(6, 'week')
        ->assertJsonPath('week.0.title', 'Preorders for Mug close Mon, Oct 5')
        ->assertJsonPath('week.0.detail', '4 pcs preordered so far. Order them in the eStore after it closes.')
        ->assertJsonPath('week.1.title', 'Preorders for Cap close Mon, Oct 5')
        ->assertJsonPath('week.2.detail', 'No preorders yet. Change the close date if you need more time.')
        ->assertJsonPath('week.5.title', 'And 2 more preorder products closing this week')
        ->assertJsonPath('week.5.hidden', 2)
        ->assertJsonPath('week.5.action.url', route('preorders.index', ['stage' => 'open']));
});

test('the school admin dashboard has no Today cards, sales graph or highlights', function () {
    $this->actingAs(User::factory()->schoolAdmin()->create())
        // A sales period in the address means nothing on this dashboard.
        ->get(route('dashboard', ['sales' => 'last_year']))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('school-admin/dashboard')
            ->missing('today')
            ->missing('salesGraph')
            ->missing('stockCards'));
});
