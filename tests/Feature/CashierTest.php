<?php

use App\Enums\OrderStatus;
use App\Enums\PaymentMethod;
use App\Enums\PreorderStatus;
use App\Enums\ProductStatus;
use App\Models\CartItem;
use App\Models\Order;
use App\Models\Payment;
use App\Models\Preorder;
use App\Models\PreorderSlip;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\StockMovement;
use App\Models\User;
use App\Notifications\OrderPaid;
use App\Notifications\PaymentRecorded;
use App\Notifications\PaymentUndone;
use App\Notifications\PaymentUndoneForStaff;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Notification;
use Inertia\Testing\AssertableInertia as Assert;
use Laravel\Sanctum\Sanctum;

beforeEach(function () {
    $this->travelTo(CarbonImmutable::parse('2026-11-20 10:00', 'Asia/Manila'));
    $this->cashier = User::factory()->cashier()->create(['name' => 'Cashier 1']);
    $this->specialist = User::factory()->specialist()->create(['name' => 'Carlo Mendoza']);
    $this->schoolAdmin = User::factory()->schoolAdmin()->create(['name' => 'Liza Garcia']);
    $this->juan = User::factory()->student()->create(['name' => 'Juan Dela Cruz', 'student_id' => '02000123456']);
    // STI Lanyard at ₱80, 3 in stock.
    $this->lanyard = ProductVariant::factory()
        ->for(Product::factory()->create(['name' => 'STI Lanyard', 'price_centavos' => 8000, 'status' => ProductStatus::Available, 'low_stock_alert_at' => 0]))
        ->create(['stock_on_hand' => 3]);
    StockMovement::factory()->for($this->lanyard, 'variant')->create();
});

/** The buyer orders $pieces lanyards through the cart. */
function lanyardOrder(User $buyer, int $pieces): Order
{
    CartItem::factory()->for($buyer, 'student')->for(test()->lanyard, 'variant')->create(['quantity' => $pieces]);
    test()->actingAs($buyer)->post(route('my-orders.store'))->assertSessionHasNoErrors();

    return Order::query()->where('user_id', $buyer->id)->latest('id')->firstOrFail();
}

test('signing in takes the cashier to the Dashboard; the Specialist and buyers cannot open the cashier pages', function () {
    $order = lanyardOrder($this->juan, 1);

    $this->actingAs($this->cashier)->get(route('dashboard'))->assertRedirect(route('cashier.index'));
    $this->get(route('cashier.index'))->assertOk()->assertInertia(fn (Assert $page) => $page
        ->component('cashier/dashboard')
        ->where('today.count', 0)
        ->where('awaiting.orders', 1)
        ->where('awaiting.total_centavos', 8000)
        ->where('waiting.0.number', $order->number));
    $this->get(route('orders.index'))->assertForbidden();
    $this->get(route('products.index'))->assertForbidden();

    foreach ([$this->specialist, $this->juan] as $other) {
        $this->actingAs($other);

        foreach (['cashier.index', 'cashier.record', 'cashier.awaiting.index', 'cashier.payments.index', 'cashier.collections.index', 'cashier.payments.export', 'cashier.collections.daily'] as $page) {
            $this->get(route($page))->assertForbidden();
        }

        $this->post(route('cashier.orders.paid', $order), paidInCash())->assertForbidden();
    }

    Sanctum::actingAs($this->specialist);
    $this->postJson(route('api.v1.cashier.orders.paid', $order), paidInCash())->assertForbidden();
    $this->getJson(route('api.v1.cashier.payments'))->assertForbidden();
    expect($order->refresh()->status)->toBe(OrderStatus::Placed)->and(Payment::count())->toBe(0);
});

test('a cash payment is recorded with the OR# of the official receipt and the change; the buyer is told, the Specialist only that it is paid', function () {
    Notification::fake();
    $order = lanyardOrder($this->juan, 2);
    $this->actingAs($this->cashier);
    $recordPage = route('cashier.record', ['code' => $order->slip_code]);

    $this->get($recordPage)->assertInertia(fn (Assert $page) => $page
        ->component('cashier/record')
        ->where('result.can_mark_paid', true)
        ->where('result.to_collect_centavos', 16000)
        ->where('result.receipt', null)
        ->where('result.payment', null)
        ->missing('paidToday'));

    // Back on Record Payment, which now shows how it was paid: the OR#, the cash received and change, who and when.
    $this->from($recordPage)->post(route('cashier.orders.paid', $order), ['method' => 'cash', 'amount_received' => '200', 'or_number' => '0012345'])
        ->assertRedirect($recordPage)
        // The paid slip confirms it, not a success pop-up.
        ->assertInertiaFlashMissing('toast');
    $payment = Payment::sole();
    $this->get($recordPage)->assertInertia(fn (Assert $page) => $page
        ->where('result.can_mark_paid', false)
        ->where('result.receipt.or_number', '0012345')
        ->where('result.payment.or_number', '0012345')
        ->where('result.payment.method', 'cash')
        ->where('result.payment.amount_centavos', 16000)
        ->where('result.payment.amount_received_centavos', 20000)
        ->where('result.payment.change_centavos', 4000)
        ->where('result.payment.cashier', 'Cashier 1')
        ->where('result.payment.paid_at', fn (string $paidAt): bool => CarbonImmutable::parse($paidAt)->equalTo(now())));

    expect($payment)
        ->or_number->toBe('0012345')
        ->receipt_number->toBe('RCT-2026-'.str_pad((string) $payment->id, 6, '0', STR_PAD_LEFT))
        ->method->toBe(PaymentMethod::Cash)
        ->amount_centavos->toBe(16000)
        ->amount_received_centavos->toBe(20000)
        ->change_centavos->toBe(4000)
        ->received_by->toBe($this->cashier->id)
        ->and($payment->snapshot['lines'])->toBe([['quantity' => 2, 'item' => 'STI Lanyard', 'unit_price_centavos' => 8000, 'amount_centavos' => 16000]])
        ->and($order->refresh())->status->toBe(OrderStatus::Paid)
        ->and($this->lanyard->refresh())->held_pieces->toBe(2);

    Notification::assertSentTo($this->juan, OrderPaid::class, fn (OrderPaid $notice): bool => $notice->toPush($this->juan)['body']
        === "₱160.00 has been received (OR# 0012345, Payment Receipt {$payment->receipt_number}). Present your issuance slip at the PROWARE office to claim your items.");
    Notification::assertSentTo($this->specialist, PaymentRecorded::class, function (PaymentRecorded $notice) use ($order): bool {
        expect($notice->toPush($this->specialist))->title->toBe("Paid: {$order->number} · Juan Dela Cruz")->body->toBe('₱160.00 paid. Ready for release.')
            ->and($notice->toArray($this->specialist))->not->toHaveKeys(['cashier', 'method', 'receipt_number']);

        return true;
    });
});

