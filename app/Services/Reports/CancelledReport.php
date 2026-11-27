<?php

namespace App\Services\Reports;

use App\Enums\OrderStatus;
use App\Enums\PreorderStatus;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Preorder;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\DB;

/**
 * Sales Reports > Cancelled (25 Nov 2026): the orders and preorders
 * cancelled in a period, newest first, with who cancelled them (the buyer,
 * a staff member, or expired) and why. View Details lists the items.
 *
 * @phpstan-type CancelledItem array{name: string, variant_label: string|null, quantity: int, unit_name: string, amount_centavos: int}
 * @phpstan-type CancelledRow array{kind: string, id: int, number: string|null, type_label: string, buyer_name: string, buyer_id: string|null, items_text: string, pieces: int, amount_centavos: int, was_paid: bool, placed_at: string|null, cancelled_at: string|null, cancelled_by: string, reason: string|null, items: list<CancelledItem>}
 */
final class CancelledReport
{
    /** Orders, Preorders (Back Orders are preorders of a sold-out size). */
    public const TYPES = ['order', 'preorder'];

    public const PER_PAGE = 20;

    /**
     * @return array{rows: LengthAwarePaginator<int, CancelledRow>, counts: array{all: int, order: int, preorder: int}, totals: array{order_centavos: int, preorder_centavos: int}}
     */
    public static function page(CarbonImmutable $from, CarbonImmutable $to, ?string $type, ?string $search, ?int $perPage = null): array
    {
        $orders = self::orders($from, $to, $search);
        $preorders = self::preorders($from, $to, $search);

        $counts = ['order' => (clone $orders)->count(), 'preorder' => (clone $preorders)->count()];
        $counts['all'] = $counts['order'] + $counts['preorder'];
        $totals = [
            'order_centavos' => (int) (clone $orders)->sum('total_centavos'),
            'preorder_centavos' => (int) (clone $preorders)->sum(DB::raw('quantity * coalesce(price_centavos, 0)')),
        ];

        // toBase() hands back the same query, so each list is built from a copy.
        $orderKeys = fn () => (clone $orders)->toBase()->selectRaw("'order' as kind, orders.id, orders.cancelled_at");
        $preorderKeys = fn () => (clone $preorders)->toBase()->selectRaw("'preorder' as kind, preorders.id, preorders.cancelled_at");
        $both = match ($type) {
            'order' => $orderKeys(),
            'preorder' => $preorderKeys(),
            default => $orderKeys()->unionAll($preorderKeys()),
        };

        $page = DB::query()->fromSub($both, 'cancelled')
            ->orderByDesc('cancelled_at')
            ->orderByDesc('id')
            ->paginate($perPage ?? self::PER_PAGE)
            ->withQueryString();

        $keys = collect($page->items());
        $loadedOrders = Order::query()->with(['items', 'student', 'handler'])
            ->findMany($keys->where('kind', 'order')->pluck('id'))->keyBy('id');
        $loadedPreorders = Preorder::query()->with(['student', 'product', 'variant'])
            ->findMany($keys->where('kind', 'preorder')->pluck('id'))->keyBy('id');

        $rows = $page->through(fn (object $key): array => $key->kind === 'order'
            ? self::orderRow($loadedOrders[$key->id])
            : self::preorderRow($loadedPreorders[$key->id]));

        return [
            'rows' => $rows,
            'counts' => $counts,
            'totals' => $totals,
        ];
    }

    /**
     * The day of the first cancellation, so All Time starts there; null
     * when nothing was ever cancelled.
     */
    public static function firstDay(): ?CarbonImmutable
    {
        $first = collect([
            Order::query()->where('status', OrderStatus::Cancelled)->min('cancelled_at'),
            Preorder::query()->where('status', PreorderStatus::Cancelled)->min('cancelled_at'),
        ])->filter()->min();

        return $first === null ? null : CarbonImmutable::parse($first)->startOfDay();
    }

