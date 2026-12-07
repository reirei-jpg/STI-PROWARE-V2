<?php

use App\Enums\DeliveryStatus;
use App\Enums\OrderStatus;
use App\Enums\PreorderKind;
use App\Enums\PreorderStatus;
use App\Enums\ProductStatus;
use App\Enums\StockMovementType;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Payment;
use App\Models\Preorder;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\PurchaseOrder;
use App\Models\StockMovement;
use App\Models\User;
use App\Notifications\Channels\PushChannel;
use App\Notifications\DeliveryRecorded;
use App\Notifications\PurchaseOrderClosedShort;
use App\Notifications\PurchaseOrderCompleted;
use App\Notifications\PurchaseOrderLate;
use App\Notifications\PurchaseOrderReminder;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Notification;
use Illuminate\Testing\Fluent\AssertableJson;
use Inertia\Testing\AssertableInertia as Assert;
use Laravel\Sanctum\Sanctum;

beforeEach(function () {
    $this->travelTo(CarbonImmutable::parse('2026-10-08 10:00', 'Asia/Manila'));
    $this->specialist = User::factory()->specialist()->create(['name' => 'Carlo Mendoza']);
    $this->schoolAdmin = User::factory()->schoolAdmin()->create(['name' => 'Liza Garcia']);
});

test('the school admin is told when a delivery completes an order, not about every delivery', function () {
    Notification::fake();
    $order = orderWith(['PRUM01-01' => 20, 'PRHD01-01' => 20], ['order_number' => '30801', 'date_ordered' => '2026-10-05']);

    $this->actingAs($this->specialist)->post(route('deliveries.store'), [...papers(),
        'received_on' => '2026-10-08',
        'items' => [
            ['purchase_order_item_id' => itemOf($order, 'PRUM01-01'), 'quantity_received' => 20],
            ['purchase_order_item_id' => itemOf($order, 'PRHD01-01'), 'quantity_received' => 12],
        ],
    ])->assertSessionHasNoErrors();

    Notification::assertNothingSent();

    $this->post(route('deliveries.store'), [...papers(),
        'received_on' => '2026-10-08',
        'items' => [['purchase_order_item_id' => itemOf($order, 'PRHD01-01'), 'quantity_received' => 8]],
    ])->assertSessionHasNoErrors();

    Notification::assertSentTo($this->schoolAdmin, PurchaseOrderCompleted::class, fn (PurchaseOrderCompleted $notice) => $notice->toArray($this->schoolAdmin) === [
        'kind' => 'purchase_order_completed',
        'purchase_order_id' => $order->id,
        'order_number' => '30801',
        'date_ordered' => '2026-10-05',
        'completed_at' => now()->toIso8601String(),
        'completed_after_days' => 3,
        'quantity_received' => 40,
        'recorded_by' => 'Carlo Mendoza',
    ]);
    Notification::assertNotSentTo($this->specialist, PurchaseOrderCompleted::class);
    Notification::assertNotSentTo($this->schoolAdmin, DeliveryRecorded::class);
});

test('the school admin is told once when an order is not complete after the follow-up days', function () {
    Notification::fake();
    $late = orderWith(['PRUM01-01' => 20], ['order_number' => '30801', 'date_ordered' => '2026-09-08']);
    orderWith(['PRHD01-01' => 20], ['order_number' => '30802', 'date_ordered' => '2026-09-09']);
    $this->actingAs($this->specialist)->post(route('deliveries.store'), [...papers(),
        'received_on' => '2026-10-08',
        'items' => [['purchase_order_item_id' => itemOf($late, 'PRUM01-01'), 'quantity_received' => 5]],
    ]);

    $this->artisan('purchase-orders:notify-late')->assertSuccessful();
    $this->artisan('purchase-orders:notify-late')->assertSuccessful();

    Notification::assertSentToTimes($this->schoolAdmin, PurchaseOrderLate::class, 1);
    Notification::assertSentTo($this->schoolAdmin, PurchaseOrderLate::class, fn (PurchaseOrderLate $notice) => $notice->toArray($this->schoolAdmin) === [
        'kind' => 'purchase_order_late',
        'purchase_order_id' => $late->id,
        'order_number' => '30801',
        'date_ordered' => '2026-09-08',
        'days_since_ordered' => 30,
        'late_days' => 30,
        'quantity_received' => 5,
        'quantity_ordered' => 20,
        'percent_received' => 25,
    ]);
    Notification::assertNotSentTo($this->specialist, PurchaseOrderLate::class);
    expect($late->refresh()->late_notified_at)->not->toBeNull();
});