test('the cashier has no receipt pages any more; the buyer still sees and prints their own Payment Receipt, with the OR#', function () {
    $order = lanyardOrder($this->juan, 1);
    $this->actingAs($this->cashier)->post(route('cashier.orders.paid', $order), [...paidInCash('80'), 'or_number' => '0012345']);
    $payment = Payment::sole();

    $this->get("/cashier/receipts/{$payment->id}")->assertNotFound();
    $this->get("/cashier/receipts/{$payment->id}/print")->assertNotFound();

    // The buyer sees and prints their own copy; another buyer cannot.
    $this->actingAs($this->juan)->get(route('my-receipts.show', $payment))->assertInertia(fn (Assert $page) => $page
        ->component('storefront/payment-receipt')
        ->where('receipt.row.or_number', '0012345')
        ->where('receipt.row.cashier', 'Cashier 1')
        ->where('paidFor', ['label' => 'View Issuance Slip', 'url' => route('my-orders.slip', $order)]));
    $this->get(route('my-receipts.print', $payment))->assertInertia(fn (Assert $page) => $page->where('buyerCopy', true));
    $this->get(route('my-orders.slip', $order))->assertInertia(fn (Assert $page) => $page->where('receipt.receipt_number', $payment->receipt_number));
    $this->actingAs(User::factory()->student()->create())->get(route('my-receipts.show', $payment))->assertNotFound();
});

test('the OR# is required, letters, numbers and dashes only (up to 20), kept in capitals, and used on one payment only', function () {
    $order = lanyardOrder($this->juan, 1);
    $other = lanyardOrder(User::factory()->student()->create(), 1);
    $this->actingAs($this->cashier);
    $cash = ['method' => 'cash', 'amount_received' => '80'];

    $this->post(route('cashier.orders.paid', $order), $cash)->assertSessionHasErrors(['or_number' => 'Enter the OR# of the official receipt.']);
    $this->post(route('cashier.orders.paid', $order), [...$cash, 'or_number' => '   '])->assertSessionHasErrors(['or_number' => 'Enter the OR# of the official receipt.']);
    $this->post(route('cashier.orders.paid', $order), [...$cash, 'or_number' => '0012 345'])
        ->assertSessionHasErrors(['or_number' => 'The OR# can have only letters, numbers and dashes, e.g. 0012345 or A-0012345.']);
    $this->post(route('cashier.orders.paid', $order), [...$cash, 'or_number' => 'A--1'])
        ->assertSessionHasErrors(['or_number' => 'The OR# can have only letters, numbers and dashes, e.g. 0012345 or A-0012345.']);
    $this->post(route('cashier.orders.paid', $order), [...$cash, 'or_number' => str_repeat('1', 21)])
        ->assertSessionHasErrors(['or_number' => 'The OR# can have at most 20 characters.']);
    expect(Payment::count())->toBe(0)->and($order->refresh()->status)->toBe(OrderStatus::Placed);

    // Typed in small letters with spaces around: kept trimmed, in capitals.
    $this->post(route('cashier.orders.paid', $order), [...$cash, 'or_number' => ' a-0012345 '])->assertSessionHasNoErrors();
    expect(Payment::sole()->or_number)->toBe('A-0012345');

    // Another payment with the same OR# (in any letters) is refused, on the website and the phone.
    $this->post(route('cashier.orders.paid', $other), [...$cash, 'or_number' => 'a-0012345'])
        ->assertSessionHasErrors(['or_number' => 'OR# A-0012345 was already recorded. Enter the OR# of this official receipt.']);
    Sanctum::actingAs($this->cashier);
    $this->postJson(route('api.v1.cashier.orders.paid', $other), [...$cash, 'or_number' => 'A-0012345'])->assertUnprocessable()
        ->assertJsonValidationErrors(['or_number' => 'OR# A-0012345 was already recorded. Enter the OR# of this official receipt.']);
    expect($other->refresh()->status)->toBe(OrderStatus::Placed)->and(Payment::count())->toBe(1);
});

test('a GCash payment needs its 13-digit reference, used on one payment only', function () {
    $order = lanyardOrder($this->juan, 1);
    $other = lanyardOrder(User::factory()->student()->create(), 1);
    $this->actingAs($this->cashier);

    $this->post(route('cashier.orders.paid', $order), ['method' => 'gcash'])
        ->assertSessionHasErrors(['gcash_reference' => 'Enter the 13-digit GCash reference number.']);
    $this->post(route('cashier.orders.paid', $order), ['method' => 'gcash', 'gcash_reference' => '12345'])
        ->assertSessionHasErrors(['gcash_reference' => 'The GCash reference number must be exactly 13 digits.']);
    $this->post(route('cashier.orders.paid', $order), ['method' => 'gcash', 'gcash_reference' => '1234 567 89012A'])
        ->assertSessionHasErrors(['gcash_reference' => 'The GCash reference number must be exactly 13 digits.']);

    // Typed with spaces: read as its digits.
    $this->post(route('cashier.orders.paid', $order), ['method' => 'gcash', 'gcash_reference' => '1234 567 890123', 'or_number' => '0012345'])->assertSessionHasNoErrors();
    $payment = Payment::sole();
    expect($payment)->method->toBe(PaymentMethod::GCash)->gcash_reference->toBe('1234567890123')->amount_received_centavos->toBeNull()->change_centavos->toBeNull();

    $this->post(route('cashier.orders.paid', $other), ['method' => 'gcash', 'gcash_reference' => '1234567890123', 'or_number' => '0012346'])
        ->assertSessionHasErrors(['gcash_reference' => 'GCash reference 1234567890123 was already recorded on OR# 0012345.']);
    expect($other->refresh()->status)->toBe(OrderStatus::Placed)->and(Payment::count())->toBe(1);
});

