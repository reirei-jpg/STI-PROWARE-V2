<?php

namespace App\Http\Controllers;

use App\Actions\Deliveries\RecordDelivery;
use App\Http\Requests\FilterReceiveStockRequest;
use App\Http\Requests\RecordDeliveryRequest;
use App\Services\Deliveries\DeliveryScreens;
use App\Services\Deliveries\FollowUp;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Deliveries from Head Office: the Specialist records what arrived, and the
 * orders' progress follows. The lists and the "Delivery recorded" words are
 * in DeliveryScreens, shared with the Specialist's phone.
 */
class DeliveryController extends Controller
{
    /**
     * Stock In > Receive Stock (cleaned up 1 Dec 2026): three cards that
     * choose the list (Awaiting Delivery by default, Delayed Deliveries,
     * Received), the received deliveries of the period (as on the reports),
     * a search by Order #, SI # or DR #, and one delivery's details when asked.
     */
    public function index(FilterReceiveStockRequest $request): Response
    {
        [$from, $to] = $request->range();
        $show = $request->show();
        $received = $show === 'received';
        // All Time: every delivery, even one dated before the first order.
        $receivedFrom = $request->period() === 'all' ? null : $from->toDateString();

        return Inertia::render('deliveries/index', [
            'deliveries' => $received ? DeliveryScreens::recorded($request->search(), $receivedFrom, $to->toDateString(), DeliveryScreens::WEB_PER_PAGE) : null,
            'waitingOrders' => $received ? null : DeliveryScreens::waitingOrders($request->search(), $show === 'delayed', DeliveryScreens::WEB_PER_PAGE),
            'cards' => DeliveryScreens::cards($receivedFrom, $to->toDateString()),
            'details' => Inertia::optional(fn (): ?array => $request->filled('details') ? DeliveryScreens::details($request->integer('details')) : null),
            'filters' => [
                'show' => $show,
                'period' => $request->period(),
                'date_from' => $from->toDateString(),
                'date_to' => $to->toDateString(),
                'search' => $request->search(),
            ],
        ]);
    }

    /**
     * Record Delivery starts with "Which order arrived?": the purchase
     * orders still waiting, the oldest first, searchable by Order #. Each
     * opens the Record Delivery popup with only that order's items.
     */
    public function create(Request $request): Response
    {
        $search = $request->validate(['search' => ['nullable', 'string', 'max:40']])['search'] ?? null;
        $search = is_string($search) && trim($search) !== '' ? trim($search) : null;

        return Inertia::render('deliveries/create', [
            'orders' => DeliveryScreens::waitingOrders($search),
            'search' => $search,
            'followUpDays' => FollowUp::days(),
        ]);
    }

    public function store(RecordDeliveryRequest $request, RecordDelivery $recordDelivery): RedirectResponse
    {
        $delivery = $recordDelivery->handle(
            $request->user(),
            $request->deliveryDetails(),
            $request->receivedQuantities(),
        );

        Inertia::flash('toast', DeliveryScreens::recordedMessage($delivery));

        // Recorded from a purchase order's popup: stay on that page.
        return $request->boolean('stay_on_page') ? back() : to_route('deliveries.index', ['show' => 'received']);
    }
}