test('the school admin is told when an order is closed short, with the reason', function () {
    Notification::fake();
    $order = orderWith(['PRUM01-01' => 20], ['order_number' => '30722']);

    $this->actingAs($this->specialist)
        ->post(route('purchase-orders.close', $order), ['reason' => 'Head Office is out of stock.'])
        ->assertSessionHasNoErrors();

    Notification::assertSentTo($this->schoolAdmin, PurchaseOrderClosedShort::class, fn (PurchaseOrderClosedShort $notice) => $notice->toArray($this->schoolAdmin) === [
        'kind' => 'purchase_order_closed_short',
        'purchase_order_id' => $order->id,
        'order_number' => '30722',
        'reason' => 'Head Office is out of stock.',
        'closed_by' => 'Carlo Mendoza',
        'percent_received' => 0,
    ]);
});

test('opening an order completed notice opens that purchase order', function () {
    $order = orderWith(['PRUM01-01' => 20]);
    $this->actingAs($this->specialist)->post(route('deliveries.store'), [...papers(),
        'received_on' => '2026-10-08',
        'items' => [['purchase_order_item_id' => itemOf($order, 'PRUM01-01'), 'quantity_received' => 20]],
    ]);

    $this->actingAs($this->schoolAdmin)
        ->post(route('notifications.open', $this->schoolAdmin->notifications()->sole()->id))
        ->assertRedirect(route('purchase-orders.index', ['view' => $order->id]));
});

test('the school admin phone app shows the orders in Coming, Ongoing and Completed, with the date and time of each step', function () {
    orderWith(['PRUM01-01' => 20], ['order_number' => '30801', 'date_ordered' => '2026-09-01', 'created_at' => '2026-09-02 08:15']);
    $ongoing = orderWith(['PRHD01-01' => 20], ['order_number' => '30802', 'date_ordered' => '2026-10-05']);
    $complete = orderWith(['PRCP01-01' => 10], ['order_number' => '30803', 'date_ordered' => '2026-10-06']);
    $short = orderWith(['PRJK01-01' => 10], ['order_number' => '30722', 'date_ordered' => '2026-10-01']);

    $this->actingAs($this->specialist);
    $this->travelTo(CarbonImmutable::parse('2026-10-08 09:00', 'Asia/Manila'));
    $this->post(route('deliveries.store'), [...papers(),
        'received_on' => '2026-10-08',
        'items' => [
            ['purchase_order_item_id' => itemOf($ongoing, 'PRHD01-01'), 'quantity_received' => 12],
            ['purchase_order_item_id' => itemOf($complete, 'PRCP01-01'), 'quantity_received' => 10],
        ],
    ])->assertSessionHasNoErrors();
    $this->travelTo(CarbonImmutable::parse('2026-10-08 09:30', 'Asia/Manila'));
    $this->post(route('purchase-orders.close', $short), ['reason' => 'Head Office is out of stock.']);

    Sanctum::actingAs($this->schoolAdmin);
    $this->getJson(route('api.v1.admin.overview'))
        ->assertJson(fn (AssertableJson $json) => $json
            ->where('deliveries.tab', 'ongoing')
            ->where('deliveries.late_days', 30)
            ->where('deliveries.counts', ['coming' => 1, 'ongoing' => 1, 'completed' => 2, 'coming_late' => 1, 'ongoing_late' => 0])
            ->has('deliveries.orders.data', 1)
            ->where('deliveries.orders.data.0.order_number', '30802')
            ->where('deliveries.orders.data.0.status', 'partially_received')
            ->where('deliveries.orders.data.0.percent_received', 60)
            ->where('deliveries.orders.data.0.last_delivery_at', CarbonImmutable::parse('2026-10-08 09:00', 'Asia/Manila')->toIso8601String())
            ->where('deliveries.orders.data.0.completed_at', null)
            ->where('deliveries.orders.data.0.is_late', false)
            ->etc()
        );

    $this->getJson(route('api.v1.admin.overview', ['tab' => 'coming']))
        ->assertJson(fn (AssertableJson $json) => $json
            ->where('deliveries.orders.data.0.order_number', '30801')
            ->where('deliveries.orders.data.0.days_since_ordered', 37)
            ->where('deliveries.orders.data.0.uploaded_at', CarbonImmutable::parse('2026-09-02 08:15', 'Asia/Manila')->toIso8601String())
            ->where('deliveries.orders.data.0.last_delivery_at', null)
            ->where('deliveries.orders.data.0.is_late', true)
            ->etc()
        );

    // The most recently completed first: the short close (9:30) before the full delivery (9:00).
    $this->getJson(route('api.v1.admin.overview', ['tab' => 'completed']))
        ->assertJson(fn (AssertableJson $json) => $json
            ->where('deliveries.orders.data.0.order_number', '30722')
            ->where('deliveries.orders.data.0.status_label', 'Completed (some missing)')
            ->where('deliveries.orders.data.0.completed_at', CarbonImmutable::parse('2026-10-08 09:30', 'Asia/Manila')->toIso8601String())
            ->where('deliveries.orders.data.1.order_number', '30803')
            ->where('deliveries.orders.data.1.completed_at', CarbonImmutable::parse('2026-10-08 09:00', 'Asia/Manila')->toIso8601String())
            ->where('deliveries.orders.data.1.completed_after_days', 2)
            ->etc()
        );

    expect($short->refresh()->delivery_status)->toBe(DeliveryStatus::CompletedShort);
});

