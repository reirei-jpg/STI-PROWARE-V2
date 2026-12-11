<?php

use App\Enums\DeliveryStatus;
use App\Models\Delivery;
use App\Models\PurchaseOrder;
use App\Models\User;
use Carbon\CarbonImmutable;
use Inertia\Testing\AssertableInertia as Assert;
use Laravel\Sanctum\Sanctum;

beforeEach(function () {
    $this->specialist = User::factory()->specialist()->create(['name' => 'Carlo Mendoza']);
});

test('recording part of an order marks it partially received', function () {
    $order = orderWith(['UTMP02-03' => 10, 'UTMS02-03' => 30], ['order_number' => '30650']);

    $this->actingAs($this->specialist)
        ->post(route('deliveries.store'), [...papers(),
            'received_on' => now()->toDateString(),
            'sales_invoice_number' => '1210000031492',
            'delivery_receipt_number' => ' DR-04567 ',
            'items' => [
                ['purchase_order_item_id' => itemOf($order, 'UTMP02-03'), 'quantity_received' => 10],
                ['purchase_order_item_id' => itemOf($order, 'UTMS02-03'), 'quantity_received' => 20],
            ],
        ])
        ->assertRedirect(route('deliveries.index', ['show' => 'received']))
        ->assertSessionHasNoErrors();

    $order->refresh();

    expect($order)
        ->delivery_status->toBe(DeliveryStatus::PartiallyReceived)
        ->quantity_ordered_total->toBe(40)
        ->quantity_received_total->toBe(30)
        ->and($order->percentReceived())->toBe(75)
        ->and($order->items()->pluck('quantity_delivered', 'item_code')->all())->toBe(['UTMP02-03' => 10, 'UTMS02-03' => 20])
        ->and(Delivery::sole())
        ->sales_invoice_number->toBe('1210000031492')
        ->delivery_receipt_number->toBe('DR-04567')
        ->recorded_by->toBe($this->specialist->id);
});

test('the SI # and DR # are required and checked, and the same papers on the same order are refused', function () {
    $order = orderWith(['UTMP02-03' => 10], ['order_number' => '30650']);
    $other = orderWith(['UTMP02-03' => 10], ['order_number' => '30722']);
    $delivery = fn (PurchaseOrder $for, array $papers): array => [
        ...$papers,
        'items' => [['purchase_order_item_id' => itemOf($for, 'UTMP02-03'), 'quantity_received' => 2]],
    ];
    $this->actingAs($this->specialist);

    $this->post(route('deliveries.store'), $delivery($order, ['sales_invoice_number' => '', 'delivery_receipt_number' => ' ']))
        ->assertSessionHasErrors([
            'sales_invoice_number' => 'Enter the SI # (Sales Invoice number) from Head Office\'s papers.',
            'delivery_receipt_number' => 'Enter the DR # (Delivery Receipt number) from Head Office\'s papers.',
        ]);
    $this->post(route('deliveries.store'), $delivery($order, ['sales_invoice_number' => 'SI#001', 'delivery_receipt_number' => 'DR-01-']))
        ->assertSessionHasErrors([
            'sales_invoice_number' => 'The SI # may have only letters, numbers, spaces, hyphens and slashes, e.g. SI-00123.',
            'delivery_receipt_number' => 'The DR # may have only letters, numbers, spaces, hyphens and slashes, e.g. DR-04567.',
        ]);
    expect(Delivery::count())->toBe(0);

    $this->post(route('deliveries.store'), $delivery($order, ['sales_invoice_number' => 'SI-00123', 'delivery_receipt_number' => 'DR 4567/26']))->assertSessionHasNoErrors();

    // The same papers again on the same order: recorded before, so refused (capitals do not matter).
    $this->post(route('deliveries.store'), $delivery($order, ['sales_invoice_number' => 'si-00123', 'delivery_receipt_number' => 'DR-NEW']))
        ->assertSessionHasErrors(['sales_invoice_number' => 'SI # SI-00123 was already recorded for Order #30650 on '.now()->format('M j, Y').'. Check the papers: this delivery may have been recorded before.']);
    // One invoice can cover another order.
    $this->post(route('deliveries.store'), $delivery($other, ['sales_invoice_number' => 'SI-00123', 'delivery_receipt_number' => 'DR 4567/26']))->assertSessionHasNoErrors();
    expect(Delivery::count())->toBe(2);

    // The phone app gets the same reasons.
    Sanctum::actingAs($this->specialist);
    $this->postJson(route('api.v1.specialist.deliveries.store'), $delivery($order, ['sales_invoice_number' => '', 'delivery_receipt_number' => 'DR-NEW']))
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['sales_invoice_number' => 'Enter the SI # (Sales Invoice number) from Head Office\'s papers.']);
    $this->postJson(route('api.v1.specialist.deliveries.store'), $delivery($order, ['sales_invoice_number' => 'SI-NEW', 'delivery_receipt_number' => 'dr 4567/26']))
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['delivery_receipt_number' => 'DR # DR 4567/26 was already recorded for Order #30650 on '.now()->format('M j, Y').'. Check the papers: this delivery may have been recorded before.']);
    expect(Delivery::count())->toBe(2);
});

