<?php

namespace App\Services\Stock;

use App\Enums\ProductStatus;
use App\Models\ProductVariant;
use App\Services\Preorders\BackOrders;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Pagination\LengthAwarePaginator;

/**
 * Sales Reports > Reorder Products: every size or color of a product for
 * sale whose pieces free to sell are at or below its Reorder Point, with
 * its status (Out of stock, Reorder now, On order) and the suggested eStore
 * order (ReorderPoints). Out of stock first, then Reorder now, then On
 * order; in each, the furthest below the Reorder Point first.
 *
 * @phpstan-import-type ReorderView from ReorderPoints
 *
 * @phpstan-type ReorderRow array{variant_id: int, product_id: int, product_name: string, variant_label: string|null, item_code: string|null, sent_by: string|null, stock_on_hand: int, held_pieces: int, free_to_sell: int, reorder: ReorderView}
 */
final class ReorderList
{
    /** The status filter buttons, in order. */
    public const STATUSES = ['out_of_stock', 'reorder', 'on_order'];

    public const PER_PAGE = 20;

    /**
     * The rows for one status (or all), with how many have each status.
     *
     * @return array{rows: LengthAwarePaginator<int, ReorderRow>, counts: array{all: int, out_of_stock: int, reorder: int, on_order: int}}
     */
    public static function page(?string $status, ?string $search, int $page = 1, ?int $perPage = null): array
    {
        $variants = ProductVariant::query()
            ->atReorderPoint()
            ->whereHas('product', fn (Builder $products) => $products->whereIn('status', [ProductStatus::Available, ProductStatus::OnSale]))
            ->when($search, fn (Builder $query, string $name) => $query->where(fn (Builder $matches) => $matches
                ->whereHas('product', fn (Builder $products) => $products->whereLike('name', "%{$name}%"))
                ->orWhereLike('estore_item_code', "%{$name}%")))
            ->with(['product', 'estorePack'])
            ->get();

        $onOrder = ReorderPoints::onOrder($variants);
        $backOrdered = BackOrders::pendingPieces($variants);

        $rows = $variants
            ->map(fn (ProductVariant $variant): ?array => self::row($variant, $onOrder[$variant->id] ?? 0, $backOrdered[$variant->id] ?? 0))
            ->filter()
            // Out of stock, then Reorder now, then On order; in each, the furthest below the Reorder Point, then by name.
            ->sortBy([
                fn (array $a, array $b): int => array_search($a['reorder']['status'], self::STATUSES, true) <=> array_search($b['reorder']['status'], self::STATUSES, true),
                fn (array $a, array $b): int => ($a['free_to_sell'] - $a['reorder']['reorder_point']) <=> ($b['free_to_sell'] - $b['reorder']['reorder_point']),
                fn (array $a, array $b): int => [$a['product_name'], $a['variant_label']] <=> [$b['product_name'], $b['variant_label']],
            ])
            ->values();

        $counts = ['all' => $rows->count()];

        foreach (self::STATUSES as $each) {
            $counts[$each] = $rows->where('reorder.status', $each)->count();
        }

        $shown = $status === null ? $rows : $rows->where('reorder.status', $status)->values();
        // Every row on one page for the CSV.
        $perPage ??= self::PER_PAGE;

        return [
            'rows' => new LengthAwarePaginator(
                $shown->forPage($page, $perPage)->values(),
                $shown->count(),
                max(1, $perPage),
                $page,
                ['path' => LengthAwarePaginator::resolveCurrentPath(), 'query' => request()->query()],
            ),
            'counts' => $counts,
        ];
    }

    /**
     * @return ReorderRow|null
     */
    private static function row(ProductVariant $variant, int $onOrder, int $backOrdered): ?array
    {
        $reorder = ReorderPoints::view($variant, $onOrder, $backOrdered);

        // Not watched (a Draft), or back above its Reorder Point.
        if ($reorder === null || $reorder['status'] === 'ok') {
            return null;
        }

        return [
            'variant_id' => $variant->id,
            'product_id' => $variant->product_id,
            'product_name' => $variant->product->name,
            'variant_label' => $variant->choices === [] ? null : $variant->label(),
            'item_code' => $variant->estore_item_code,
            'sent_by' => $variant->estorePack?->label(),
            'stock_on_hand' => $variant->stock_on_hand,
            'held_pieces' => $variant->held_pieces + $variant->preorder_held_pieces,
            'free_to_sell' => $variant->freeToSell(),
            'reorder' => $reorder,
        ];
    }
}
