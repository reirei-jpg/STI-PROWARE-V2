<?php

namespace App\Http\Controllers;

use App\Actions\Orders\HandleOrderBySpecialist;
use App\Http\Requests\FilterOrdersRequest;
use App\Http\Requests\ReleaseOrderRequest;
use App\Models\Order;
use App\Services\Preorders\PreorderPayment;
use App\Services\Shop\IssuanceSlip;
use App\Services\Shop\OrNumberLookup;
use App\Services\Shop\SpecialistOrders;
use Closure;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

/**
 * The Specialist's Orders page: buyers' orders waiting for payment, paid,
 * released or cancelled. A buyer pays at the cashier, who records it; the
 * Specialist scans (or types) the issuance slip's code and releases a paid
 * order (HandleOrderBySpecialist, shared with the phone app). Only the
 * buyer can cancel an order, and only before paying.
 */
class OrderController extends Controller
{
    /**
     * Orders by card (Ready to Release by default; 6 Dec 2026), Released and
     * Cancelled of the period, with a search by order number, OR# or buyer
     * name. The open order's popup asks for it again after each step, so it
     * stays open when the order moves to another card.
     *
     * One search box (6 Dec 2026): typing searches the list; Enter, Search
     * or the camera (find) opens the slip of an exact order number, preorder
     * slip number, slip QR or OR#, and searches the list for anything else.
     */
    public function index(FilterOrdersRequest $request): Response|RedirectResponse
    {
        if ($request->boolean('find')) {
            $search = $request->search();

            return $search !== null && self::opensSlip($search)
                ? to_route('orders.slip', ['code' => $search])
                : to_route('orders.index', $request->except(['find', 'page', 'viewing']));
        }

        [$from, $to] = $request->range();
        $show = $request->show();
        $dates = $request->dates();

        return Inertia::render('orders/index', [
            'orders' => SpecialistOrders::page($show, $request->search(), in_array($show, FilterOrdersRequest::DATED, true) ? $dates : null),
            'filters' => [
                'show' => $show,
                'search' => $request->search(),
                'period' => $request->period(),
                'date_from' => $from->toDateString(),
                'date_to' => $to->toDateString(),
            ],
            'counts' => SpecialistOrders::counts($dates),
            'viewing' => Inertia::optional(fn (): ?array => SpecialistOrders::one($request->integer('viewing'))),
        ]);
    }

    /**
     * A scanned issuance slip (or a typed order number, preorder slip number
     * or OR#): the order, its slip and the student's other open orders, or
     * the preorder slip, or that it is not a PROWARE slip. Found by an OR#,
     * the page says so, and whether the cashier undid that payment.
     */
    public function slip(Request $request): Response
    {
        $code = trim((string) ($request->validate(
            ['code' => ['nullable', 'string', 'max:120']],
            ['code.max' => 'The slip number is too long. Check the number or scan the QR code again.'],
        )['code'] ?? ''));
        $result = $code === '' ? null : SpecialistOrders::bySlip($code);
        // A preorder slip (PR-0001), paid at the cashier.
        $preorderResult = $code === '' || $result !== null ? null : PreorderPayment::bySlip($code);
        $foundBy = null;

        if ($code !== '' && $result === null && $preorderResult === null) {
            $payment = OrNumberLookup::find($code);
            $result = $payment?->order?->number === null ? null : SpecialistOrders::bySlip($payment->order->number);
            $preorderResult = $result !== null || $payment?->preorderSlip?->number === null ? null : PreorderPayment::bySlip($payment->preorderSlip->number);

            if ($payment !== null && ($result !== null || $preorderResult !== null)) {
                $foundBy = [
                    'or_number' => $payment->or_number,
                    'undone_on' => $payment->voided_at?->format('M j, Y'),
                ];
            }
        }

        return Inertia::render('orders/slip', [
            'code' => $code,
            'result' => $result,
            'preorderResult' => $preorderResult,
            'foundBy' => $foundBy,
        ]);
    }

    /**
     * Whether the code opens an order, a preorder slip, or what an OR# paid
     * for, as the slip page finds them.
     */
    private static function opensSlip(string $code): bool
    {
        if (SpecialistOrders::findBySlip($code) !== null || PreorderPayment::bySlip($code) !== null) {
            return true;
        }

        $payment = OrNumberLookup::find($code);

        return $payment?->order !== null || $payment?->preorderSlip !== null;
    }

    /**
     * The issuance slip alone, to print for the signatures.
     */
    public function printSlip(Order $order): Response
    {
        return Inertia::render('print/issuance-slip', [
            'slip' => IssuanceSlip::of($order->load(['items', 'student', 'handler'])),
        ]);
    }

    public function release(ReleaseOrderRequest $request, Order $order, HandleOrderBySpecialist $handle): RedirectResponse
    {
        return $this->respond(fn (): string => $handle->release($order, $request->user()));
    }

    /**
     * Show what happened, or why it was refused, as a toast.
     *
     * @param  Closure(): string  $step
     */
    private function respond(Closure $step): RedirectResponse
    {
        try {
            Inertia::flash('toast', ['type' => 'success', 'message' => $step()]);
        } catch (ValidationException $refused) {
            Inertia::flash('toast', ['type' => 'error', 'message' => $refused->validator->errors()->first('order')]);
        }

        return back();
    }
}
