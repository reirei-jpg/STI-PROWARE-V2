<?php

namespace App\Services\Stock;

use App\Models\Product;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Pagination\LengthAwarePaginator;

/**
 * The products with their stock, A to Z, searchable by name or item code
 * (the product's or a size's): Stock In > Stock History and Stock
 * Adjustments (1 Dec 2026).
 *
 * @phpstan-type StockProductRow array{id: int, name: string, item_code: string|null, status: string, status_label: string, variants_count: int, stock: int, out_of_stock: int, reorder: int}
 */
final class StockProductList
{
    /**
     * @return LengthAwarePaginator<int, StockProductRow>
     */
    public static function page(?string $search, int $perPage = 20): LengthAwarePaginator
    {
        return self::query()
            ->when($search, fn (Builder $query, string $term) => $query->where(fn (Builder $matches) => $matches
                ->whereLike('name', "%{$term}%")
                ->orWhereLike('item_code', "%{$term}%")
                ->orWhereHas('variants', fn (Builder $variants) => $variants->whereLike('estore_item_code', "%{$term}%"))))
            ->orderBy('name')
            ->paginate($perPage)
            // Only the search: a window opened from a link (?product=) would
            // open again on the next page.
            ->appends(['search' => $search])
            ->through(self::row(...));
    }

    /**
     * One product's row, e.g. for the Stock History pop-up opened from a link.
     *
     * @return StockProductRow|null
     */
    public static function find(int $productId): ?array
    {
        $product = self::query()->whereKey($productId)->first();

        return $product === null ? null : self::row($product);
    }

    /**
     * @return Builder<Product>
     */
    private static function query(): Builder
    {
        return Product::query()
            ->withCount('variants')
            ->withSum('variants', 'stock_on_hand')
            ->withCount(['variants as out_of_stock_count' => fn (Builder $variants) => $variants->where('stock_on_hand', '<=', 0)])
            ->withCount(['variants as reorder_count' => fn (Builder $variants) => $variants->where('stock_on_hand', '>', 0)->whereColumn('stock_on_hand', '<=', 'reorder_point')]);
    }

    /**
     * @return StockProductRow
     */
    private static function row(Product $product): array
    {
        return [
            'id' => $product->id,
            'name' => $product->name,
            'item_code' => $product->item_code,
            'status' => $product->status->value,
            'status_label' => $product->status->label(),
            'variants_count' => (int) $product->getAttribute('variants_count'),
            'stock' => (int) $product->getAttribute('variants_sum_stock_on_hand'),
            'out_of_stock' => (int) $product->getAttribute('out_of_stock_count'),
            'reorder' => (int) $product->getAttribute('reorder_count'),
        ];
    }
}