test('the payment method and the cash received are required and checked; nothing is saved when refused', function () {
    $order = lanyardOrder($this->juan, 2);
    $this->actingAs($this->cashier);

    $this->post(route('cashier.orders.paid', $order), [])->assertSessionHasErrors(['method' => 'Select the payment method.']);
    $this->post(route('cashier.orders.paid', $order), ['method' => 'card'])->assertSessionHasErrors(['method' => 'Select Cash or GCash as the payment method.']);
    $this->post(route('cashier.orders.paid', $order), ['method' => 'cash'])->assertSessionHasErrors(['amount_received' => 'Enter the amount received.']);
    $this->post(route('cashier.orders.paid', $order), paidInCash('abc'))->assertSessionHasErrors(['amount_received' => 'Enter the amount received as a number, e.g. 500 or 500.50.']);
    // One reason at a time: letters are not also told about decimal places.
    $this->postJson(route('api.v1.cashier.orders.paid', $order), paidInCash('abc'))
        ->assertJsonPath('errors.amount_received', ['Enter the amount received as a number, e.g. 500 or 500.50.']);
    $this->post(route('cashier.orders.paid', $order), paidInCash('160.555'))->assertSessionHasErrors(['amount_received' => 'Enter the amount received with up to 2 decimal places, e.g. 500.50.']);
    $this->post(route('cashier.orders.paid', $order), paidInCash('0'))->assertSessionHasErrors(['amount_received' => 'The amount received must be more than ₱0.00.']);
    $this->post(route('cashier.orders.paid', $order), paidInCash('100000.01'))->assertSessionHasErrors(['amount_received' => 'The amount received cannot be more than ₱100,000.00.']);
    $this->post(route('cashier.orders.paid', $order), paidInCash('159.99'))
        ->assertSessionHasErrors(['amount_received' => 'The amount received (₱159.99) is less than the amount due (₱160.00).']);

    expect($order->refresh()->status)->toBe(OrderStatus::Placed)
        ->and(Payment::count())->toBe(0)
        ->and($this->lanyard->refresh()->held_pieces)->toBe(0);

    // Exact cash, written with a peso sign and a comma: no change.
    $this->post(route('cashier.orders.paid', $order), paidInCash('₱160.00'))->assertSessionHasNoErrors();
    expect(Payment::sole()->change_centavos)->toBe(0);
});

test('when fewer are left than ordered, the cashier collects only for what is left', function () {
    $bea = User::factory()->student()->create(['name' => 'Bea Villareal']);
    $juansOrder = lanyardOrder($this->juan, 2);
    payAtCashier(lanyardOrder($bea, 2), $this->cashier);

    $this->actingAs($this->cashier)->get(route('cashier.record', ['code' => $juansOrder->number]))->assertInertia(fn (Assert $page) => $page
        ->where('result.to_collect_centavos', 8000)
        ->where('result.short', ['1 pc of STI Lanyard']));
    $this->post(route('cashier.orders.paid', $juansOrder), paidInCash('100'));

    expect(Payment::query()->where('order_id', $juansOrder->id)->sole())
        ->amount_centavos->toBe(8000)->change_centavos->toBe(2000)
        ->snapshot->lines->toBe([['quantity' => 1, 'item' => 'STI Lanyard', 'unit_price_centavos' => 8000, 'amount_centavos' => 8000]]);

    // The paid slip says what was not charged, as no pop-up does.
    $this->get(route('cashier.record', ['code' => $juansOrder->number]))->assertInertia(fn (Assert $page) => $page
        ->where('result.payment.amount_centavos', 8000)
        ->where('result.slip.items.0.quantity', 2)
        ->where('result.slip.items.0.short', 1));
});

test('a paid order can no longer be cancelled by the buyer, and the Specialist releases it without seeing the cashier record', function () {
    $order = lanyardOrder($this->juan, 2);
    payAtCashier($order, $this->cashier);

    $this->actingAs($this->juan)->post(route('my-orders.cancel', $order), ['reason' => 'ordered_by_mistake'])
        ->assertInertiaFlash('toast.message', "Order {$order->number} has already been paid, so it can no longer be cancelled. Claim your items at the PROWARE office.");

    // The OR# is shown to check before release, and finds the order; how it was paid stays the cashier's.
    $orNumber = Payment::sole()->or_number;
    $this->actingAs($this->specialist)->get(route('orders.index'))->assertInertia(fn (Assert $page) => $page
        ->where('filters.show', 'paid')
        ->where('orders.data.0.number', $order->number)
        ->where('orders.data.0.status_label', 'Paid · Ready for pickup')
        ->where('orders.data.0.or_number', $orNumber)
        ->missing('orders.data.0.paid_to')
        ->missing('orders.data.0.method'));
    $this->get(route('orders.index', ['show' => 'all', 'search' => $orNumber]))->assertInertia(fn (Assert $page) => $page
        ->where('orders.total', 1)
        ->where('orders.data.0.number', $order->number));
    $this->get(route('orders.slip', ['code' => $order->number]))->assertInertia(fn (Assert $page) => $page
        ->missing('result.order.paid_to')
        ->missing('result.receipt'));

    $this->post(route('orders.release', $order))->assertInertiaFlash('toast.type', 'success');
    expect($order->refresh()->status)->toBe(OrderStatus::PickedUp)
        ->and($this->lanyard->refresh())->stock_on_hand->toBe(1)->held_pieces->toBe(0);
});

test('a cancelled order or a made-up code cannot be paid', function () {
    $order = lanyardOrder($this->juan, 1);
    $this->actingAs($this->juan)->post(route('my-orders.cancel', $order), ['reason' => 'ordered_by_mistake']);

    $this->actingAs($this->cashier)->post(route('cashier.orders.paid', $order), paidInCash())
        ->assertInertiaFlash('toast.message', "Order {$order->number} has been cancelled, so the payment cannot be accepted.");
    $this->get(route('cashier.record', ['code' => 'NOT-A-SLIP']))->assertInertia(fn (Assert $page) => $page->where('result', null));
    $this->from(route('cashier.record'))->get(route('cashier.record', ['code' => str_repeat('X', 121)]))
        ->assertSessionHasErrors(['code' => 'The slip number is too long. Check the number or scan the QR code again.']);

    Sanctum::actingAs($this->cashier);
    $this->getJson(route('api.v1.cashier.slip', ['code' => 'NOT-A-SLIP']))->assertNotFound()
        ->assertJsonPath('message', 'No PROWARE slip matches this code. Check the number or scan the QR code again.');
    $this->getJson(route('api.v1.cashier.slip'))->assertUnprocessable()
        ->assertJsonValidationErrors(['code' => 'Scan the slip or enter its number.']);
    expect(Payment::count())->toBe(0);
});

