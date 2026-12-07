<?php

namespace App\Http\Controllers;

use App\Enums\DeliveryStatus;
use App\Http\Requests\FilterPurchaseOrdersRequest;
use App\Models\Delivery;
use App\Models\DeliveryItem;
use App\Models\PurchaseOrder;
use App\Models\PurchaseOrderItem;
use App\Models\StockMovement;
use App\Notifications\PurchaseOrderUploaded;
use App\Services\Dashboard\SchoolAdminOverview;
use App\Services\Deliveries\FollowUp;
use App\Services\EstorePo\EstorePoParser;
use App\Services\EstorePo\PendingPurchaseOrderScan;
use App\Services\EstorePo\ScannedPurchaseOrder;
use App\Services\EstorePo\ScannedPurchaseOrderItem;
use App\Services\EstorePo\UnreadablePurchaseOrderException;
use App\Services\Preorders\PreorderDemand;
use App\Services\Stock\LinkedItems;
use App\Services\Stock\StockTeam;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

/**
 * The purchase orders the Specialist has uploaded from the eStore.
 */
class PurchaseOrderController extends Controller
{
    /**
     * List the saved purchase orders, still waiting first (or newest Date
     * Ordered first), for the chosen card (All, Awaiting Delivery, Delayed or
     * Completed) and Date Ordered period. The cards count the period's
     * orders; the totals follow the list.
     */
    public function index(FilterPurchaseOrdersRequest $request): Response
    {
        $search = $request->search();
        $category = $request->category();
        $status = $request->status();
        $sort = $request->sort();
        $show = $request->show();
        $dateFrom = $request->dateFrom();
        $dateTo = $request->dateTo();

        $inPeriod = PurchaseOrder::query()
            ->when($dateFrom, fn (Builder $query, string $date) => $query->whereDate('date_ordered', '>=', $date))
            ->when($dateTo, fn (Builder $query, string $date) => $query->whereDate('date_ordered', '<=', $date));

        $filtered = self::shown(clone $inPeriod, $show)
            ->when($search, fn (Builder $query, string $orderNumber) => $query->whereLike('order_number', "%{$orderNumber}%"))
            ->when($category, fn (Builder $query, string $name) => $query->where('category', $name))
            ->when($status, fn (Builder $query, DeliveryStatus $chosen) => $query->where('delivery_status', $chosen));

        $sorted = match ($sort) {
            'newest' => (clone $filtered)
                ->orderByDesc('date_ordered')
                ->orderByDesc('id'),
            // Default: Awaiting Delivery, then Partially Received, then
            // Completed, then Completed (some missing); in each, the oldest
            // order at the top.
            default => (clone $filtered)
                ->orderByRaw('case delivery_status when ? then 0 when ? then 1 when ? then 2 else 3 end', [DeliveryStatus::Awaiting->value, DeliveryStatus::PartiallyReceived->value, DeliveryStatus::Completed->value])
                ->orderBy('date_ordered')
                ->orderBy('id'),
        };

        $purchaseOrders = $sorted
            ->with('uploader')
            ->withCount('items')
            ->paginate(20)
            ->withQueryString()
            ->through(fn (PurchaseOrder $purchaseOrder): array => [
                'id' => $purchaseOrder->id,
                'order_number' => $purchaseOrder->order_number,
                'ordered_by' => $purchaseOrder->ordered_by,
                'date_ordered' => $purchaseOrder->date_ordered->toDateString(),
                'category' => $purchaseOrder->category,
                'total_amount_centavos' => $purchaseOrder->total_amount_centavos,
                'items_count' => $purchaseOrder->items_count,
                'uploaded_by' => $purchaseOrder->uploader->name,
                'uploaded_at' => $purchaseOrder->created_at?->toIso8601String(),
                'delivery_status' => $purchaseOrder->delivery_status->value,
                'delivery_status_label' => $purchaseOrder->delivery_status->label(),
                'quantity_ordered_total' => $purchaseOrder->quantity_ordered_total,
                'quantity_received_total' => $purchaseOrder->quantity_received_total,
                'percent_received' => $purchaseOrder->percentReceived(),
                'days_since_ordered' => FollowUp::daysSinceOrdered($purchaseOrder),
            ]);

        return Inertia::render('purchase-orders/index', [
            'purchaseOrders' => $purchaseOrders,
            'followUpDays' => FollowUp::days(),
            // What Total QTY Ordered is made of, for its pop-up.
            'itemsOrdered' => Inertia::optional(fn (): array => self::itemsOrdered($filtered)),
            'summary' => [
                'orders_count' => (clone $filtered)->count(),
                'total_qty_ordered' => (int) PurchaseOrderItem::query()
                    ->whereIn('purchase_order_id', (clone $filtered)->select('id'))
                    ->sum('quantity_ordered'),
                'total_amount_centavos' => (int) (clone $filtered)->sum('total_amount_centavos'),
            ],
            'cards' => array_combine(FilterPurchaseOrdersRequest::SHOW, array_map(
                fn (string $card): int => self::shown(clone $inPeriod, $card)->count(),
                FilterPurchaseOrdersRequest::SHOW,
            )),
            // The small line on the Awaiting Delivery and Completed cards.
            'cardNotes' => [
                'pieces_to_come' => (int) self::shown(clone $inPeriod, 'awaiting')
                    ->whereColumn('quantity_ordered_total', '>', 'quantity_received_total')
                    ->sum(DB::raw('quantity_ordered_total - quantity_received_total')),
                'completed_short' => (clone $inPeriod)->where('delivery_status', DeliveryStatus::CompletedShort)->count(),
            ],
            'filters' => [
                'show' => $show,
                'period' => $request->period(),
                // For the period bar's words: All Time starts at the first order.
                'date_from' => $dateFrom ?? CarbonImmutable::parse(PurchaseOrder::query()->min('date_ordered') ?? now())->toDateString(),
                'date_to' => $dateTo ?? now()->toDateString(),
                'search' => $search,
                'category' => $category,
                'status' => $status?->value,
                'sort' => $sort,
            ],
            'categories' => PurchaseOrder::query()
                ->whereNotNull('category')
                ->distinct()
                ->orderBy('category')
                ->pluck('category')
                ->all(),
            'openPurchaseOrderId' => $request->filled('view') ? $request->integer('view') : null,
        ]);
    }

