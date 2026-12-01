<?php

namespace App\Services\Deliveries;

use App\Enums\DeliveryStatus;
use App\Models\Delivery;
use App\Models\DeliveryItem;
use App\Models\PurchaseOrder;
use App\Models\PurchaseOrderItem;
use App\Models\StockMovement;
use App\Services\Stock\LinkedItems;
use App\Services\Stock\Units;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Support\Collection;

/**
 * What the Deliveries pages show, shared by the website and the
 * Specialist's phone: recorded deliveries, the items still waiting to
 * arrive (Record Delivery), and what a recorded delivery did.
 *
 * @phpstan-type WaitingOrder array{id: int, order_number: string|null, date_ordered: string, category: string|null, items_count: int, days_since_ordered: int, delivery_status: string, delivery_status_label: string, quantity_ordered_total: int, quantity_received_total: int, percent_received: int, quantity_remaining: int}
 * @phpstan-type RecordedDelivery array{id: int, received_on: string, sales_invoice_number: string|null, delivery_receipt_number: string|null, note: string|null, recorded_by: string, recorded_at: string|null, orders: list<array{id: int, order_number: string|null}>, pieces_added_to_stock: int, items_not_in_stock: int, order_numbers: list<string>, first_item: array{id: int, item_code: string, description: string, quantity_received: int, product: string|null, pieces_added: int}|null, items_count: int}
 */
final class DeliveryScreens
{
    /** Deliveries or orders a page on the website's Deliveries page. */
    public const WEB_PER_PAGE = 5;

    /**
     * Recorded deliveries, newest first, searchable by SI #, DR # or Order #,
     * received between the two days when given. Each with its first item and
     * how many items it had. The website shows WEB_PER_PAGE at a time; the
     * phone app loads 20 as the Specialist scrolls.
     *
     * @return LengthAwarePaginator<int, RecordedDelivery>
     */
    public static function recorded(?string $search, ?string $dateFrom = null, ?string $dateTo = null, int $perPage = 20): LengthAwarePaginator
    {
        return Delivery::query()
            ->with(['recorder', 'items.purchaseOrderItem.purchaseOrder', 'items.stockMovements.variant.product'])
            ->withCount(['items as items_not_in_stock_count' => fn (Builder $query) => $query->whereDoesntHave('stockMovements')])
            ->addSelect(['pieces_added_to_stock' => StockMovement::query()
                ->selectRaw('coalesce(sum(stock_movements.quantity), 0)')
                ->join('delivery_items', 'delivery_items.id', '=', 'stock_movements.delivery_item_id')
                ->whereColumn('delivery_items.delivery_id', 'deliveries.id')])
            ->when($search, fn (Builder $query, string $term) => $query->where(
                fn (Builder $inner) => $inner
                    ->whereLike('sales_invoice_number', "%{$term}%")
                    ->orWhereLike('delivery_receipt_number', "%{$term}%")
                    ->orWhereHas('items.purchaseOrderItem.purchaseOrder', fn (Builder $order) => $order->whereLike('order_number', "%{$term}%")),
            ))
            ->when($dateFrom, fn (Builder $query, string $date) => $query->whereDate('received_on', '>=', $date))
            ->when($dateTo, fn (Builder $query, string $date) => $query->whereDate('received_on', '<=', $date))
            ->latest('received_on')
            ->latest('id')
            ->paginate($perPage)
            ->withQueryString()
            ->through(fn (Delivery $delivery): array => [
                'id' => $delivery->id,
                'received_on' => $delivery->received_on->toDateString(),
                'sales_invoice_number' => $delivery->sales_invoice_number,
                'delivery_receipt_number' => $delivery->delivery_receipt_number,
                'note' => $delivery->note,
                'recorded_by' => $delivery->recorder->name,
                'recorded_at' => $delivery->created_at?->toIso8601String(),
                'orders' => array_values($delivery->items
                    ->map(fn (DeliveryItem $item): array => [
                        'id' => $item->purchaseOrderItem->purchaseOrder->id,
                        'order_number' => $item->purchaseOrderItem->purchaseOrder->order_number,
                    ])
                    ->unique('id')
                    ->all()),
                'pieces_added_to_stock' => (int) $delivery->getAttribute('pieces_added_to_stock'),
                'items_not_in_stock' => (int) $delivery->getAttribute('items_not_in_stock_count'),
                'order_numbers' => self::orderNumbers($delivery),
                'first_item' => $delivery->items->isEmpty() ? null : self::deliveredItem($delivery->items->firstOrFail()),
                'items_count' => $delivery->items->count(),
            ]);
    }