test('one delivery can cover several orders, and a fully received order is completed', function () {
    $older = orderWith(['UTMP02-03' => 10], ['order_number' => '30650']);
    $newer = orderWith(['UTMP02-03' => 10], ['order_number' => '30722']);

    $this->actingAs($this->specialist)->post(route('deliveries.store'), [...papers(),
        'received_on' => now()->toDateString(),
        'items' => [
            ['purchase_order_item_id' => itemOf($older, 'UTMP02-03'), 'quantity_received' => 10],
            ['purchase_order_item_id' => itemOf($newer, 'UTMP02-03'), 'quantity_received' => 4],
        ],
    ])->assertSessionHasNoErrors();

    expect($older->refresh()->delivery_status)->toBe(DeliveryStatus::Completed)
        ->and($newer->refresh()->delivery_status)->toBe(DeliveryStatus::PartiallyReceived)
        ->and(Delivery::sole()->items)->toHaveCount(2);
});

test('receiving more than what is left of an item is refused', function () {
    $order = orderWith(['UTMP02-03' => 10], ['order_number' => '30650']);
    $order->items()->update(['quantity_delivered' => 4]);
    $order->refreshDeliveryProgress();

    $this->actingAs($this->specialist)
        ->post(route('deliveries.store'), [...papers(),
            'received_on' => now()->toDateString(),
            'items' => [['purchase_order_item_id' => itemOf($order, 'UTMP02-03'), 'quantity_received' => 7]],
        ])
        ->assertSessionHasErrors(['items.0.quantity_received' => 'Only 6 left to receive for Order #30650.']);

    expect(Delivery::count())->toBe(0);
});

test('a delivery is received on the day it is recorded, even when an older app sends a date', function () {
    $this->travelTo(CarbonImmutable::parse('2026-11-11 09:00', 'Asia/Manila'));
    $order = orderWith(['UTMP02-03' => 10]);

    $this->actingAs($this->specialist)
        ->post(route('deliveries.store'), [...papers(),
            'items' => [['purchase_order_item_id' => itemOf($order, 'UTMP02-03'), 'quantity_received' => 5]],
        ])
        ->assertSessionHasNoErrors();

    $this->post(route('deliveries.store'), [...papers(),
        'received_on' => '2026-11-05',
        'items' => [['purchase_order_item_id' => itemOf($order, 'UTMP02-03'), 'quantity_received' => 5]],
    ])->assertSessionHasNoErrors();

    expect(Delivery::query()->pluck('received_on')->map->toDateString()->all())->toBe(['2026-11-11', '2026-11-11']);
});

test('a delivery with nothing received is refused', function () {
    $order = orderWith(['UTMP02-03' => 10]);

    $this->actingAs($this->specialist)
        ->post(route('deliveries.store'), [...papers(),
            'received_on' => now()->toDateString(),
            'items' => [['purchase_order_item_id' => itemOf($order, 'UTMP02-03'), 'quantity_received' => 0]],
        ])
        ->assertSessionHasErrors(['items' => 'Enter how many arrived for at least one item.']);
});