test('the school admin phone app shows 5 orders a page', function () {
    foreach (range(1, 6) as $number) {
        orderWith(['PRUM01-01' => 20], ['order_number' => "3080{$number}", 'date_ordered' => "2026-10-0{$number}"]);
    }

    Sanctum::actingAs($this->schoolAdmin);
    $this->getJson(route('api.v1.admin.overview', ['tab' => 'coming']))
        ->assertJson(fn (AssertableJson $json) => $json
            ->has('deliveries.orders.data', 5)
            ->where('deliveries.orders.data.0.order_number', '30801')
            ->where('deliveries.orders.last_page', 2)
            ->etc()
        );
    $this->getJson(route('api.v1.admin.overview', ['tab' => 'coming', 'page' => 2]))
        ->assertJson(fn (AssertableJson $json) => $json
            ->has('deliveries.orders.data', 1)
            ->where('deliveries.orders.data.0.order_number', '30806')
            ->etc()
        );
});

test('the school admin searches by Order # on the phone, and the tab counts show which tab it is in', function () {
    orderWith(['PRUM01-01' => 20], ['order_number' => '30801']);
    $partial = orderWith(['PRHD01-01' => 20], ['order_number' => '30802']);
    orderWith(['PRJK01-01' => 20], ['order_number' => '30912']);
    $this->actingAs($this->specialist)->post(route('deliveries.store'), [...papers(),
        'received_on' => '2026-10-08',
        'items' => [['purchase_order_item_id' => itemOf($partial, 'PRHD01-01'), 'quantity_received' => 5]],
    ]);

    Sanctum::actingAs($this->schoolAdmin);
    $this->getJson(route('api.v1.admin.overview', ['tab' => 'coming', 'search' => '#3080']))
        ->assertJson(fn (AssertableJson $json) => $json
            ->where('deliveries.search', '3080')
            ->where('deliveries.counts', ['coming' => 1, 'ongoing' => 1, 'completed' => 0, 'coming_late' => 0, 'ongoing_late' => 0])
            ->has('deliveries.orders.data', 1)
            ->where('deliveries.orders.data.0.order_number', '30801')
            ->etc()
        );

    $this->getJson(route('api.v1.admin.overview', ['tab' => 'coming', 'search' => '30802']))
        ->assertJson(fn (AssertableJson $json) => $json
            ->has('deliveries.orders.data', 0)
            ->where('deliveries.counts.ongoing', 1)
            ->etc()
        );

    $this->getJson(route('api.v1.admin.overview', ['search' => str_repeat('9', 41)]))->assertJsonValidationErrors('search');
});