test('the cashier pays on the phone too, with the OR#', function () {
    $order = lanyardOrder($this->juan, 1);
    Sanctum::actingAs($this->cashier);

    $this->postJson(route('api.v1.cashier.orders.paid', $order), ['method' => 'cash', 'or_number' => '0012345'])->assertUnprocessable()
        ->assertJsonValidationErrors(['amount_received' => 'Enter the amount received.']);
    $this->postJson(route('api.v1.cashier.orders.paid', $order), ['method' => 'cash', 'amount_received' => '50', 'or_number' => '0012345'])->assertUnprocessable()
        ->assertJsonValidationErrors(['amount_received' => 'The amount received (₱50.00) is less than the amount due (₱80.00).']);
    $this->postJson(route('api.v1.cashier.orders.paid', $order), ['method' => 'cash', 'amount_received' => '100', 'or_number' => '0012345'])->assertOk()
        ->assertJsonPath('message', "Order {$order->number}: payment of ₱80.00 from Juan Dela Cruz has been recorded. The items are reserved for pickup at the PROWARE office. OR# 0012345.")
        ->assertJsonMissingPath('receipt')
        ->assertJsonPath('result.can_mark_paid', false)
        ->assertJsonPath('result.receipt.or_number', '0012345');
    $this->postJson(route('api.v1.cashier.orders.paid', $order), paidInCash())->assertUnprocessable()
        ->assertJsonValidationErrors(['order' => "Order {$order->number} has already been paid."]);
    $this->getJson(route('api.v1.cashier.paid-today'))->assertOk()->assertJsonPath('total_centavos', 8000)->assertJsonPath('rows.0.or_number', '0012345');
    $this->getJson(route('api.v1.cashier.dashboard'))->assertOk()->assertJsonPath('today.cash_centavos', 8000);
    $this->getJson('/api/v1/cashier/receipts/'.Payment::sole()->id)->assertNotFound();

    // The buyer reads their receipt on the phone; another buyer cannot.
    Sanctum::actingAs($this->juan);
    $this->getJson(route('api.v1.orders.show', $order))->assertJsonPath('receipt.receipt_number', Payment::sole()->receipt_number);
    $this->getJson(route('api.v1.my-receipts.show', Payment::sole()))->assertOk()->assertJsonPath('row.buyer_name', 'Juan Dela Cruz');
    Sanctum::actingAs(User::factory()->student()->create());
    $this->getJson(route('api.v1.my-receipts.show', Payment::sole()))->assertNotFound();
});

test('the dashboard lists the 4 orders and preorder slips waiting the longest, together, and the last payment; the phone keeps the latest payments', function () {
    $this->travelTo(CarbonImmutable::parse('2026-11-18 09:00', 'Asia/Manila'));
    $hoodie = Product::factory()->create(['name' => 'STI Varsity Hoodie', 'status' => ProductStatus::Preorder, 'price_centavos' => 65000]);
    $preorder = Preorder::factory()->forVariant(ProductVariant::factory()->for($hoodie)->create())
        ->for($this->juan, 'student')->create(['quantity' => 1, 'status' => PreorderStatus::Active, 'price_centavos' => 65000]);
    $slip = PreorderSlip::forBatch($preorder);
    $this->travelTo(CarbonImmutable::parse('2026-11-19 09:00', 'Asia/Manila'));
    $oldest = lanyardOrder($this->juan, 1);
    $this->travelTo(CarbonImmutable::parse('2026-11-20 10:00', 'Asia/Manila'));
    lanyardOrder(User::factory()->student()->create(), 1);
    payAtCashier(lanyardOrder(User::factory()->student()->create(), 1), $this->cashier);

    $this->actingAs($this->cashier)->get(route('cashier.index'))->assertInertia(fn (Assert $page) => $page
        ->where('awaiting.orders', 2)
        ->where('awaiting.slips', 1)
        ->has('waiting', 3)
        ->where('waiting.0.number', $slip->number)
        ->where('waiting.0.for', 'STI Varsity Hoodie')
        ->where('waiting.0.amount_centavos', 65000)
        ->where('waiting.1.number', $oldest->number)
        ->where('lastPayment.number', Payment::sole()->order->number)
        ->missing('latest')
        ->missing('oldest_awaiting'));

    // Only the 4 waiting the longest, whatever page number is in the address.
    foreach (range(1, 2) as $ignored) {
        lanyardOrder(User::factory()->student()->create(), 1);
    }
    $this->actingAs($this->cashier)->get(route('cashier.index', ['page' => 2]))->assertInertia(fn (Assert $page) => $page
        ->where('awaiting.orders', 4)
        ->has('waiting', 4)
        ->where('waiting.0.number', $slip->number));

    Sanctum::actingAs($this->cashier);
    $this->getJson(route('api.v1.cashier.dashboard'))->assertOk()
        ->assertJsonPath('today.count', 1)
        ->assertJsonCount(1, 'latest')
        ->assertJsonPath('oldest_awaiting.0.number', $oldest->number);
});

test('the Collections graph has every day of the period with what was collected; void payments are not counted', function () {
    $this->travelTo(CarbonImmutable::parse('2026-10-31 15:00', 'Asia/Manila'));
    payAtCashier(lanyardOrder($this->juan, 1), $this->cashier);
    $this->travelTo(CarbonImmutable::parse('2026-11-18 23:30', 'Asia/Manila'));
    payAtCashier(lanyardOrder($this->juan, 1), $this->cashier);
    $voided = lanyardOrder(User::factory()->student()->create(), 1);
    payAtCashier($voided, $this->cashier);
    $this->actingAs($this->cashier)->post(route('cashier.orders.undo-payment', $voided), ['reason' => 'Recorded by mistake.']);
    $this->travelTo(CarbonImmutable::parse('2026-11-20 10:00', 'Asia/Manila'));

    // This Month by default: the 1st up to today.
    $this->get(route('cashier.index'))->assertInertia(fn (Assert $page) => $page
        ->where('collectionsGraph.period', 'this_month')
        ->has('collectionsGraph.days', 20)
        ->where('collectionsGraph.days.0', ['date' => '2026-11-01', 'label' => 'Nov 1', 'count' => 0, 'total_centavos' => 0])
        ->where('collectionsGraph.days.17', ['date' => '2026-11-18', 'label' => 'Nov 18', 'count' => 1, 'total_centavos' => 8000])
        ->where('collectionsGraph.days.19.date', '2026-11-20')
        ->where('collectionsGraph.totals.count', 1)
        ->where('collectionsGraph.totals.cash_centavos', 8000)
        ->where('collectionsGraph.totals.gcash_centavos', 0)
        // The void payment, recorded later, is not the last payment.
        ->where('lastPayment.void', false)
        ->where('lastPayment.buyer_name', 'Juan Dela Cruz'));
    $this->get(route('cashier.index', ['collections' => 'last_7_days']))->assertInertia(fn (Assert $page) => $page
        ->has('collectionsGraph.days', 7)
        ->where('collectionsGraph.days.0.date', '2026-11-14')
        ->where('collectionsGraph.totals.count', 1));
    $this->get(route('cashier.index', ['collections' => 'last_30_days']))->assertInertia(fn (Assert $page) => $page
        ->has('collectionsGraph.days', 30)
        ->where('collectionsGraph.days.0.date', '2026-10-22')
        ->where('collectionsGraph.totals.count', 2));
});