    /**
     * @return Builder<Order>
     */
    private static function orders(CarbonImmutable $from, CarbonImmutable $to, ?string $search): Builder
    {
        return Order::query()
            ->where('orders.status', OrderStatus::Cancelled)
            ->whereBetween('orders.cancelled_at', [$from, $to])
            ->when($search, fn (Builder $query, string $text) => $query->where(fn (Builder $matches) => $matches
                ->whereLike('orders.number', "%{$text}%")
                ->orWhereHas('student', fn (Builder $buyers) => $buyers->whereLike('name', "%{$text}%")->orWhereLike('student_id', "%{$text}%"))
                ->orWhereHas('items', fn (Builder $items) => $items->whereLike('product_name', "%{$text}%"))));
    }

    /**
     * @return Builder<Preorder>
     */
    private static function preorders(CarbonImmutable $from, CarbonImmutable $to, ?string $search): Builder
    {
        return Preorder::query()
            ->where('preorders.status', PreorderStatus::Cancelled)
            ->whereBetween('preorders.cancelled_at', [$from, $to])
            ->when($search, fn (Builder $query, string $text) => $query->where(fn (Builder $matches) => $matches
                ->whereHas('student', fn (Builder $buyers) => $buyers->whereLike('name', "%{$text}%")->orWhereLike('student_id', "%{$text}%"))
                ->orWhereHas('product', fn (Builder $products) => $products->whereLike('name', "%{$text}%"))));
    }

    /**
     * @return CancelledRow
     */
    private static function orderRow(Order $order): array
    {
        return [
            'kind' => 'order',
            'id' => $order->id,
            'number' => $order->number,
            'type_label' => 'Order',
            'buyer_name' => $order->student->name,
            'buyer_id' => $order->student->student_id,
            'items_text' => $order->itemsText(),
            'pieces' => (int) $order->items->sum(fn (OrderItem $item): int => $item->quantity * $item->pieces_per_unit),
            'amount_centavos' => $order->total_centavos,
            'was_paid' => $order->paid_at !== null,
            'placed_at' => $order->created_at?->toIso8601String(),
            'cancelled_at' => $order->cancelled_at?->toIso8601String(),
            'cancelled_by' => match (true) {
                $order->expired_at !== null => 'Expired (not released in time)',
                $order->handler !== null => $order->handler->name,
                default => 'Buyer',
            },
            'reason' => $order->cancel_reason,
            'items' => $order->items->map(fn (OrderItem $item): array => [
                'name' => $item->product_name,
                'variant_label' => $item->variant_label,
                'quantity' => $item->quantity,
                'unit_name' => $item->unit_name,
                'amount_centavos' => $item->line_total_centavos,
            ])->values()->all(),
        ];
    }

    /**
     * @return CancelledRow
     */
    private static function preorderRow(Preorder $preorder): array
    {
        $variantLabel = $preorder->variant === null || $preorder->variant->choices === [] ? null : $preorder->variant->label();
        $amount = $preorder->quantity * (int) $preorder->price_centavos;

        return [
            'kind' => 'preorder',
            'id' => $preorder->id,
            'number' => null,
            'type_label' => $preorder->kind->label(),
            'buyer_name' => $preorder->student->name,
            'buyer_id' => $preorder->student->student_id,
            'items_text' => $preorder->product->name.($variantLabel === null ? '' : " ({$variantLabel})"),
            'pieces' => $preorder->quantity,
            'amount_centavos' => $amount,
            'was_paid' => false,
            'placed_at' => $preorder->created_at?->toIso8601String(),
            'cancelled_at' => $preorder->cancelled_at?->toIso8601String(),
            // Only the buyer cancels a preorder.
            'cancelled_by' => 'Buyer',
            'reason' => null,
            'items' => [[
                'name' => $preorder->product->name,
                'variant_label' => $variantLabel,
                'quantity' => $preorder->quantity,
                'unit_name' => 'Piece',
                'amount_centavos' => $amount,
            ]],
        ];
    }
}