    /**
     * One recorded delivery for its details popup: the receipt numbers and
     * note, who recorded it, each item that arrived (the product it went
     * into, or that it is not linked yet), and the orders it belongs to with
     * how far along they are now.
     *
     * @return array<string, mixed>|null
     */
    public static function details(int $deliveryId): ?array
    {
        $delivery = Delivery::query()
            ->with(['recorder', 'items.purchaseOrderItem.purchaseOrder', 'items.stockMovements.variant.product'])
            ->find($deliveryId);

        if ($delivery === null) {
            return null;
        }

        return [
            'id' => $delivery->id,
            'received_on' => $delivery->received_on->toDateString(),
            'sales_invoice_number' => $delivery->sales_invoice_number,
            'delivery_receipt_number' => $delivery->delivery_receipt_number,
            'note' => $delivery->note,
            'recorded_by' => $delivery->recorder->name,
            'recorded_at' => $delivery->created_at?->toIso8601String(),
            'items' => array_values($delivery->items->map(fn (DeliveryItem $item): array => self::deliveredItem($item))->all()),
            'orders' => array_values($delivery->items
                ->map(fn (DeliveryItem $item): PurchaseOrder => $item->purchaseOrderItem->purchaseOrder)
                ->unique('id')
                ->map(fn (PurchaseOrder $order): array => [
                    'id' => $order->id,
                    'order_number' => $order->order_number,
                    'delivery_status' => $order->delivery_status->value,
                    'delivery_status_label' => $order->delivery_status->label(),
                    'percent_received' => $order->percentReceived(),
                    'quantity_remaining' => $order->quantityRemaining(),
                ])
                ->all()),
        ];
    }

    /**
     * What one delivered line was: its eStore item code and description,
     * how many arrived as ordered on the eStore, and the product it went
     * into with the pieces added (null while it is not linked).
     *
     * @return array{id: int, item_code: string, description: string, quantity_received: int, product: string|null, pieces_added: int}
     */
    private static function deliveredItem(DeliveryItem $item): array
    {
        $movement = $item->stockMovements->first();

        return [
            'id' => $item->id,
            'item_code' => $item->purchaseOrderItem->item_code,
            'description' => $item->purchaseOrderItem->description,
            'quantity_received' => $item->quantity_received,
            'product' => $movement === null ? null : ($item->stockMovements->count() > 1 ? $movement->variant->product->name : $movement->variant->displayName()),
            'pieces_added' => (int) $item->stockMovements->sum('quantity'),
        ];
    }

    /**
     * Purchase orders still waiting for (part of) their delivery, the
     * oldest Date Ordered first; only the delayed ones (not complete after
     * the follow-up days) when asked. Searchable by Order #.
     *
     * @return LengthAwarePaginator<int, WaitingOrder>
     */
    public static function waitingOrders(?string $search, bool $delayedOnly = false, int $perPage = 20): LengthAwarePaginator
    {
        return ($delayedOnly ? FollowUp::dueOrders() : FollowUp::openOrders())
            ->withCount('items')
            ->when($search, fn (Builder $query, string $term) => $query->whereLike('order_number', "%{$term}%"))
            ->orderBy('date_ordered')
            ->orderBy('id')
            ->paginate($perPage)
            ->withQueryString()
            ->through(fn (PurchaseOrder $order): array => [
                'id' => $order->id,
                'order_number' => $order->order_number,
                'date_ordered' => $order->date_ordered->toDateString(),
                'category' => $order->category,
                'items_count' => (int) $order->getAttribute('items_count'),
                'days_since_ordered' => FollowUp::daysSinceOrdered($order),
                'delivery_status' => $order->delivery_status->value,
                'delivery_status_label' => $order->delivery_status->label(),
                'quantity_ordered_total' => $order->quantity_ordered_total,
                'quantity_received_total' => $order->quantity_received_total,
                'percent_received' => $order->percentReceived(),
                'quantity_remaining' => $order->quantityRemaining(),
            ]);
    }

    /**
     * The three cards of Receive Stock (1 Dec 2026): the purchase orders
     * awaiting delivery (with how many of their items are still to come),
     * the delayed ones (not complete after the follow-up days set in
     * Maintenance), and the deliveries received between the two days (from
     * the first one when there is no first day) with the pieces they added
     * to stock.
     *
     * @return array{awaiting: int, awaiting_items: int, delayed: int, follow_up_days: int, received: int, received_pieces: int}
     */
    public static function cards(?string $dateFrom, string $dateTo): array
    {
        return [
            'awaiting' => FollowUp::openOrders()->count(),
            'awaiting_items' => PurchaseOrderItem::query()
                ->whereIn('purchase_order_id', FollowUp::openOrders()->select('id'))
                ->whereColumn('quantity_delivered', '<', 'quantity_ordered')
                ->count(),
            'delayed' => FollowUp::dueOrders()->count(),
            'follow_up_days' => FollowUp::days(),
            'received' => Delivery::query()
                ->when($dateFrom, fn (Builder $query, string $date) => $query->whereDate('received_on', '>=', $date))
                ->whereDate('received_on', '<=', $dateTo)
                ->count(),
            'received_pieces' => (int) StockMovement::query()
                ->join('delivery_items', 'delivery_items.id', '=', 'stock_movements.delivery_item_id')
                ->join('deliveries', 'deliveries.id', '=', 'delivery_items.delivery_id')
                ->when($dateFrom, fn (Builder $query, string $date) => $query->whereDate('deliveries.received_on', '>=', $date))
                ->whereDate('deliveries.received_on', '<=', $dateTo)
                ->sum('stock_movements.quantity'),
        ];
    }

