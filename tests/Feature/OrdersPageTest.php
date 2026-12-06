<?php

use App\Enums\OrderStatus;
use App\Enums\PaymentMethod;
use App\Enums\PreorderStatus;
use App\Enums\ProductStatus;
use App\Models\Order;
use App\Models\Payment;
use App\Models\Preorder;
use App\Models\PreorderSlip;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\User;
use Carbon\CarbonImmutable;
use Inertia\Testing\AssertableInertia as Assert;

beforeEach(function () {
    $this->travelTo(CarbonImmutable::parse('2026-12-06 10:00', 'Asia/Manila'));
    $this->specialist = User::factory()->specialist()->create(['name' => 'Carlo Mendoza']);
    $this->juan = User::factory()->student()->create(['name' => 'Juan Dela Cruz']);
});

/**
 * Juan's order paid at the cashier with this OR# (null: paid before OR#s were typed).
 */
function paidOrder(?string $orNumber, PaymentMethod $method = PaymentMethod::Cash): Order
{
    $order = Order::factory()->for(test()->juan, 'student')->create(['status' => OrderStatus::Paid, 'paid_at' => now()]);
    Payment::factory()->for($order)->for(test()->juan, 'buyer')->create(['or_number' => $orNumber, 'method' => $method]);

    return $order;
}

test('the cards choose the list: Ready to Release first, and the chosen card again shows every order', function () {
    paidOrder('0012345');
    Order::factory()->for($this->juan, 'student')->create();
    Order::factory()->for($this->juan, 'student')->create(['status' => OrderStatus::Cancelled, 'cancelled_at' => now()]);
    $this->actingAs($this->specialist);

    $this->get(route('orders.index'))->assertInertia(fn (Assert $page) => $page
        ->component('orders/index')
        ->where('filters.show', 'paid')
        ->where('filters.period', 'all')
        ->where('counts', ['paid' => 1, 'placed' => 1, 'picked_up' => 0, 'cancelled' => 1])
        ->has('orders.data', 1)
        ->where('orders.data.0.payment_reference', 'OR# 0012345')
        ->where('orders.data.0.payment_method', 'Cash'));

    $this->get(route('orders.index', ['show' => 'all']))
        ->assertInertia(fn (Assert $page) => $page->has('orders.data', 3));
});

test('Released and Cancelled follow the period, on their cards and lists', function () {
    Order::factory()->for($this->juan, 'student')->create(['status' => OrderStatus::PickedUp, 'picked_up_at' => now()]);
    Order::factory()->for($this->juan, 'student')->create(['status' => OrderStatus::PickedUp, 'picked_up_at' => now()->subMonth()]);
    Order::factory()->for($this->juan, 'student')->create(['status' => OrderStatus::Cancelled, 'cancelled_at' => now()->subMonth()]);
    $this->actingAs($this->specialist);

    $this->get(route('orders.index', ['show' => 'picked_up']))->assertInertia(fn (Assert $page) => $page
        ->where('counts.picked_up', 2)
        ->has('orders.data', 2));

    $this->get(route('orders.index', ['show' => 'picked_up', 'period' => 'month']))->assertInertia(fn (Assert $page) => $page
        ->where('filters.period', 'month')
        ->where('counts.picked_up', 1)
        ->where('counts.cancelled', 0)
        ->has('orders.data', 1));

    $this->get(route('orders.index', ['show' => 'cancelled', 'period' => 'custom', 'date_from' => '2026-11-01', 'date_to' => '2026-11-30']))
        ->assertInertia(fn (Assert $page) => $page->where('counts.cancelled', 1)->has('orders.data', 1));
});

test('a payment from before OR#s shows its old receipt number', function () {
    $order = paidOrder(null, PaymentMethod::GCash);
    $receipt = Payment::query()->sole()->receipt_number;

    $this->actingAs($this->specialist)->get(route('orders.index'))->assertInertia(fn (Assert $page) => $page
        ->where('orders.data.0.number', $order->number)
        ->where('orders.data.0.payment_reference', "Receipt {$receipt}")
        ->where('orders.data.0.payment_method', 'GCash'));
});

test('a wrong card or period in the address says which choices there are', function (array $query, string $message) {
    $this->actingAs($this->specialist)
        ->get(route('orders.index', $query))
        ->assertRedirect(route('orders.index'))
        ->assertInertiaFlash('toast.message', "{$message} The list is shown without its filters.");
})->with([
    'card' => [['show' => 'ready'], 'Choose Ready to Release, Awaiting Payment, Released, Cancelled or All.'],
    'period' => [['show' => 'picked_up', 'period' => 'decade'], 'Choose Today, This Week, This Month, This Semester, This School Year, All Time, or From and To days.'],
    'future day' => [['show' => 'cancelled', 'period' => 'custom', 'date_from' => '2026-12-01', 'date_to' => '2026-12-31'], 'The "To" date cannot be after today.'],
]);

