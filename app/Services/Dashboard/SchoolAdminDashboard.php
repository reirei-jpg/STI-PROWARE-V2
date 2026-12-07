<?php

namespace App\Services\Dashboard;

use App\Enums\DeliveryStatus;
use App\Enums\PreorderStatus;
use App\Models\Payment;
use App\Models\Preorder;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\PurchaseOrder;
use App\Services\Deliveries\FollowUp;
use App\Services\Preorders\BackOrders;
use App\Services\Reports\SchoolCalendar;
use App\Services\Stock\ReorderList;
use Illuminate\Support\Collection;

/**
 * The School Admin's website dashboard (7 Dec 2026, from the panel's
 * revisions A1, A2, D2, E and F): what needs their attention. The eStore
 * orders to follow up, the products to reorder with the suggested order, the
 * buyers' pending back orders, and the collections, each with its period. No
 * sales or profit. The phone app has its own overview (SchoolAdminOverview).
 *
 * @phpstan-type DeliveryRow array{id: int, order_number: string|null, date_ordered: string, quantity_ordered: int, quantity_received: int, is_late: bool, reminded_at: string|null, reminded_by: string|null, can_remind: bool, remind_again_on: string|null}
 * @phpstan-type ReorderProduct array{product_id: int, product_name: string, variants_count: int, out_of_stock_count: int, awaiting_delivery: bool, suggested: int, variants: list<array{label: string|null, left: int, suggested: int}>}
 * @phpstan-type BackOrderRow array{variant_id: int, product_name: string, variant_label: string|null, pieces: int, buyers: int}
 */
final class SchoolAdminDashboard
{
    /** Rows in the Awaiting Delivery list; View all opens the rest. */
    public const SHOWN = 5;

    /**
     * @return array{deliveries: array{late_days: int, awaiting: int, delayed: int, orders: list<DeliveryRow>}, reorder: array{out_of_stock: int, low: int, products: list<ReorderProduct>}, back_orders: array{pieces: int, buyers: int, items: list<BackOrderRow>}, collections: array{today: int, month: int, school_year: int}}
     */
    public static function all(): array
    {
        return [
            'deliveries' => self::deliveries(),
            'reorder' => self::reorder(),
            'back_orders' => self::backOrders(),
            'collections' => [
                'today' => self::collectedSince('today'),
                'month' => self::collectedSince('month'),
                'school_year' => self::collectedSince('school_year'),
            ],
        ];
    }

    /**
     * The orders not complete yet (as on Purchase Orders > Awaiting
     * Delivery), the oldest Date Ordered first, so delayed ones lead.
     *
     * @return array{late_days: int, awaiting: int, delayed: int, orders: list<DeliveryRow>}
     */
    private static function deliveries(): array
    {
        $open = PurchaseOrder::query()->whereIn('delivery_status', [DeliveryStatus::Awaiting, DeliveryStatus::PartiallyReceived]);
        $lateDays = FollowUp::days();

        return [
            'late_days' => $lateDays,
            'awaiting' => (clone $open)->count(),
            'delayed' => FollowUp::dueOrders()->count(),
            'orders' => array_values($open
                ->with('reminder')
                ->orderBy('date_ordered')
                ->orderBy('id')
                ->limit(self::SHOWN)
                ->get()
                ->map(fn (PurchaseOrder $order): array => [
                    'id' => $order->id,
                    'order_number' => $order->order_number,
                    'date_ordered' => $order->date_ordered->toDateString(),
                    'quantity_ordered' => $order->quantity_ordered_total,
                    'quantity_received' => $order->quantity_received_total,
                    'is_late' => FollowUp::daysSinceOrdered($order) >= $lateDays,
                    ...SchoolAdminOverview::reminder($order),
                ])
                ->all()),
        ];
    }

    /**
     * The products counted by Products > Reorder now and Out of stock, with
     * their sizes or colors to reorder and the Reorder Report's suggested
     * order, the largest order first.
     *
     * @return array{out_of_stock: int, low: int, products: list<ReorderProduct>}
     */
    private static function reorder(): array
    {
        $outOfStock = ProductVariant::query()->nothingLeft()->pluck('id')->flip();
        $low = ProductVariant::query()->lowOnShelf()->pluck('id')->flip();

        $products = collect(ReorderList::page(null, null, 1, PHP_INT_MAX)['rows']->items())
            // A Preorder size that never had stock is not counted on Products either.
            ->filter(fn (array $row): bool => $outOfStock->has($row['variant_id']) || $low->has($row['variant_id']))
            ->groupBy('product_id')
            ->map(fn (Collection $rows): array => [
                'product_id' => $rows->first()['product_id'],
                'product_name' => $rows->first()['product_name'],
                'variants_count' => $rows->count(),
                'out_of_stock_count' => $rows->filter(fn (array $row): bool => $outOfStock->has($row['variant_id']))->count(),
                // Enough of each is on its way already.
                'awaiting_delivery' => $rows->every(fn (array $row): bool => $row['reorder']['status'] === 'on_order'),
                'suggested' => (int) $rows->sum('reorder.suggested'),
                'variants' => array_values($rows->map(fn (array $row): array => [
                    'label' => $row['variant_label'],
                    'left' => $row['free_to_sell'],
                    'suggested' => $row['reorder']['suggested'],
                ])->all()),
            ])
            ->sortBy([['suggested', 'desc'], ['product_name', 'asc']]);

        return [
            'out_of_stock' => Product::query()->soldOut()->count(),
            'low' => Product::query()->lowButNotOut()->count(),
            'products' => array_values($products->all()),
        ];
    }

    /**
     * The sizes or colors buyers wait for (panel revision A2), the most
     * pieces first.
     *
     * @return array{pieces: int, buyers: int, items: list<BackOrderRow>}
     */
    private static function backOrders(): array
    {
        $pending = BackOrders::query()->where('status', PreorderStatus::Active)->with('variant.product')->get();

        return [
            'pieces' => (int) $pending->sum('quantity'),
            'buyers' => $pending->unique('user_id')->count(),
            'items' => array_values($pending
                ->groupBy('product_variant_id')
                ->map(function (Collection $preorders): array {
                    /** @var Preorder $first */
                    $first = $preorders->first();

                    return [
                        'variant_id' => $first->product_variant_id,
                        'product_name' => $first->variant->product->name,
                        'variant_label' => $first->variant->choices === [] ? null : $first->variant->label(),
                        'pieces' => (int) $preorders->sum('quantity'),
                        'buyers' => $preorders->unique('user_id')->count(),
                    ];
                })
                ->sortBy([['pieces', 'desc'], ['product_name', 'asc']])
                ->all()),
        ];
    }

    /** What the cashier collected from the period's first day until now, voided payments left out (as in the Collection Report). */
    private static function collectedSince(string $period): int
    {
        return (int) Payment::query()->valid()->where('paid_at', '>=', SchoolCalendar::startOf($period))->sum('amount_centavos');
    }
}