test('record delivery lists the orders still waiting, oldest first, and each popup its items by code', function () {
    orderWith(['UTMP02-03' => 10, 'UTMS02-03' => 5], ['order_number' => '30722', 'date_ordered' => '2026-09-29']);
    orderWith(['UTMP02-03' => 10], ['order_number' => '30650', 'date_ordered' => '2026-09-17']);
    $closed = orderWith(['UTMCL02-03' => 5], ['order_number' => '30600']);
    $closed->forceFill(['closed_at' => now(), 'closed_reason' => 'Out of stock at Head Office'])->save();
    $closed->refreshDeliveryProgress();
    $done = orderWith(['UTMBL02-03' => 5], ['order_number' => '30601']);
    $done->items()->update(['quantity_delivered' => 5]);
    $done->refreshDeliveryProgress();

    $this->actingAs($this->specialist)
        ->get(route('deliveries.create'))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('deliveries/create')
            ->has('orders.data', 2)
            ->where('orders.data.0.order_number', '30650')
            ->where('orders.data.1.order_number', '30722')
            ->where('orders.data.1.quantity_remaining', 15)
        );

    $this->get(route('deliveries.create', ['search' => '30722']))->assertInertia(fn (Assert $page) => $page
        ->has('orders.data', 1)
        ->where('search', '30722'));

    $newer = PurchaseOrder::query()->where('order_number', '30722')->sole();
    $this->getJson(route('purchase-orders.waiting-items', $newer))
        ->assertJsonPath('groups.0.item_code', 'UTMP02-03')
        ->assertJsonPath('groups.0.rows.0.quantity_remaining', 10)
        ->assertJsonPath('groups.1.item_code', 'UTMS02-03');
});

test('the record delivery popup of an order lists only that order\'s waiting items', function () {
    $order = orderWith(['UTMP02-03' => 10, 'UTMS02-03' => 5], ['order_number' => '30722', 'date_ordered' => '2026-11-11']);
    orderWith(['UTMP02-03' => 10], ['order_number' => '30650']);
    $order->items()->where('item_code', 'UTMS02-03')->update(['quantity_delivered' => 5]);
    $order->refreshDeliveryProgress();

    $this->actingAs($this->specialist)
        ->getJson(route('purchase-orders.waiting-items', $order))
        ->assertOk()
        ->assertJsonPath('order_number', '30722')
        ->assertJsonPath('date_ordered', '2026-11-11')
        ->assertJsonPath('is_open', true)
        ->assertJsonCount(1, 'groups')
        ->assertJsonPath('groups.0.item_code', 'UTMP02-03')
        ->assertJsonCount(1, 'groups.0.rows')
        ->assertJsonPath('groups.0.rows.0.order_number', '30722');

    $this->actingAs(User::factory()->cashier()->create())
        ->getJson(route('purchase-orders.waiting-items', $order))
        ->assertForbidden();
});

test('a delivery recorded from an order\'s popup stays on the page it came from', function () {
    $order = orderWith(['UTMP02-03' => 10], ['order_number' => '30650']);

    $this->actingAs($this->specialist)
        ->from(route('purchase-orders.index'))
        ->post(route('deliveries.store'), [...papers(),
            'received_on' => now()->toDateString(),
            'stay_on_page' => true,
            'items' => [['purchase_order_item_id' => itemOf($order, 'UTMP02-03'), 'quantity_received' => 10]],
        ])
        ->assertRedirect(route('purchase-orders.index'))
        ->assertSessionHasNoErrors();

    expect($order->refresh()->delivery_status)->toBe(DeliveryStatus::Completed);
});

test('a received quantity that is not a whole number is refused with a plain message', function (mixed $typed) {
    $order = orderWith(['UTMP02-03' => 10], ['order_number' => '30650']);

    $this->actingAs($this->specialist)
        ->post(route('deliveries.store'), [...papers(),
            'received_on' => now()->toDateString(),
            'items' => [['purchase_order_item_id' => itemOf($order, 'UTMP02-03'), 'quantity_received' => $typed]],
        ])
        ->assertSessionHasErrors(['items.0.quantity_received' => 'Enter a whole number, e.g. 5.']);

    expect($order->refresh()->items()->sole()->quantity_delivered)->toBe(0);
})->with(['.5', 'abc', '2.5']);

test('an order not complete after the follow-up days is shown to follow up with Head Office', function () {
    $this->travelTo(CarbonImmutable::parse('2026-10-29 09:00', 'Asia/Manila'));
    $due = orderWith(['UTMP02-03' => 10], ['order_number' => '30722', 'date_ordered' => '2026-09-29']);
    orderWith(['UTMS02-03' => 10], ['order_number' => '30801', 'date_ordered' => '2026-10-03']);
    $arrived = orderWith(['UTMS04-01' => 5], ['order_number' => '30650', 'date_ordered' => '2026-09-01']);
    $arrived->items()->update(['quantity_delivered' => 5]);
    $arrived->refreshDeliveryProgress();

    $this->actingAs($this->specialist)->get(route('deliveries.index'))->assertInertia(fn (Assert $page) => $page
        ->where('cards.delayed', 1)
        ->where('cards.follow_up_days', 30)
        ->where('cards.awaiting', 2));

    $this->get(route('deliveries.index', ['show' => 'delayed']))->assertInertia(fn (Assert $page) => $page
        ->has('waitingOrders.data', 1)
        ->where('waitingOrders.data.0.id', $due->id)
        ->where('waitingOrders.data.0.days_since_ordered', 30));

    $this->travelTo(CarbonImmutable::parse('2026-10-28 09:00', 'Asia/Manila'));
    $this->get(route('deliveries.index'))->assertInertia(fn (Assert $page) => $page->where('cards.delayed', 0));
});

