<?php

namespace App\Http\Controllers;

use App\Actions\Orders\MarkOrderPaid;
use App\Actions\Orders\UndoOrderPayment;
use App\Actions\Preorders\UndoPreorderPayment;
use App\Http\Requests\RecordPaymentRequest;
use App\Http\Requests\UndoPaymentRequest;
use App\Models\Order;
use App\Models\Payment;
use App\Models\PreorderSlip;
use App\Services\Preorders\PreorderPayment;
use App\Services\Shop\CashierDesk;
use App\Services\Shop\CashierRecords;
use Closure;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

/**
 * The cashier's work (panel revision, 20 Nov 2026): the Dashboard on
 * opening the account; Record Payment, where a buyer's issuance slip or
 * preorder slip is scanned or its number typed, the amount due is
 * collected by cash or GCash, and the OR# of the official receipt written
 * is typed before Mark as paid (25 Nov 2026: no system receipt for the
 * cashier any more); and undoing a payment recorded by mistake. The
 * Specialist then releases the items. The phone app has the same
 * (Api\V1\CashierController).
 */
class CashierController extends Controller
{
    /**
     * What the cashier sees on opening the account (11 Dec 2026): today's
     * collections and void payments, what is pending payment, the
     * Collections graph, the slips waiting the longest and the last payment
     * recorded. The phone app keeps CashierRecords::dashboard() (with the
     * latest payments).
     */
    public function index(Request $request): Response
    {
        $period = $request->validate(
            ['collections' => ['nullable', 'string', Rule::in(CashierRecords::GRAPH_PERIODS)]],
            ['collections.*' => 'Invalid collections period. Showing This Month.'],
        )['collections'] ?? CashierRecords::DEFAULT_GRAPH_PERIOD;

        return Inertia::render('cashier/dashboard', [
            'today' => CashierRecords::today(),
            'awaiting' => CashierRecords::awaitingSummary(),
            'waiting' => CashierRecords::waiting(),
            'lastPayment' => CashierRecords::lastPayment(),
            'collectionsGraph' => CashierRecords::collectionsGraph($period),
        ]);
    }

    /**
     * Record Payment: the slip scanned or typed, what to collect, and Mark as
     * Paid. It is opened by a scan or a Record Payment button, not from the
     * menu (6 Dec 2026), so without a slip it goes to the Dashboard, where
     * the scanner is.
     */
    public function record(Request $request): Response|RedirectResponse
    {
        $code = trim((string) ($request->validate(
            ['code' => ['nullable', 'string', 'max:120']],
            ['code.max' => 'The slip number is too long. Check the number or scan the QR code again.'],
        )['code'] ?? ''));

        if ($code === '') {
            return to_route('cashier.index');
        }

        return Inertia::render('cashier/record', [
            'code' => $code,
            'result' => CashierDesk::lookup($code),
        ]);
    }

    public function payOrder(RecordPaymentRequest $request, Order $order, MarkOrderPaid $markPaid): RedirectResponse
    {
        return $this->paid(function () use ($request, $order, $markPaid): array {
            $message = $markPaid->handle($order, $request->user(), $request->tender());

            return [$message, $markPaid->payment];
        });
    }

    public function payPreorderSlip(RecordPaymentRequest $request, PreorderSlip $preorderSlip): RedirectResponse
    {
        return $this->paid(function () use ($request, $preorderSlip): array {
            $payment = PreorderPayment::markPaid($preorderSlip, $request->user(), $request->tender());

            return [PreorderPayment::paidMessage($preorderSlip), $payment];
        });
    }

    /**
     * Undo an order's payment recorded by mistake (the same day, before release).
     */
    public function undoOrderPayment(UndoPaymentRequest $request, Order $order, UndoOrderPayment $undo): RedirectResponse
    {
        return $this->respond(fn (): string => $undo->handle($order, $request->user(), $request->reasonText()));
    }

    /**
     * Undo a preorder slip's payment recorded by mistake (the same day, before its items arrive).
     */
    public function undoPreorderPayment(UndoPaymentRequest $request, PreorderSlip $preorderSlip, UndoPreorderPayment $undo): RedirectResponse
    {
        return $this->respond(fn (): string => $undo->handle($preorderSlip, $request->user(), $request->reasonText()));
    }

    /**
     * Recorded: back on Record Payment with what was recorded (and its OR#).
     * A short amount or a used GCash reference goes back to the form under
     * its field; any other refusal is a toast.
     *
     * @param  Closure(): array{0: string, 1: Payment|null}  $step
     */
    private function paid(Closure $step): RedirectResponse
    {
        try {
            [$message, $payment] = $step();
        } catch (ValidationException $refused) {
            if (array_intersect(array_keys($refused->errors()), ['amount_received', 'gcash_reference']) !== []) {
                throw $refused;
            }

            Inertia::flash('toast', ['type' => 'error', 'message' => $refused->validator->errors()->first()]);

            return back();
        }

        Inertia::flash('toast', ['type' => 'success', 'message' => $payment?->or_number === null ? $message : "{$message} OR# {$payment->or_number}."]);

        return back();
    }

    /**
     * What happened, or why it was refused, as a toast.
     *
     * @param  Closure(): string  $step
     */
    private function respond(Closure $step): RedirectResponse
    {
        try {
            Inertia::flash('toast', ['type' => 'success', 'message' => $step()]);
        } catch (ValidationException $refused) {
            Inertia::flash('toast', ['type' => 'error', 'message' => $refused->validator->errors()->first()]);
        }

        return back();
    }
}