test('typing an OR# opens the order it paid for, in any case and with "OR#" in front', function (string $typed) {
    $order = paidOrder('A-0012345');

    $this->actingAs($this->specialist)->get(route('orders.slip', ['code' => $typed]))->assertInertia(fn (Assert $page) => $page
        ->component('orders/slip')
        ->where('result.order.number', $order->number)
        ->where('result.order.payment_reference', 'OR# A-0012345')
        ->where('preorderResult', null)
        ->where('foundBy', ['or_number' => 'A-0012345', 'undone_on' => null]));
})->with(['A-0012345', 'a-0012345', 'OR# a-0012345', '#A-0012345']);

test('typing an OR# opens the paid preorder slip it paid for, with its OR#', function () {
    $hoodie = Product::factory()->create(['name' => 'STI Varsity Hoodie', 'status' => ProductStatus::Preorder, 'price_centavos' => 65000]);
    $medium = ProductVariant::factory()->for($hoodie)->create(['combination' => 'Size: M', 'choices' => [['option' => 'Size', 'choice' => 'M']]]);
    $preorder = Preorder::factory()->forVariant($medium)->for($this->juan, 'student')->create(['quantity' => 2, 'status' => PreorderStatus::Active, 'price_centavos' => 65000]);
    $slip = PreorderSlip::forBatch($preorder);
    $slip->forceFill(['paid_at' => now(), 'paid_centavos' => 130000])->save();
    Payment::factory()->for($this->juan, 'buyer')->create(['order_id' => null, 'preorder_slip_id' => $slip->id, 'or_number' => '0012345']);

    $this->actingAs($this->specialist)->get(route('orders.slip', ['code' => '0012345']))->assertInertia(fn (Assert $page) => $page
        ->where('result', null)
        ->where('preorderResult.slip.number', $slip->number)
        ->where('preorderResult.slip.or_number', '0012345')
        ->where('foundBy.or_number', '0012345'));

    // The dashboard's Preorders list finds it by its OR# too, and shows it.
    $this->getJson(route('preorder-slips.index', ['tab' => 'paid', 'search' => '12345']))
        ->assertJsonPath('data.*.buyer_name', ['Juan Dela Cruz'])
        ->assertJsonPath('data.0.slips.0.or_number', '0012345');
    $this->getJson(route('preorder-slips.index', ['tab' => 'paid', 'search' => '99999']))
        ->assertJsonPath('total', 0);
});

test('an OR# the cashier undid still opens its order, and says it was undone', function () {
    $order = paidOrder('0012340');
    Payment::query()->sole()->forceFill(['voided_at' => now()->subDay(), 'void_reason' => 'Scanned the wrong slip.'])->save();
    $order->forceFill(['status' => OrderStatus::Placed, 'paid_at' => null])->save();

    $this->actingAs($this->specialist)->get(route('orders.slip', ['code' => '0012340']))->assertInertia(fn (Assert $page) => $page
        ->where('result.order.status', 'placed')
        ->where('result.order.payment_reference', null)
        ->where('foundBy', ['or_number' => '0012340', 'undone_on' => 'Dec 5, 2026']));

    // Searching the list by an undone OR# finds nothing.
    $this->get(route('orders.index', ['show' => 'all', 'search' => '0012340']))
        ->assertInertia(fn (Assert $page) => $page->has('orders.data', 0));
});

test('Enter in the search box opens the slip of an exact order number or OR#', function (string $typed) {
    $order = paidOrder('0012345');
    $typed = str_replace('{number}', strtolower($order->number), $typed);

    $this->actingAs($this->specialist)
        ->get(route('orders.index', ['search' => $typed, 'find' => 1]))
        ->assertRedirect(route('orders.slip', ['code' => $typed]));
})->with(['order number' => '{number}', 'OR#' => 'OR# 0012345']);

test('Enter in the search box with anything else searches the list, on the same card', function () {
    paidOrder('0012345');
    $this->actingAs($this->specialist);

    $this->get(route('orders.index', ['show' => 'all', 'search' => 'Juan', 'find' => 1]))
        ->assertRedirect(route('orders.index', ['show' => 'all', 'search' => 'Juan']));

    // Part of an OR# is searched, not opened.
    $this->get(route('orders.index', ['search' => '12345', 'find' => 1]))
        ->assertRedirect(route('orders.index', ['search' => '12345']));
});

test('an OR# no payment has is not a PROWARE slip', function () {
    paidOrder('0012345');

    $this->actingAs($this->specialist)->get(route('orders.slip', ['code' => '0099999']))->assertInertia(fn (Assert $page) => $page
        ->where('result', null)
        ->where('preorderResult', null)
        ->where('foundBy', null));
});