    /**
     * The eStore Order #s a delivery was for, each once.
     *
     * @return list<string>
     */
    private static function orderNumbers(Delivery $delivery): array
    {
        $numbers = [];

        foreach ($delivery->items as $item) {
            $number = $item->purchaseOrderItem->purchaseOrder->order_number;

            if ($number !== null && $number !== '' && ! in_array($number, $numbers, true)) {
                $numbers[] = $number;
            }
        }

        return $numbers;
    }

    /**
     * Every ordered item still waiting to arrive, grouped by item code,
     * oldest order first within each code, with where it goes into stock;
     * only one purchase order's items when it is given.
     *
     * @return list<array{item_code: string, description: string, stock_target: array<string, mixed>|null, rows: list<array{purchase_order_item_id: int, order_number: string|null, date_ordered: string, quantity_ordered: int, quantity_received: int, quantity_remaining: int}>}>
     */
    public static function waiting(?int $purchaseOrderId = null): array
    {
        $waiting = PurchaseOrderItem::query()
            ->select('purchase_order_items.*')
            ->join('purchase_orders', 'purchase_orders.id', '=', 'purchase_order_items.purchase_order_id')
            ->whereIn('purchase_orders.delivery_status', [DeliveryStatus::Awaiting, DeliveryStatus::PartiallyReceived])
            ->whereColumn('purchase_order_items.quantity_delivered', '<', 'purchase_order_items.quantity_ordered')
            ->when($purchaseOrderId, fn (Builder $query, int $id) => $query->where('purchase_order_items.purchase_order_id', $id))
            ->orderBy('purchase_order_items.item_code')
            ->orderBy('purchase_orders.date_ordered')
            ->orderBy('purchase_orders.id')
            ->with('purchaseOrder')
            ->get();

        $linkedVariants = LinkedItems::variantsByCode($waiting->pluck('item_code')->all());

        return array_values($waiting
            ->groupBy('item_code')
            ->map(fn (Collection $items, string $itemCode): array => [
                'item_code' => $itemCode,
                'description' => $items->first()->description,
                'stock_target' => $linkedVariants->has($itemCode) ? LinkedItems::target($linkedVariants->get($itemCode)) : null,
                'rows' => array_values($items->map(fn (PurchaseOrderItem $item): array => [
                    'purchase_order_item_id' => $item->id,
                    'order_number' => $item->purchaseOrder->order_number,
                    'date_ordered' => $item->purchaseOrder->date_ordered->toDateString(),
                    'quantity_ordered' => $item->quantity_ordered,
                    'quantity_received' => $item->quantity_delivered,
                    'quantity_remaining' => $item->quantityRemaining(),
                ])->all()),
            ])
            ->all());
    }

    /**
     * What a recorded delivery did, in words: what was added to stock, and
     * what was not because it is not linked to a product yet ("warning").
     *
     * @return array{type: 'success'|'warning', message: string}
     */
    public static function recordedMessage(Delivery $delivery): array
    {
        $addedToStock = StockMovement::query()
            ->with('variant.product')
            ->whereIn('delivery_item_id', $delivery->items()->select('id'))
            ->orderBy('id')
            ->get()
            ->groupBy('product_variant_id')
            ->map(function (Collection $movements): string {
                $first = $movements->firstOrFail();

                return $first->variant->displayName().' — '.Units::conversion(
                    (int) $movements->sum('units_received'),
                    (string) $first->unit_name,
                    (int) $first->pieces_per_unit,
                );
            })
            ->values();

        $notLinked = $delivery->items()
            ->with('purchaseOrderItem')
            ->whereDoesntHave('stockMovements')
            ->get()
            ->groupBy(fn (DeliveryItem $item): string => $item->purchaseOrderItem->item_code)
            ->map(fn (Collection $items, string $itemCode): string => $itemCode.' ('.number_format((int) $items->sum('quantity_received')).' as ordered on the eStore)')
            ->values();

        $message = 'The delivery has been recorded.';

        if ($addedToStock->isNotEmpty()) {
            $message .= ' Added to stock: '.self::listed($addedToStock->all()).'.';
        }

        if ($notLinked->isNotEmpty()) {
            $message .= $notLinked->count() === 1
                ? ' Not added to stock yet, because it is not linked to a product: '.self::listed($notLinked->all()).'. Link it in Products › Unlinked Items.'
                : ' Not added to stock yet, because they are not linked to a product: '.self::listed($notLinked->all()).'. Link them in Products › Unlinked Items.';
        }

        return ['type' => $notLinked->isNotEmpty() ? 'warning' : 'success', 'message' => $message];
    }

    /**
     * The first three lines joined with "; ", then how many more there are.
     *
     * @param  array<int, string>  $lines
     */
    private static function listed(array $lines): string
    {
        $shown = implode('; ', array_slice($lines, 0, 3));

        return count($lines) > 3
            ? $shown.'; and '.(count($lines) - 3).' more'
            : $shown;
    }
}