test('the Specialist chooses after how many days orders are followed up', function () {
    $this->travelTo(CarbonImmutable::parse('2026-10-14 09:00', 'Asia/Manila'));
    orderWith(['UTMP02-03' => 10], ['order_number' => '30722', 'date_ordered' => '2026-09-29']);
    $this->actingAs($this->specialist);

    $this->patch(route('maintenance.follow-up-days'), ['follow_up_days' => 10])
        ->assertSessionHasErrors(['follow_up_days' => 'Choose 14, 21, 30, 45 or 60 days.']);

    $this->patch(route('maintenance.follow-up-days'), ['follow_up_days' => 14])->assertSessionHasNoErrors();

    $this->get(route('maintenance.index'))->assertInertia(fn (Assert $page) => $page
        ->where('followUpDays.value', 14)
        ->where('followUpDays.changed_by', 'Carlo Mendoza'));
    $this->get(route('deliveries.index'))->assertInertia(fn (Assert $page) => $page
        ->where('cards.delayed', 1)
        ->where('cards.follow_up_days', 14));

    $this->actingAs(User::factory()->schoolAdmin()->create())
        ->patch(route('maintenance.follow-up-days'), ['follow_up_days' => 30])
        ->assertForbidden();
});

test('an order can be closed short with a reason', function () {
    $order = orderWith(['UTMP02-04' => 10], ['order_number' => '30650']);
    $this->actingAs($this->specialist);

    $this->post(route('purchase-orders.close', $order), ['reason' => ''])
        ->assertSessionHasErrors(['reason' => 'Describe why this order is being closed.']);

    $this->post(route('purchase-orders.close', $order), ['reason' => 'Head Office said the M/L polos are out of stock.'])
        ->assertSessionHasNoErrors();

    expect($order->refresh())
        ->delivery_status->toBe(DeliveryStatus::CompletedShort)
        ->closed_reason->toBe('Head Office said the M/L polos are out of stock.')
        ->closed_by->toBe($this->specialist->id);

    $this->post(route('deliveries.store'), [...papers(),
        'received_on' => now()->toDateString(),
        'items' => [['purchase_order_item_id' => itemOf($order, 'UTMP02-04'), 'quantity_received' => 1]],
    ])->assertSessionHasErrors(['items.0.quantity_received' => 'Order #30650 is already Completed (some missing).']);
});

test('the list puts orders still waiting first, the oldest at the top, and can be filtered by delivery status', function () {
    $done = orderWith(['A-1' => 5], ['order_number' => '30001', 'date_ordered' => '2026-08-15']);
    $done->items()->update(['quantity_delivered' => 5]);
    $done->refreshDeliveryProgress();
    orderWith(['A-2' => 5], ['order_number' => '30002', 'date_ordered' => '2026-09-10']);
    orderWith(['A-3' => 5], ['order_number' => '30003', 'date_ordered' => '2026-09-01']);
    $partial = orderWith(['A-4' => 5], ['order_number' => '30004', 'date_ordered' => '2026-09-20']);
    $partial->items()->update(['quantity_delivered' => 2]);
    $partial->refreshDeliveryProgress();

    $this->actingAs($this->specialist)
        ->get(route('purchase-orders.index'))
        ->assertInertia(fn (Assert $page) => $page
            ->where('filters.sort', 'oldest_waiting')
            ->where('purchaseOrders.data.0.order_number', '30003')
            ->where('purchaseOrders.data.1.order_number', '30002')
            ->where('purchaseOrders.data.2.order_number', '30004')
            ->where('purchaseOrders.data.3.order_number', '30001')
            ->where('purchaseOrders.data.0.delivery_status_label', 'Awaiting Delivery')
        );

    $this->get(route('purchase-orders.index', ['status' => 'partially_received']))
        ->assertInertia(fn (Assert $page) => $page
            ->has('purchaseOrders.data', 1)
            ->where('purchaseOrders.data.0.order_number', '30004')
            ->where('purchaseOrders.data.0.percent_received', 40)
        );

    $this->get(route('purchase-orders.index', ['sort' => 'newest']))
        ->assertInertia(fn (Assert $page) => $page->where('purchaseOrders.data.0.order_number', '30004'));
});