test('the school admin dashboard counts the orders not complete yet and the delayed ones, and lists the oldest 5', function () {
    foreach (range(1, 6) as $number) {
        orderWith(['PRUM01-01' => 20], ['order_number' => "3080{$number}", 'date_ordered' => "2026-09-0{$number}"]);
    }
    $partial = orderWith(['PRHD01-01' => 20], ['order_number' => '30700', 'date_ordered' => '2026-08-20']);
    $complete = orderWith(['PRCP01-01' => 10], ['order_number' => '30701', 'date_ordered' => '2026-08-01']);
    orderWith(['PRJK01-01' => 10], ['order_number' => '30900', 'date_ordered' => '2026-10-05']);
    $this->actingAs($this->specialist)->post(route('deliveries.store'), [...papers(),
        'received_on' => '2026-10-08',
        'items' => [
            ['purchase_order_item_id' => itemOf($partial, 'PRHD01-01'), 'quantity_received' => 12],
            ['purchase_order_item_id' => itemOf($complete, 'PRCP01-01'), 'quantity_received' => 10],
        ],
    ])->assertSessionHasNoErrors();

    $this->actingAs($this->schoolAdmin)->get(route('dashboard'))->assertInertia(fn (Assert $page) => $page
        // The same counts as the Purchase Orders cards: partly received orders are still awaited.
        ->where('overview.deliveries.awaiting', 8)
        ->where('overview.deliveries.delayed', 7)
        ->has('overview.deliveries.orders', 5)
        ->where('overview.deliveries.orders.0.order_number', '30700')
        ->where('overview.deliveries.orders.0.quantity_received', 12)
        ->where('overview.deliveries.orders.0.is_late', true)
        ->where('overview.deliveries.orders.1.order_number', '30801'));
    $this->get(route('purchase-orders.index'))->assertInertia(fn (Assert $page) => $page
        ->where('cards.awaiting', 8)
        ->where('cards.delayed', 7));
});

test('the school admin dashboard lists the products to reorder, the largest suggested order first', function () {
    $product = fn (string $name, ProductStatus $status = ProductStatus::Available): Product => Product::factory()->create(['name' => $name, 'status' => $status]);
    $shirt = $product('STI Shirt');
    ProductVariant::factory()->for($shirt)->create(['choices' => [['option' => 'Size', 'choice' => 'S']], 'combination' => 'size=S', 'status' => ProductStatus::Available, 'stock_on_hand' => 0, 'reorder_point' => 10]);
    ProductVariant::factory()->for($shirt)->create(['choices' => [['option' => 'Size', 'choice' => 'M']], 'combination' => 'size=M', 'status' => ProductStatus::Available, 'stock_on_hand' => 4, 'reorder_point' => 10]);
    ProductVariant::factory()->for($shirt)->create(['choices' => [['option' => 'Size', 'choice' => 'L']], 'combination' => 'size=L', 'status' => ProductStatus::Available, 'stock_on_hand' => 50, 'reorder_point' => 10]);
    ProductVariant::factory()->for($product('STI Mug'))->create(['status' => ProductStatus::Available, 'stock_on_hand' => 2, 'reorder_point' => 5]);
    // Not counted: enough stock, a size that never had stock, and a product not in the store.
    ProductVariant::factory()->for($product('STI Cap'))->create(['status' => ProductStatus::Available, 'stock_on_hand' => 30, 'reorder_point' => 5]);
    ProductVariant::factory()->for($product('BSIT Polo'))->create(['status' => ProductStatus::Preorder, 'stock_on_hand' => 0, 'reorder_point' => 5]);
    ProductVariant::factory()->for($product('Hidden Pin', ProductStatus::Draft))->create(['status' => ProductStatus::Available, 'stock_on_hand' => 0, 'reorder_point' => 5]);

    $this->actingAs($this->schoolAdmin)->get(route('dashboard'))->assertInertia(fn (Assert $page) => $page
        ->where('overview.reorder.out_of_stock', 1)
        ->where('overview.reorder.low', 2)
        ->has('overview.reorder.products', 2)
        ->where('overview.reorder.products.0.product_name', 'STI Shirt')
        ->where('overview.reorder.products.0.variants_count', 2)
        ->where('overview.reorder.products.0.out_of_stock_count', 1)
        ->where('overview.reorder.products.0.variants.0.left', 0)
        ->where('overview.reorder.products.1.product_name', 'STI Mug')
        ->where('overview.reorder.products.1.out_of_stock_count', 0));
});