    /**
     * The orders of one card: all; awaiting delivery (nothing or part of it
     * arrived); delayed (still not complete after the follow-up days, as on
     * Receive Stock); completed (with or without some missing).
     *
     * @param  Builder<PurchaseOrder>  $orders
     * @return Builder<PurchaseOrder>
     */
    private static function shown(Builder $orders, string $card): Builder
    {
        $open = [DeliveryStatus::Awaiting, DeliveryStatus::PartiallyReceived];

        return match ($card) {
            'awaiting' => $orders->whereIn('delivery_status', $open),
            'delayed' => $orders->whereIn('delivery_status', $open)
                ->whereDate('date_ordered', '<=', now()->subDays(FollowUp::days())->toDateString()),
            'completed' => $orders->whereIn('delivery_status', [DeliveryStatus::Completed, DeliveryStatus::CompletedShort]),
            default => $orders,
        };
    }

    /**
     * The items of the listed orders added up per Item Code, the most
     * ordered first: how many were ordered (for preorders and as the
     * Specialist's own order), received and still to come.
     *
     * @param  Builder<PurchaseOrder>  $orders
     * @return list<array{item_code: string, description: string, orders_count: int, quantity_ordered: int, preorder_quantity: int|null, own_quantity: int|null, partly_tracked: bool, quantity_received: int, quantity_remaining: int, unit_name: string|null}>
     */
    private static function itemsOrdered(Builder $orders): array
    {
        $rows = PurchaseOrderItem::query()
            ->whereIn('purchase_order_id', (clone $orders)->select('id'))
            ->groupBy('item_code')
            ->selectRaw('item_code, max(description) as description, count(distinct purchase_order_id) as orders_count, sum(quantity_ordered) as quantity_ordered, sum(quantity_delivered) as quantity_received, sum(case when quantity_ordered > quantity_delivered then quantity_ordered - quantity_delivered else 0 end) as quantity_remaining, sum(coalesce(preorder_quantity, 0)) as preorder_quantity, sum(case when preorder_quantity is null then 1 else 0 end) as untracked_lines, count(*) as lines')
            ->orderByDesc('quantity_ordered')
            ->orderBy('item_code')
            ->toBase()
            ->get();

        $linked = LinkedItems::variantsByCode($rows->pluck('item_code')->all());

        return array_values($rows->map(function (object $row) use ($linked): array {
            $ordered = (int) $row->quantity_ordered;
            $untracked = (int) $row->untracked_lines;
            // Null when every PO of the item was saved before this was kept.
            $preorders = $untracked === (int) $row->lines ? null : (int) $row->preorder_quantity;

            return [
                'item_code' => (string) $row->item_code,
                'description' => (string) $row->description,
                'orders_count' => (int) $row->orders_count,
                'quantity_ordered' => $ordered,
                'preorder_quantity' => $preorders,
                'own_quantity' => $preorders === null ? null : $ordered - $preorders,
                'partly_tracked' => $preorders !== null && $untracked > 0,
                'quantity_received' => (int) $row->quantity_received,
                'quantity_remaining' => (int) $row->quantity_remaining,
                'unit_name' => $linked->has($row->item_code) ? LinkedItems::target($linked->get($row->item_code))['unit_name'] : null,
            ];
        })->all());
    }