test('a wrong Collections period in the address opens the Dashboard on This Month and says why', function () {
    $this->actingAs($this->cashier)->get(route('cashier.index', ['collections' => 'last_year']))
        ->assertRedirect(route('cashier.index'))
        ->assertInertiaFlash('toast.message', 'Invalid collections period. Showing This Month.');
});

test('an order of an older held preorder, paid at the cashier, is in today\'s payments', function () {
    $order = lanyardOrder($this->juan, 1);
    // Before 14 Nov an arrived preorder was held 24 hours and then ordered like any order.
    Preorder::factory()->forVariant($this->lanyard)->create([
        'user_id' => $this->juan->id, 'status' => PreorderStatus::Ordered, 'order_id' => $order->id, 'held_until' => now()->subDays(7),
    ]);
    payAtCashier($order, $this->cashier);

    $this->actingAs($this->cashier)->get(route('cashier.payments.index'))->assertInertia(fn (Assert $page) => $page
        ->where('cards.total_centavos', 8000)
        ->where('payments.data.0.number', $order->number));
});

test('the cashier undoes a payment recorded by mistake: the receipt becomes VOID and the order waits for payment again', function () {
    Notification::fake();
    $bea = User::factory()->student()->create(['name' => 'Bea Villareal']);
    $order = lanyardOrder($this->juan, 2);
    // Bea paid first for 2 of the 3, so Juan was charged for the 1 left.
    payAtCashier(lanyardOrder($bea, 2), $this->cashier);
    $this->actingAs($this->cashier)->post(route('cashier.orders.paid', $order), paidInCash('80'));
    $payment = Payment::query()->where('order_id', $order->id)->sole();
    expect($this->lanyard->refresh()->held_pieces)->toBe(3);

    $this->get(route('cashier.record', ['code' => $order->number]))->assertInertia(fn (Assert $page) => $page->where('result.can_undo', true));
    $this->post(route('cashier.orders.undo-payment', $order), ['reason' => 'Scanned the wrong slip'])
        ->assertInertiaFlash('toast.message', "The payment for order {$order->number} (₱80.00 from Juan Dela Cruz) has been undone. OR# {$payment->or_number} has been voided, and the order is waiting for payment again.");

    expect($order->refresh())->status->toBe(OrderStatus::Placed)->total_centavos->toBe(16000)->paid_at->toBeNull()->paid_to->toBeNull()
        ->and($order->items->sole())->quantity_short->toBe(0)->line_total_centavos->toBe(16000)
        ->and($this->lanyard->refresh())->held_pieces->toBe(2)
        ->and($payment->refresh())->isVoid()->toBeTrue()->voided_by->toBe($this->cashier->id)->void_reason->toBe('Scanned the wrong slip.')
        // The receipt keeps what was paid for.
        ->and($payment->snapshot['lines'][0]['quantity'])->toBe(1);

    Notification::assertSentTo($this->juan, PaymentUndone::class, fn (PaymentUndone $notice): bool => $notice->toPush($this->juan)['body']
        === "The cashier undid your ₱80.00 payment (OR# {$payment->or_number} is void): Scanned the wrong slip. Pay at the cashier again to claim your items.");
    Notification::assertSentTo($this->specialist, PaymentUndoneForStaff::class, function (PaymentUndoneForStaff $notice) use ($order): bool {
        expect($notice->toPush($this->specialist))->title->toBe("Pending payment again: {$order->number} · Juan Dela Cruz")
            ->body->toBe('Its payment was undone at the cashier. Release it only once it is paid.')
            ->and($notice->toArray($this->specialist))->not->toHaveKeys(['reason', 'undone_by', 'receipt_number']);

        return true;
    });

    // Today's list keeps it as VOID, out of the total; the Specialist can no longer release it.
    $this->get(route('cashier.payments.index'))->assertInertia(fn (Assert $page) => $page
        ->where('cards.total_centavos', 16000)
        ->where('payments.data', fn ($rows): bool => collect($rows)->where('void', true)->pluck('number')->all() === [$order->number]));
    $this->actingAs($this->specialist)->post(route('orders.release', $order))
        ->assertInertiaFlash('toast.message', "Order {$order->number} has not been paid. The buyer must pay at the cashier before the items can be released.");

    // Paid again later: a new receipt, and the old one stays VOID.
    $this->actingAs($this->cashier)->post(route('cashier.orders.paid', $order->refresh()), paidInCash('80'));
    expect(Payment::query()->where('order_id', $order->id)->count())->toBe(2)
        ->and(Payment::query()->where('order_id', $order->id)->valid()->sole()->id)->not->toBe($payment->id);
});

test('a payment can be undone only by the cashier, with a reason, on the same day and before release', function () {
    $order = lanyardOrder($this->juan, 1);
    payAtCashier($order, $this->cashier);

    $this->actingAs($this->cashier)->post(route('cashier.orders.undo-payment', $order), ['reason' => ''])
        ->assertSessionHasErrors(['reason' => 'Enter the reason for undoing the payment.']);
    $this->post(route('cashier.orders.undo-payment', $order), ['reason' => 'no'])
        ->assertSessionHasErrors(['reason' => 'The reason must be at least 5 characters.']);

    $this->actingAs($this->specialist)->post(route('cashier.orders.undo-payment', $order), ['reason' => 'Wrong slip.'])->assertForbidden();
    $this->actingAs($this->juan)->post(route('cashier.orders.undo-payment', $order), ['reason' => 'Wrong slip.'])->assertForbidden();

    $this->travel(1)->days();
    $this->actingAs($this->cashier)->get(route('cashier.record', ['code' => $order->number]))->assertInertia(fn (Assert $page) => $page->where('result.can_undo', false));
    $this->post(route('cashier.orders.undo-payment', $order), ['reason' => 'Wrong slip.'])
        ->assertInertiaFlash('toast.message', "The payment for order {$order->number} was recorded on Nov 20, 2026. A payment can only be undone on the day it was recorded.");

    $this->travel(-1)->days();
    $this->actingAs($this->specialist)->post(route('orders.release', $order));
    $this->actingAs($this->cashier)->post(route('cashier.orders.undo-payment', $order), ['reason' => 'Wrong slip.'])
        ->assertInertiaFlash('toast.message', "Order {$order->number} has already been released, so its payment can no longer be undone.");

    $unpaid = lanyardOrder($this->juan, 1);
    $this->actingAs($this->cashier)->post(route('cashier.orders.undo-payment', $unpaid), ['reason' => 'Wrong slip.'])
        ->assertInertiaFlash('toast.message', "Order {$unpaid->number} has no recorded payment to undo.");

    expect(Payment::query()->whereNotNull('voided_at')->count())->toBe(0);
});