test('the details window shows what arrived, what is left and the delivery history', function () {
    $order = orderWith(['UTMP02-03' => 10], ['order_number' => '30650']);
    $this->actingAs($this->specialist)->post(route('deliveries.store'), [...papers(),
        'received_on' => now()->toDateString(),
        'sales_invoice_number' => '1210000031492',
        'items' => [['purchase_order_item_id' => itemOf($order, 'UTMP02-03'), 'quantity_received' => 6]],
    ]);

    $this->getJson(route('purchase-orders.show', $order))
        ->assertOk()
        ->assertJsonPath('delivery_status', 'partially_received')
        ->assertJsonPath('percent_received', 60)
        ->assertJsonPath('items.0.quantity_received', 6)
        ->assertJsonPath('items.0.quantity_remaining', 4)
        ->assertJsonPath('deliveries.0.sales_invoice_number', '1210000031492')
        ->assertJsonPath('deliveries.0.recorded_by', 'Carlo Mendoza')
        ->assertJsonPath('deliveries.0.items.0.quantity_received', 6);
});

test('deliveries can be searched by SI # or Order #', function () {
    $order = orderWith(['UTMP02-03' => 10], ['order_number' => '30650']);
    $other = orderWith(['UTMS02-03' => 10], ['order_number' => '30722']);
    $this->actingAs($this->specialist);

    $this->post(route('deliveries.store'), [...papers(),
        'received_on' => now()->toDateString(),
        'sales_invoice_number' => '1210000031492',
        'items' => [['purchase_order_item_id' => itemOf($order, 'UTMP02-03'), 'quantity_received' => 1]],
    ]);
    $this->post(route('deliveries.store'), [...papers(),
        'received_on' => now()->toDateString(),
        'sales_invoice_number' => '1210000039999',
        'items' => [['purchase_order_item_id' => itemOf($other, 'UTMS02-03'), 'quantity_received' => 1]],
    ]);

    $this->get(route('deliveries.index', ['show' => 'received', 'search' => '31492']))
        ->assertInertia(fn (Assert $page) => $page
            ->has('deliveries.data', 1)
            ->where('deliveries.data.0.order_numbers', ['30650'])
        );

    $this->get(route('deliveries.index', ['show' => 'received', 'search' => '#30722']))
        ->assertInertia(fn (Assert $page) => $page
            ->has('deliveries.data', 1)
            ->where('deliveries.data.0.sales_invoice_number', '1210000039999')
        );
});