test('the school admin dashboard shows only the pending back orders', function () {
    $variant = ProductVariant::factory()->for(Product::factory()->create(['name' => 'STI Hoodie']))->create();
    $backOrder = fn (User $buyer, int $pieces, array $more = []) => Preorder::factory()->create([
        'user_id' => $buyer->id, 'product_id' => $variant->product_id, 'product_variant_id' => $variant->id, 'kind' => PreorderKind::BackOrder, 'status' => PreorderStatus::Active, 'quantity' => $pieces, ...$more,
    ]);
    [$first, $second] = User::factory()->count(2)->create();
    $backOrder($first, 2);
    $backOrder($second, 3);
    $backOrder($second, 9, ['status' => PreorderStatus::Cancelled]);
    $backOrder(User::factory()->create(), 7, ['kind' => PreorderKind::Preorder]);

    $this->actingAs($this->schoolAdmin)->get(route('dashboard'))->assertInertia(fn (Assert $page) => $page
        ->where('overview.back_orders.pieces', 5)
        ->where('overview.back_orders.buyers', 2)
        ->has('overview.back_orders.items', 1)
        ->where('overview.back_orders.items.0.product_name', 'STI Hoodie')
        ->where('overview.back_orders.items.0.pieces', 5));
});

test('the school admin dashboard adds up the collections of today, this month and this school year, without voided payments', function () {
    $paid = function (string $paidAt, int $centavos, bool $void = false): void {
        $payment = Payment::factory()->create(['paid_at' => CarbonImmutable::parse($paidAt, 'Asia/Manila'), 'amount_centavos' => $centavos]);

        if ($void) {
            $payment->void($this->specialist, 'Wrong amount');
        }
    };
    $paid('2026-10-08 08:00', 10000);
    $paid('2026-10-08 09:00', 99900, void: true);
    $paid('2026-10-01 00:00', 20000);
    $paid('2026-08-01 08:00', 40000);
    $paid('2026-07-31 23:59', 80000);

    $this->actingAs($this->schoolAdmin)->get(route('dashboard'))->assertInertia(fn (Assert $page) => $page
        ->where('overview.collections', ['today' => 10000, 'month' => 30000, 'school_year' => 70000])
        // No sales or profit on the website's dashboard (24 Nov 2026); the phone app keeps its Sales box.
        ->missing('overview.sales'));
});