test('Pending Payment lists who still has to pay, the oldest first, and finds them by number, name or ID', function () {
    $first = lanyardOrder($this->juan, 1);
    $this->travel(5)->minutes();
    lanyardOrder(User::factory()->student()->create(['name' => 'Bea Villareal', 'student_id' => '02000999888']), 1);
    payAtCashier(lanyardOrder(User::factory()->student()->create(), 1), $this->cashier);

    $this->actingAs($this->cashier)->get(route('cashier.awaiting.index'))->assertInertia(fn (Assert $page) => $page
        ->component('cashier/awaiting')
        ->where('show', 'all')
        ->where('pending.total', 2)
        ->where('pending.data.0.number', $first->number)
        ->where('pending.data.0.amount_centavos', 8000)
        ->where('summary.orders', 2)
        ->where('summary.orders_centavos', 16000));
    $this->get(route('cashier.awaiting.index', ['search' => 'bea']))->assertInertia(fn (Assert $page) => $page->where('pending.total', 1)->where('pending.data.0.buyer_name', 'Bea Villareal'));
    $this->get(route('cashier.awaiting.index', ['search' => '999888']))->assertInertia(fn (Assert $page) => $page->where('pending.total', 1));
    $this->get(route('cashier.awaiting.index', ['search' => strtolower((string) $first->number)]))->assertInertia(fn (Assert $page) => $page->where('pending.data.0.number', $first->number));
    $this->get(route('cashier.awaiting.index', ['search' => str_repeat('x', 101)]))->assertInertiaFlash('toast.message', 'The search may not be longer than 100 characters. The list is shown without its filters.');
    $this->get(route('cashier.awaiting.index', ['show' => 'paid']))->assertInertiaFlash('toast.message', 'Choose All, Orders or Preorder Slips. The list is shown without its filters.');
});

test('Pending Payment lists orders and preorder slips together, the longest waiting first; the cards show only orders or only preorder slips, with how much to collect', function () {
    $hoodie = Product::factory()->create(['name' => 'STI Hoodie', 'status' => ProductStatus::Preorder, 'price_centavos' => 65000]);
    $preorder = Preorder::factory()->forVariant(ProductVariant::factory()->for($hoodie)->create())
        ->create(['user_id' => $this->juan->id, 'status' => PreorderStatus::Active, 'price_centavos' => 65000]);
    $slip = PreorderSlip::forBatch($preorder);
    $this->travel(10)->minutes();
    $order = lanyardOrder(User::factory()->student()->create(), 1);

    $this->actingAs($this->cashier)->get(route('cashier.awaiting.index'))->assertInertia(fn (Assert $page) => $page
        ->where('pending.total', 2)
        ->where('pending.data', fn ($rows): bool => collect($rows)->map(fn (array $row): string => "{$row['kind']} {$row['number']}")->all() === ["preorder {$slip->number}", "order {$order->number}"])
        ->where('summary.slips', 1)
        ->where('summary.slips_centavos', $slip->amountDue())
        ->where('summary.orders_centavos', 8000)
        ->where('summary.total_centavos', $slip->amountDue() + 8000)
        ->where('longest.number', $slip->number));
    // The longest waiting of all, whatever list is shown.
    $this->get(route('cashier.awaiting.index', ['show' => 'orders']))->assertInertia(fn (Assert $page) => $page
        ->where('longest.number', $slip->number)
        ->where('show', 'orders')->where('pending.total', 1)->where('pending.data.0.number', $order->number));
    $this->get(route('cashier.awaiting.index', ['show' => 'slips']))->assertInertia(fn (Assert $page) => $page
        ->where('show', 'slips')->where('pending.total', 1)->where('pending.data.0.number', $slip->number));
});

test('Record Payment is not in the menu: opened without a slip it goes to the Dashboard', function () {
    $this->actingAs($this->cashier)->get(route('cashier.record'))->assertRedirect(route('cashier.index'));
});