test('the deliveries page shows what arrived, what is still to come, and a delivery\'s details', function () {
    $older = orderWith(['UTMP02-03' => 10], ['order_number' => '30650', 'date_ordered' => now()->subDays(40)->toDateString()]);
    $newer = orderWith(['UTMS02-03' => 10], ['order_number' => '30722', 'date_ordered' => now()->subDays(3)->toDateString()]);
    $arrived = orderWith(['UTMS04-01' => 5], ['order_number' => '30801']);
    $this->actingAs($this->specialist);

    $this->post(route('deliveries.store'), [...papers(),
        'received_on' => now()->toDateString(),
        'sales_invoice_number' => '1210000031492',
        'items' => [['purchase_order_item_id' => itemOf($arrived, 'UTMS04-01'), 'quantity_received' => 5]],
    ])->assertSessionHasNoErrors();
    $delivery = Delivery::sole();

    // Awaiting Delivery opens first; the cards count every list.
    $this->get(route('deliveries.index'))->assertInertia(fn (Assert $page) => $page
        ->where('filters.show', 'awaiting')
        ->where('cards.awaiting', 2)
        ->where('cards.pieces_to_come', 20)
        ->where('cards.delayed', 1)
        ->where('cards.received', 1)
        ->where('cards.last_received_on', now()->toDateString())
        ->where('deliveries', null)
        ->where('waitingOrders.data.0.id', $older->id)
        ->where('waitingOrders.data.0.days_since_ordered', 40)
        ->where('waitingOrders.data.1.id', $newer->id)
        ->where('waitingOrders.data.1.quantity_remaining', 10)
        ->has('waitingOrders.data', 2)
    );
    $this->get(route('deliveries.index', ['show' => 'delayed']))->assertInertia(fn (Assert $page) => $page
        ->has('waitingOrders.data', 1)
        ->where('waitingOrders.data.0.order_number', '30650'));

    $this->get(route('deliveries.index', ['show' => 'received']))->assertInertia(fn (Assert $page) => $page
        ->where('filters.period', 'all')
        ->where('deliveries.data.0.first_item.item_code', 'UTMS04-01')
        ->where('deliveries.data.0.first_item.product', null)
        ->where('deliveries.data.0.items_count', 1)
        ->where('deliveries.data.0.items_not_in_stock', 1)
        ->where('waitingOrders', null));

    // The Received card and list follow the period.
    $lastYear = ['show' => 'received', 'period' => 'custom', 'date_from' => now()->subYear()->startOfMonth()->toDateString(), 'date_to' => now()->subYear()->endOfMonth()->toDateString()];
    $this->get(route('deliveries.index', $lastYear))->assertInertia(fn (Assert $page) => $page
        ->where('cards.received', 0)
        ->where('cards.last_received_on', null)
        ->has('deliveries.data', 0));

    $this->get(route('deliveries.index', ['show' => 'waiting']))->assertSessionHasErrors(['show' => 'Choose Awaiting Delivery, Delayed Deliveries or Received.']);

    $this->get(route('deliveries.index', ['details' => $delivery->id]))->assertInertia(fn (Assert $page) => $page
        ->missing('details')
        ->reloadOnly('details', fn (Assert $reload) => $reload
            ->where('details.sales_invoice_number', '1210000031492')
            ->where('details.items.0.quantity_received', 5)
            ->where('details.items.0.product', null)
            ->where('details.orders.0.order_number', '30801')
            ->where('details.orders.0.delivery_status', 'completed')));
});

test('the percentage received rounds the usual way, but not to 100 or 0 too early', function (int $received, int $ordered, int $percent) {
    $order = PurchaseOrder::factory()->make(['quantity_received_total' => $received, 'quantity_ordered_total' => $ordered]);

    expect($order->percentReceived())->toBe($percent);
})->with([
    '288 of 432' => [288, 432, 67],
    '42 of 57' => [42, 57, 74],
    '199 of 200 is not complete' => [199, 200, 99],
    '1 of 1,000 arrived something' => [1, 1000, 1],
    'nothing yet' => [0, 20, 0],
    'all of it' => [20, 20, 100],
]);

test('the deliveries page shows 10 deliveries or waiting orders a page', function () {
    Delivery::factory()->count(11)->sequence(fn ($sequence) => ['received_on' => sprintf('2026-10-%02d', $sequence->index + 1)])->create();
    foreach (range(1, 11) as $number) {
        orderWith(['UTMP02-03' => 10], ['order_number' => (string) (30650 + $number), 'date_ordered' => sprintf('2026-10-%02d', $number)]);
    }

    $this->actingAs($this->specialist);
    $this->get(route('deliveries.index', ['show' => 'received', 'period' => 'all']))->assertInertia(fn (Assert $page) => $page
        ->has('deliveries.data', 10)
        ->where('deliveries.data.0.received_on', '2026-10-11')
        ->where('deliveries.last_page', 2));
    $this->get(route('deliveries.index', ['show' => 'received', 'period' => 'all', 'page' => 2]))->assertInertia(fn (Assert $page) => $page
        ->has('deliveries.data', 1)
        ->where('deliveries.data.0.received_on', '2026-10-01'));
    $this->get(route('deliveries.index', ['page' => 2]))->assertInertia(fn (Assert $page) => $page
        ->has('waitingOrders.data', 1)
        ->where('waitingOrders.data.0.order_number', '30661'));
});

test('the cashier cannot see or record deliveries (the Specialist and the School Admin can)', function () {
    $order = orderWith(['UTMP02-03' => 10]);
    $this->actingAs(User::factory()->cashier()->create());

    $this->get(route('deliveries.index'))->assertForbidden();
    $this->get(route('deliveries.create'))->assertForbidden();
    $this->post(route('deliveries.store'), [...papers()])->assertForbidden();
    $this->post(route('purchase-orders.close', $order), [])->assertForbidden();
    $this->getJson(route('purchase-orders.show', $order))->assertForbidden();

    expect($order->refresh()->delivery_status->value)->toBe('awaiting');
});