test('an order\'s details give the date and time of each delivery and of its completion', function () {
    $order = orderWith(['PRUM01-01' => 20, 'PRHD01-01' => 10], ['order_number' => '30801', 'date_ordered' => '2026-10-05']);
    $short = orderWith(['PRJK01-01' => 10], ['order_number' => '30722', 'date_ordered' => '2026-10-01']);
    $this->actingAs($this->specialist);

    $this->travelTo(CarbonImmutable::parse('2026-10-08 09:00', 'Asia/Manila'));
    $this->post(route('deliveries.store'), [...papers(),
        'received_on' => '2026-10-08',
        'items' => [['purchase_order_item_id' => itemOf($order, 'PRUM01-01'), 'quantity_received' => 20]],
    ])->assertSessionHasNoErrors();

    $this->actingAs($this->schoolAdmin)
        ->getJson(route('purchase-orders.show', $order))
        ->assertJsonPath('deliveries.0.recorded_at', CarbonImmutable::parse('2026-10-08 09:00', 'Asia/Manila')->toIso8601String())
        ->assertJsonPath('last_delivery_at', CarbonImmutable::parse('2026-10-08 09:00', 'Asia/Manila')->toIso8601String())
        ->assertJsonPath('completed_at', null);

    $this->travelTo(CarbonImmutable::parse('2026-10-09 14:30', 'Asia/Manila'));
    $this->actingAs($this->specialist)->post(route('deliveries.store'), [...papers(),
        'received_on' => '2026-10-09',
        'items' => [['purchase_order_item_id' => itemOf($order, 'PRHD01-01'), 'quantity_received' => 10]],
    ])->assertSessionHasNoErrors();
    $this->post(route('purchase-orders.close', $short), ['reason' => 'Head Office is out of stock.']);

    $this->actingAs($this->schoolAdmin)
        ->getJson(route('purchase-orders.show', $order))
        ->assertJsonPath('delivery_status', 'completed')
        ->assertJsonPath('completed_at', CarbonImmutable::parse('2026-10-09 14:30', 'Asia/Manila')->toIso8601String())
        ->assertJsonPath('completed_after_days', 4);
    $this->getJson(route('purchase-orders.show', $short))
        ->assertJsonPath('completed_at', CarbonImmutable::parse('2026-10-09 14:30', 'Asia/Manila')->toIso8601String())
        ->assertJsonPath('last_delivery_at', null);
});

test('the school admin reminds the Specialist about a late order, then waits a week', function () {
    Notification::fake();
    $late = orderWith(['PRUM01-01' => 20], ['order_number' => '30801', 'date_ordered' => '2026-09-01', 'uploaded_by' => $this->specialist->id]);
    $this->actingAs($this->schoolAdmin);

    $this->get(route('dashboard'))->assertInertia(fn (Assert $page) => $page
        ->where('overview.deliveries.orders.0.can_remind', true));

    $this->from(route('dashboard'))
        ->post(route('purchase-orders.remind-specialist', $late))
        ->assertRedirect(route('dashboard'))
        ->assertSessionHasNoErrors()
        ->assertInertiaFlash('toast.message', 'The reminder has been sent to Carlo Mendoza.');

    Notification::assertSentTo($this->specialist, PurchaseOrderReminder::class, fn (PurchaseOrderReminder $notice) => $notice->toArray($this->specialist) === [
        'kind' => 'purchase_order_reminder',
        'purchase_order_id' => $late->id,
        'order_number' => '30801',
        'date_ordered' => '2026-09-01',
        'days_since_ordered' => 37,
        'late_days' => 30,
        'quantity_remaining' => 20,
        'quantity_ordered' => 20,
        'reminded_by' => 'Liza Garcia',
    ] && $notice->via($this->specialist) === ['database', PushChannel::class]);
    Notification::assertNotSentTo($this->schoolAdmin, PurchaseOrderReminder::class);

    $this->get(route('dashboard'))->assertInertia(fn (Assert $page) => $page
        ->where('overview.deliveries.orders.0.can_remind', false)
        ->where('overview.deliveries.orders.0.reminded_by', 'Liza Garcia')
        ->where('overview.deliveries.orders.0.remind_again_on', '2026-10-15'));

    $this->from(route('dashboard'))
        ->post(route('purchase-orders.remind-specialist', $late))
        ->assertSessionHasErrors(['reminder' => 'The Specialist was already reminded about Order #30801. The next reminder can be sent on Oct 15, 2026.']);
    Notification::assertSentToTimes($this->specialist, PurchaseOrderReminder::class, 1);

    $this->travelTo(CarbonImmutable::parse('2026-10-15 08:00', 'Asia/Manila'));
    $this->post(route('purchase-orders.remind-specialist', $late))->assertSessionHasNoErrors();
    Notification::assertSentToTimes($this->specialist, PurchaseOrderReminder::class, 2);
});

test('only a late order can be reminded about, and only by the school admin', function () {
    $recent = orderWith(['PRUM01-01' => 20], ['order_number' => '30802', 'date_ordered' => '2026-10-01']);
    $late = orderWith(['PRHD01-01' => 20], ['order_number' => '30801', 'date_ordered' => '2026-09-01']);

    $this->actingAs($this->schoolAdmin)
        ->post(route('purchase-orders.remind-specialist', $recent))
        ->assertSessionHasErrors(['reminder' => 'Order #30802 is not late, so there is nothing to remind the Specialist about.']);
    $this->actingAs($this->specialist)
        ->post(route('purchase-orders.remind-specialist', $late))
        ->assertForbidden();

    expect($recent->refresh()->specialist_reminded_at)->toBeNull()
        ->and($late->refresh()->specialist_reminded_at)->toBeNull();
});