test('Payment History filters by period, card (method, Paid or Void), Order or Preorder and a search; the cards and the chips keep their own counts', function () {
    $cash = lanyardOrder($this->juan, 1);
    $gcash = lanyardOrder(User::factory()->student()->create(['name' => 'Bea Villareal']), 1);
    $this->actingAs($this->cashier)->post(route('cashier.orders.paid', $cash), [...paidInCash('100'), 'or_number' => 'A-0055501']);
    $this->post(route('cashier.orders.paid', $gcash), ['method' => 'gcash', 'gcash_reference' => '9876543210123', 'or_number' => nextOrNumber()]);
    $this->travelTo(CarbonImmutable::parse('2026-11-21 09:00', 'Asia/Manila'));
    $voided = lanyardOrder($this->juan, 1);
    $this->actingAs($this->cashier)->post(route('cashier.orders.paid', $voided), paidInCash('80'));
    $this->post(route('cashier.orders.undo-payment', $voided), ['reason' => 'Recorded by mistake.']);

    // All Time by default: every payment, the void one apart.
    $this->get(route('cashier.payments.index'))->assertInertia(fn (Assert $page) => $page
        ->component('cashier/payments')
        ->where('filters.period', 'all')
        ->where('payments.total', 3)
        ->where('cards.count', 2));
    // Today: the void one only, not counted.
    $this->get(route('cashier.payments.index', ['period' => 'today']))->assertInertia(fn (Assert $page) => $page
        ->where('filters.period', 'today')
        ->where('payments.total', 1)
        ->where('payments.data.0.void', true)
        ->where('cards.count', 0)
        ->where('cards.void_count', 1)
        ->where('readOnly', false));

    $week = ['period' => 'custom', 'date_from' => '2026-11-20', 'date_to' => '2026-11-21'];
    $this->get(route('cashier.payments.index', $week))->assertInertia(fn (Assert $page) => $page
        ->where('payments.total', 3)
        ->where('cards.total_centavos', 16000)
        ->where('cards.count', 2)
        ->where('cards.cash_count', 1)
        ->where('cards.cash_centavos', 8000)
        ->where('cards.gcash_count', 1)
        ->where('cards.gcash_centavos', 8000)
        ->where('types', ['all' => 3, 'order' => 3, 'preorder' => 0]));
    // The GCash card lists only GCash payments; the cards keep the period's amounts, the chips count what the card shows.
    $this->get(route('cashier.payments.index', [...$week, 'method' => 'gcash', 'status' => 'paid']))->assertInertia(fn (Assert $page) => $page
        ->where('payments.total', 1)
        ->where('payments.data.0.gcash_reference', '9876543210123')
        ->where('cards.cash_centavos', 8000)
        ->where('cards.void_count', 1)
        ->where('types', ['all' => 1, 'order' => 1, 'preorder' => 0]));
    $this->get(route('cashier.payments.index', [...$week, 'status' => 'void']))->assertInertia(fn (Assert $page) => $page->where('payments.total', 1));
    $this->get(route('cashier.payments.index', [...$week, 'status' => 'paid', 'search' => 'bea']))->assertInertia(fn (Assert $page) => $page->where('payments.total', 1)->where('payments.data.0.buyer_name', 'Bea Villareal'));
    $this->get(route('cashier.payments.index', [...$week, 'search' => '6543210']))->assertInertia(fn (Assert $page) => $page->where('payments.total', 1));
    $this->get(route('cashier.payments.index', [...$week, 'search' => strtolower((string) $cash->number)]))->assertInertia(fn (Assert $page) => $page->where('payments.total', 1));
    $this->get(route('cashier.payments.index', [...$week, 'search' => 'a-00555']))->assertInertia(fn (Assert $page) => $page
        ->where('payments.total', 1)
        ->where('payments.data.0.or_number', 'A-0055501'));
    $this->get(route('cashier.payments.index', [...$week, 'type' => 'preorder']))->assertInertia(fn (Assert $page) => $page
        ->where('payments.total', 0)
        ->where('cards.count', 0)
        ->where('types', ['all' => 3, 'order' => 3, 'preorder' => 0]));

    // Wrong filters are refused with a reason, never dropped quietly.
    $this->get(route('cashier.payments.index', ['period' => 'custom', 'date_from' => '2026-11-21', 'date_to' => '2026-11-20']))
        ->assertInertiaFlash('toast.message', 'The "To" date cannot be before the "From" date. The list is shown without its filters.');
    $this->get(route('cashier.payments.index', ['period' => 'custom', 'date_from' => '2026-11-22', 'date_to' => '2026-11-22']))
        ->assertInertiaFlash('toast.message', 'The "From" date cannot be after today. The list is shown without its filters.');
    $this->get(route('cashier.payments.index', ['period' => 'custom', 'date_from' => '2025-01-01', 'date_to' => '2026-11-21']))
        ->assertInertiaFlash('toast.message', 'Choose a period of at most one year. The list is shown without its filters.');
    $this->get(route('cashier.payments.index', ['method' => 'card']))
        ->assertInertiaFlash('toast.message', 'Choose Cash or GCash as the payment method. The list is shown without its filters.');
    $this->get(route('cashier.payments.index', ['period' => 'custom']))
        ->assertInertiaFlash('toast.message', 'Choose the "From" date. The list is shown without its filters.');
    // A day that does not exist is not also reported as "To before From".
    $this->getJson(route('api.v1.cashier.payments', ['period' => 'custom', 'date_from' => '2026-02-30', 'date_to' => '2026-03-01']))
        ->assertUnprocessable()
        ->assertJsonPath('errors', ['date_from' => ['Choose a valid "From" date.']]);
});

test('All Time on Payment History shows every payment since the first one, even older than a year; the From / To days stay at most a year', function () {
    $this->travelTo(CarbonImmutable::parse('2025-06-02 10:00', 'Asia/Manila'));
    $old = lanyardOrder($this->juan, 1);
    payAtCashier($old, $this->cashier);
    $this->travelTo(CarbonImmutable::parse('2026-11-20 10:00', 'Asia/Manila'));
    payAtCashier(lanyardOrder(User::factory()->student()->create(), 1), $this->cashier);

    $this->actingAs($this->cashier)->get(route('cashier.payments.index', ['period' => 'all']))->assertInertia(fn (Assert $page) => $page
        ->where('filters.period', 'all')
        ->where('filters.date_from', '2025-06-02')
        ->where('filters.date_to', '2026-11-20')
        ->where('payments.total', 2)
        ->where('payments.data.1.number', $old->number)
        ->where('cards.total_centavos', 16000));
    $this->get(route('cashier.payments.index', ['period' => 'custom', 'date_from' => '2025-06-02', 'date_to' => '2026-11-20']))
        ->assertInertiaFlash('toast.message', 'Choose a period of at most one year. The list is shown without its filters.');
    $this->get(route('cashier.payments.index', ['period' => 'year']))
        ->assertInertiaFlash('toast.message', 'Choose Today, This Week, This Month, All Time or a custom period. The list is shown without its filters.');
});

test('a summary card pop-up loads the receipts behind the card, and the slips pending payment; only the cashier (and the School Admin for receipts)', function () {
    $cash = lanyardOrder($this->juan, 1);
    $gcash = lanyardOrder(User::factory()->student()->create(['name' => 'Bea Villareal']), 1);
    $waiting = lanyardOrder($this->juan, 1);
    $this->actingAs($this->cashier)->post(route('cashier.orders.paid', $cash), paidInCash('100'));
    $this->post(route('cashier.orders.paid', $gcash), ['method' => 'gcash', 'gcash_reference' => '9876543210123', 'or_number' => nextOrNumber()]);

    // The Cash Payments card: today's cash receipts only, with their total.
    $this->getJson(route('cashier.payments.preview', ['method' => 'cash', 'status' => 'paid']))->assertOk()
        ->assertJsonPath('payments.total', 1)
        ->assertJsonPath('payments.data.0.number', $cash->number)
        ->assertJsonPath('payments.data.0.change_centavos', 2000)
        ->assertJsonPath('totals.total_centavos', 8000)
        ->assertJsonPath('filters.period', 'today');
    $this->getJson(route('cashier.payments.preview', ['method' => 'gcash', 'status' => 'paid']))
        ->assertJsonPath('payments.data.0.gcash_reference', '9876543210123');

    // The Pending Payment card: what is still to pay, the oldest first.
    $this->getJson(route('cashier.awaiting.preview'))->assertOk()
        ->assertJsonPath('orders.total', 1)
        ->assertJsonPath('orders.data.0.number', $waiting->number)
        ->assertJsonPath('slips.total', 0);

    // A wrong filter is refused with the reason the pop-up shows.
    $this->getJson(route('cashier.payments.preview', ['period' => 'custom', 'date_from' => '2026-11-20', 'date_to' => '2026-12-01']))
        ->assertUnprocessable()
        ->assertJsonPath('errors.date_to.0', 'The "To" date cannot be after today.');

    // The School Admin views the receipts (not the awaiting list); the Specialist and buyers neither.
    $this->actingAs($this->schoolAdmin)->getJson(route('cashier.payments.preview'))->assertOk()->assertJsonPath('totals.count', 2);
    $this->getJson(route('cashier.awaiting.preview'))->assertForbidden();

    foreach ([$this->specialist, $this->juan] as $other) {
        $this->actingAs($other)->getJson(route('cashier.payments.preview'))->assertForbidden();
        $this->getJson(route('cashier.awaiting.preview'))->assertForbidden();
    }
});