    /**
     * Save the purchase order the Specialist just scanned.
     */
    public function store(Request $request, EstorePoParser $parser, PendingPurchaseOrderScan $pendingScans): RedirectResponse
    {
        $pending = $pendingScans->get($request->session());

        if ($pending === null) {
            throw ValidationException::withMessages(['save' => 'There is no scanned file to save. Scan the purchase order again.']);
        }

        try {
            $scan = $parser->parseFile($pendingScans->absolutePath($pending['path']));
        } catch (UnreadablePurchaseOrderException $exception) {
            $pendingScans->discard($request->session());

            throw ValidationException::withMessages(['save' => $exception->getMessage()]);
        }

        if ($scan->hasBlockingProblems()) {
            throw ValidationException::withMessages(['save' => 'This order cannot be saved because some essential details could not be read. Check the problems marked "Must fix".']);
        }

        if ($scan->warnings !== [] && ! $request->boolean('warnings_checked')) {
            throw ValidationException::withMessages(['warnings_checked' => 'Confirm that you have checked the warnings above.']);
        }

        $this->ensureNotAlreadyUploaded($scan);

        $documentPath = 'purchase-orders/'.basename($pending['path']);

        try {
            $purchaseOrder = DB::transaction(function () use ($request, $scan, $pending, $documentPath): PurchaseOrder {
                $purchaseOrder = PurchaseOrder::create([
                    'order_number' => $scan->orderNumber,
                    'school' => $scan->school,
                    'ordered_by' => $scan->orderedBy,
                    'uploaded_by' => $request->user()->id,
                    'date_ordered' => $scan->dateOrdered,
                    'time_ordered' => $scan->timeOrdered,
                    'category' => $scan->category,
                    'total_amount_centavos' => $scan->totalAmountCentavos,
                    'original_file_name' => $pending['file_name'],
                    'document_path' => $documentPath,
                ]);

                $purchaseOrder->items()->createMany(array_map(
                    fn (ScannedPurchaseOrderItem $item): array => [
                        'row_number' => $item->rowNumber,
                        'item_code' => (string) $item->itemCode,
                        'description' => $item->description,
                        'stock_on_hand' => $item->stockOnHand,
                        'quantity_ordered' => (int) $item->quantityOrdered,
                        'unit_price_centavos' => (int) $item->unitPriceCentavos,
                        'amount_centavos' => $item->amountCentavos ?? (int) $item->quantityOrdered * (int) $item->unitPriceCentavos,
                    ],
                    $scan->items,
                ));

                $purchaseOrder->refreshDeliveryProgress();
                // How much of it is for buyers' preorders, and how much is the Specialist's own order.
                PreorderDemand::record($purchaseOrder);

                return $purchaseOrder;
            });
        } catch (UniqueConstraintViolationException) {
            $this->ensureNotAlreadyUploaded($scan);

            throw ValidationException::withMessages(['save' => "Order #{$scan->orderNumber} was already uploaded."]);
        }

        $pendingScans->keep($request->session(), $pending, $documentPath);

        Notification::send(StockTeam::toTell($request->user()), new PurchaseOrderUploaded($purchaseOrder));

        // New item codes: link each to its product (e.g. one made for
        // preorders) so its deliveries go into stock.
        $newCodes = $purchaseOrder->items()->notLinkedToProduct()->distinct()->count('item_code');

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => "Order #{$purchaseOrder->order_number} has been saved and is now waiting to arrive. When it arrives, record it on the Stock In page."
                .match ($newCodes) {
                    0 => '',
                    1 => ' 1 item in it is new to PROWARE: link it to its product.',
                    default => " {$newCodes} items in it are new to PROWARE: link each to its product.",
                },
            ...($newCodes > 0 ? ['action' => ['label' => 'Link the new items', 'href' => route('item-links.index')]] : []),
        ]);

        return to_route('purchase-orders.index');
    }

    /**
     * Every detail of one purchase order, for the details window on the list.
     */
    public function show(PurchaseOrder $purchaseOrder): JsonResponse
    {
        $purchaseOrder->load(['uploader', 'closer', 'reminder', 'items']);

        $deliveries = Delivery::query()
            ->with('recorder')
            ->whereHas('items.purchaseOrderItem', fn (Builder $query) => $query->where('purchase_order_id', $purchaseOrder->id))
            ->with(['items' => fn ($query) => $query
                ->whereHas('purchaseOrderItem', fn (Builder $item) => $item->where('purchase_order_id', $purchaseOrder->id))
                ->with(['purchaseOrderItem', 'stockMovements.variant.product'])])
            ->latest('received_on')
            ->latest('id')
            ->get();

        $linkedVariants = LinkedItems::variantsByCode($purchaseOrder->items->pluck('item_code')->all());
        // Each item's Unit Price on the eStore order before this one (uploaded
        // earlier), to show "₱620.00 → ₱650.00" when Head Office changed it.
        $earlierItems = PurchaseOrderItem::query()
            ->whereIn('item_code', $purchaseOrder->items->pluck('item_code'))
            ->where('purchase_order_id', '!=', $purchaseOrder->id)
            ->where('id', '<', (int) $purchaseOrder->items->max('id'))
            ->orderByDesc('id')
            ->get(['id', 'item_code', 'unit_price_centavos'])
            ->groupBy('item_code');
        $lastDeliveryAt = $deliveries->max('created_at');
        $completedAt = match ($purchaseOrder->delivery_status) {
            DeliveryStatus::Completed => $lastDeliveryAt,
            DeliveryStatus::CompletedShort => $purchaseOrder->closed_at,
            default => null,
        };

        return response()->json([
            'id' => $purchaseOrder->id,
            'order_number' => $purchaseOrder->order_number,
            'school' => $purchaseOrder->school,
            'ordered_by' => $purchaseOrder->ordered_by,
            'date_ordered' => $purchaseOrder->date_ordered->toDateString(),
            'time_ordered' => $purchaseOrder->time_ordered === null ? null : substr($purchaseOrder->time_ordered, 0, 5),
            'category' => $purchaseOrder->category,
            'total_amount_centavos' => $purchaseOrder->total_amount_centavos,
            'uploaded_by' => $purchaseOrder->uploader->name,
            'uploaded_at' => $purchaseOrder->created_at?->toIso8601String(),
            'delivery_status' => $purchaseOrder->delivery_status->value,
            'delivery_status_label' => $purchaseOrder->delivery_status->label(),
            'quantity_ordered_total' => $purchaseOrder->quantity_ordered_total,
            'quantity_received_total' => $purchaseOrder->quantity_received_total,
            'percent_received' => $purchaseOrder->percentReceived(),
            'days_since_ordered' => FollowUp::daysSinceOrdered($purchaseOrder),
            'closed_reason' => $purchaseOrder->closed_reason,
            'closed_at' => $purchaseOrder->closed_at?->toIso8601String(),
            'closed_by' => $purchaseOrder->closer?->name,
            'last_delivery_at' => $lastDeliveryAt?->toIso8601String(),
            // When the last pieces arrived, or when it was closed with some missing.
            'completed_at' => $completedAt?->toIso8601String(),
            'completed_after_days' => $completedAt === null ? null : (int) $purchaseOrder->date_ordered->copy()->startOfDay()->diffInDays($completedAt->copy()->startOfDay()),
            'is_late' => FollowUp::isLate($purchaseOrder),
            'late_days' => FollowUp::days(),
            ...SchoolAdminOverview::reminder($purchaseOrder),
            'items' => $purchaseOrder->items->map(fn (PurchaseOrderItem $item): array => [
                'row_number' => $item->row_number,
                'item_code' => $item->item_code,
                'description' => $item->description,
                'stock_on_hand' => $item->stock_on_hand,
                'quantity_ordered' => $item->quantity_ordered,
                'quantity_received' => $item->quantity_delivered,
                'quantity_remaining' => $item->quantityRemaining(),
                // Null on POs saved before this was tracked.
                'preorder_quantity' => $item->preorder_quantity,
                'own_quantity' => $item->preorder_quantity === null ? null : $item->quantity_ordered - $item->preorder_quantity,
                'unit_price_centavos' => $item->unit_price_centavos,
                // Null on the item's first eStore order.
                'previous_unit_price_centavos' => $earlierItems->get($item->item_code)?->first(fn (PurchaseOrderItem $earlier): bool => $earlier->id < $item->id)?->unit_price_centavos,
                'amount_centavos' => $item->amount_centavos,
                'stock_target' => $linkedVariants->has($item->item_code) ? LinkedItems::target($linkedVariants->get($item->item_code)) : null,
            ])->all(),
            'deliveries' => $deliveries->map(fn (Delivery $delivery): array => [
                'id' => $delivery->id,
                'received_on' => $delivery->received_on->toDateString(),
                'sales_invoice_number' => $delivery->sales_invoice_number,
                'delivery_receipt_number' => $delivery->delivery_receipt_number,
                'recorded_by' => $delivery->recorder->name,
                'recorded_at' => $delivery->created_at?->toIso8601String(),
                'items' => $delivery->items->map(fn (DeliveryItem $item): array => [
                    'item_code' => $item->purchaseOrderItem->item_code,
                    'description' => $item->purchaseOrderItem->description,
                    'quantity_received' => $item->quantity_received,
                    'added_to_stock' => array_values($item->stockMovements->map(fn (StockMovement $movement): array => [
                        'product_name' => $movement->variant->displayName(),
                        'units_received' => (int) $movement->units_received,
                        'unit_name' => (string) $movement->unit_name,
                        'pieces_per_unit' => (int) $movement->pieces_per_unit,
                        'pieces' => $movement->quantity,
                    ])->all()),
                ])->values()->all(),
            ])->all(),
        ]);
    }

    /**
     * The eStore's Order # identifies an order, so the same Order # cannot
     * be saved twice.
     */
    private function ensureNotAlreadyUploaded(ScannedPurchaseOrder $scan): void
    {
        $duplicate = PurchaseOrder::query()
            ->with('uploader')
            ->where('order_number', $scan->orderNumber)
            ->first();

        if ($duplicate !== null) {
            throw ValidationException::withMessages(['save' => sprintf(
                'Order #%s was already uploaded on %s by %s.',
                $scan->orderNumber,
                $duplicate->created_at?->format('M j, Y g:i A'),
                $duplicate->uploader->name,
            )]);
        }
    }
}