test('opening a reminder notice opens that purchase order for the Specialist', function () {
    $late = orderWith(['PRHD01-01' => 20], ['order_number' => '30801', 'date_ordered' => '2026-09-01']);
    $this->actingAs($this->schoolAdmin)->post(route('purchase-orders.remind-specialist', $late));

    $this->actingAs($this->specialist)
        ->post(route('notifications.open', $this->specialist->notifications()->sole()->id))
        ->assertRedirect(route('purchase-orders.index', ['view' => $late->id]));
});

test('the school admin sees the top sellers of this month (the default), the week or the school year, and what is not selling', function () {
    $polo = ProductVariant::factory()->for(Product::factory()->create(['name' => 'BSIT Polo', 'status' => ProductStatus::Available]))->create(['stock_on_hand' => 7]);
    $cap = ProductVariant::factory()->for(Product::factory()->create(['name' => 'STI Cap', 'status' => ProductStatus::Available]))->create(['stock_on_hand' => 4]);
    $umbrella = ProductVariant::factory()->for(Product::factory()->create(['name' => 'STI Umbrella', 'status' => ProductStatus::Available]))->create(['stock_on_hand' => 10]);

    foreach ([$polo, $cap, $umbrella] as $variant) {
        StockMovement::factory()->for($variant, 'variant')->create(['type' => StockMovementType::Delivery, 'created_at' => '2026-09-01 09:00']);
    }

    // Released this week (Tue Oct 6): 3 polos; earlier this month (Fri Oct 2): 5 caps.
    $sold = function (ProductVariant $variant, int $pieces, string $releasedAt): void {
        $item = OrderItem::factory()
            ->for(Order::factory()->create(['status' => OrderStatus::PickedUp, 'picked_up_at' => $releasedAt]))
            ->create(['product_variant_id' => $variant->id, 'product_name' => $variant->product->name, 'quantity' => $pieces, 'line_total_centavos' => $pieces * 55000]);
        StockMovement::factory()->for($variant, 'variant')->create(['type' => StockMovementType::Sale, 'quantity' => -$pieces, 'order_item_id' => $item->id, 'created_at' => $releasedAt]);
    };
    $sold($polo, 3, '2026-10-06 10:00');
    $sold($cap, 5, '2026-10-02 10:00');

    // The website's dashboard has no Sales box any more (24 Nov 2026); the phone app keeps it.
    $this->actingAs($this->schoolAdmin)->get(route('dashboard'))->assertInertia(fn (Assert $page) => $page
        ->has('overview.deliveries')
        ->missing('overview.sales'));

    Sanctum::actingAs($this->schoolAdmin);
    $this->getJson(route('api.v1.admin.overview'))->assertOk()->assertJson(fn (AssertableJson $json) => $json
        ->where('sales.period', 'month')
        ->where('sales.from', '2026-10-01')
        ->where('sales.totals.pieces', 8)
        ->where('sales.totals.price_centavos', 8 * 55000)
        ->where('sales.totals.best.product_name', 'STI Cap')
        ->where('sales.totals.not_selling_pieces', 10)
        ->where('sales.top_sellers.data.0.product_name', 'STI Cap')
        ->where('sales.top_sellers.data.0.pieces', 5)
        ->where('sales.top_sellers.data.1.product_name', 'BSIT Polo')
        // Profit is only for the Specialist's Sales Reports.
        ->missing('sales.totals.best.profit_centavos')
        ->missing('sales.top_sellers.data.0.profit_centavos')
        ->where('sales.slow_days', 18)
        ->has('sales.not_selling.data', 1)
        ->where('sales.not_selling.data.0.product_name', 'STI Umbrella')
        ->where('sales.not_selling.data.0.stock_pieces', 10)
        ->where('sales.not_selling.data.0.last_sold_at', null)
        ->where('sales.not_selling.data.0.days_without_sale', 37)
        ->etc());

    $this->getJson(route('api.v1.admin.overview', ['period' => 'week']))->assertJson(fn (AssertableJson $json) => $json
        ->where('sales.from', '2026-10-05')
        ->has('sales.top_sellers.data', 1)
        ->where('sales.top_sellers.data.0.product_name', 'BSIT Polo')
        ->etc());

    // A wrong period or tab typed in the address opens the dashboard without
    // it and says what was wrong.
    $this->actingAs($this->schoolAdmin, 'web');
    $this->get(route('dashboard', ['period' => 'decade']))
        ->assertRedirect(route('dashboard'))
        ->assertInertiaFlash('toast.message', 'Choose Today, This week, This month, This semester, This school year or All time. The list is shown without its filters.');
    $this->get(route('dashboard', ['tab' => 'xyz']))
        ->assertRedirect(route('dashboard'))
        ->assertInertiaFlash('toast.message', 'Choose Awaiting Delivery, Partially Received or Completed. The list is shown without its filters.');
});