test('the Collection Report adds up the money by day or by month (void payments apart), All Time by default, and both lists download for Excel', function () {
    $this->travelTo(CarbonImmutable::parse('2026-10-15 10:00', 'Asia/Manila'));
    payAtCashier(lanyardOrder($this->juan, 1), $this->cashier);
    $this->travelTo(CarbonImmutable::parse('2026-11-20 10:00', 'Asia/Manila'));
    $november = lanyardOrder($this->juan, 1);
    $this->actingAs($this->cashier)->post(route('cashier.orders.paid', $november), ['method' => 'gcash', 'gcash_reference' => '1111222233334', 'or_number' => '0012399'])->assertSessionHasNoErrors();

    $range = ['period' => 'custom', 'date_from' => '2026-10-01', 'date_to' => '2026-11-30'];
    $this->travelTo(CarbonImmutable::parse('2026-11-30 18:00', 'Asia/Manila'));
    $this->actingAs($this->cashier)->get(route('cashier.collections.index', [...$range, 'group' => 'month']))->assertInertia(fn (Assert $page) => $page
        ->component('cashier/collections')
        ->where('rows.0.label', 'November 2026')
        ->where('rows.0.gcash_centavos', 8000)
        ->where('rows.1.label', 'October 2026')
        ->where('rows.1.cash_centavos', 8000)
        ->where('totals.total_centavos', 16000));
    $this->get(route('cashier.collections.index', $range))->assertInertia(fn (Assert $page) => $page->where('filters.group', 'day')->where('rows.0.label', 'Fri, Nov 20, 2026'));
    // All Time by default, like Payment History; This Month still works.
    $this->get(route('cashier.collections.index'))->assertInertia(fn (Assert $page) => $page->where('filters.period', 'all')->where('filters.date_from', '2026-10-15')->where('totals.count', 2)->has('rows', 2));
    $this->get(route('cashier.collections.index', ['period' => 'month']))->assertInertia(fn (Assert $page) => $page->where('totals.count', 1));
    // A card keeps only its payments in the table, on the same page; the cards keep the whole period.
    $this->get(route('cashier.collections.index', ['method' => 'gcash', 'status' => 'paid']))->assertOk()->assertInertia(fn (Assert $page) => $page
        ->component('cashier/collections')
        ->has('rows', 1)
        ->where('rows.0.label', 'Fri, Nov 20, 2026')
        ->where('totals.gcash_count', 1)
        ->where('totals.cash_count', 0)
        ->where('cards.count', 2)
        ->where('cards.cash_centavos', 8000));
    $this->get(route('cashier.collections.index', ['status' => 'void']))->assertInertia(fn (Assert $page) => $page
        ->has('rows', 0)
        ->where('totals.void_count', 0)
        ->where('cards.total_centavos', 16000));

    $csv = $this->get(route('cashier.payments.export', $range))->assertOk()->assertHeader('content-type', 'text/csv; charset=UTF-8')->streamedContent();
    expect($csv)->toStartWith("\xEF\xBB\xBF".'OR#,"Date and time",For,"Slip No.",Buyer,ID,Method,Amount')
        ->toContain("\n0012399,")
        ->toContain('GCash,80.00,,,"=""1111222233334"""')
        ->toContain('"Cashier 1",Paid');
    $csv = $this->get(route('cashier.collections.export', [...$range, 'group' => 'month']))->assertOk()->assertDownload('collection-report-2026-10-01-to-2026-11-30.csv')->streamedContent();
    expect($csv)->toContain('"Total collected","Voided payments"')
        ->toContain('"October 2026",1,80.00,0.00,80.00,0')->toContain('Total,2,80.00,80.00,160.00,0');
});

test('the daily collection report lists the day\'s receipts and totals by method, the void ones apart, for paper', function () {
    payAtCashier(lanyardOrder($this->juan, 1), $this->cashier);
    $voided = lanyardOrder($this->juan, 1);
    $this->actingAs($this->cashier)->post(route('cashier.orders.paid', $voided), paidInCash('80'));
    $this->post(route('cashier.orders.undo-payment', $voided), ['reason' => 'Recorded by mistake.']);

    $this->get(route('cashier.collections.daily', ['date' => '2026-11-20']))->assertInertia(fn (Assert $page) => $page
        ->component('print/daily-collection-report')
        ->where('date', '2026-11-20')
        ->where('totals.cash_centavos', 8000)
        ->where('totals.void_count', 1)
        ->has('receipts', 1)
        ->has('voided', 1)
        ->where('preparedBy', 'Cashier 1'));
    $this->get(route('cashier.collections.daily', ['date' => '2026-11-21']))->assertSessionHasErrors(['date' => 'The date cannot be after today.']);
    $this->get(route('cashier.collections.daily', ['date' => 'hello']))->assertSessionHasErrors(['date' => 'Choose a valid date.']);
    expect(session('errors')->get('date'))->toBe(['Choose a valid date.']);
});

test('the School Admin views Payment History and the Collection Report read-only, with the OR#s; recording and downloads are the cashier\'s', function () {
    $order = lanyardOrder($this->juan, 1);
    payAtCashier($order, $this->cashier);
    $payment = Payment::sole();

    $this->actingAs($this->schoolAdmin)->get(route('cashier.payments.index'))->assertInertia(fn (Assert $page) => $page
        ->where('readOnly', true)
        ->where('payments.total', 1)
        ->where('payments.data.0.or_number', $payment->or_number));
    $this->get(route('cashier.collections.index'))->assertInertia(fn (Assert $page) => $page->where('readOnly', true));

    $this->get(route('cashier.index'))->assertForbidden();
    $this->get(route('cashier.payments.export'))->assertForbidden();
    $this->get(route('cashier.collections.daily'))->assertForbidden();
    $this->post(route('cashier.orders.undo-payment', $order), ['reason' => 'Recorded by mistake.'])->assertForbidden();
    expect($payment->refresh()->isVoid())->toBeFalse();
});