test('the top sellers show 5 products a page', function () {
    foreach (range(1, 6) as $number) {
        $variant = ProductVariant::factory()->for(Product::factory()->create(['name' => "Item {$number}"]))->create();
        OrderItem::factory()
            ->for(Order::factory()->create(['status' => OrderStatus::PickedUp, 'picked_up_at' => '2026-10-06 10:00']))
            ->create(['product_variant_id' => $variant->id, 'product_name' => "Item {$number}", 'quantity' => 10 - $number]);
    }

    Sanctum::actingAs($this->schoolAdmin);
    $this->getJson(route('api.v1.admin.overview'))
        ->assertJsonCount(5, 'sales.top_sellers.data')
        ->assertJsonPath('sales.top_sellers.last_page', 2);
    $this->getJson(route('api.v1.admin.overview', ['top_page' => 2]))
        ->assertJsonPath('sales.top_sellers.data.0.rank', 6)
        ->assertJsonPath('sales.top_sellers.data.0.product_name', 'Item 6');
});

test('a page the account cannot open shows PROWARE\'s error page with a way back, and the phone app still gets JSON', function () {
    // Orders are the Specialist's page.
    $this->actingAs($this->schoolAdmin)
        ->get(route('orders.index'))
        ->assertForbidden()
        ->assertInertia(fn (Assert $page) => $page
            ->component('error')
            ->where('status', 403)
            ->where('auth.user.role', 'school_admin'));

    $this->get('/no-such-page')
        ->assertNotFound()
        ->assertInertia(fn (Assert $page) => $page->component('error')->where('status', 404));

    // Letters where a record id goes are "not found", never a database error.
    $this->get('/merchandise/12x')->assertNotFound();
    $this->get(route('purchase-orders.index').'/12x')->assertNotFound();

    $this->actingAs($this->schoolAdmin)
        ->getJson(route('api.v1.cart.index'))
        ->assertForbidden()
        ->assertJsonStructure(['message']);
});

test('the school admin sees every delivery, and who recorded it', function () {
    $order = orderWith(['PRUM01-01' => 20], ['order_number' => '30801']);
    $this->actingAs($this->specialist)->post(route('deliveries.store'), [...papers(),
        'received_on' => '2026-10-08',
        'items' => [['purchase_order_item_id' => itemOf($order, 'PRUM01-01'), 'quantity_received' => 5]],
    ]);

    $this->actingAs($this->schoolAdmin)
        ->get(route('deliveries.index', ['show' => 'received', 'period' => 'all']))
        ->assertInertia(fn (Assert $page) => $page
            ->where('deliveries.data.0.recorded_by', 'Carlo Mendoza')
            ->where('deliveries.data.0.orders', [['id' => $order->id, 'order_number' => '30801']])
        );

    // She can record one too (panel revision, 24 Nov 2026).
    $this->get(route('deliveries.create'))->assertOk();
    expect(PurchaseOrder::sole()->quantity_received_total)->toBe(5);
});
