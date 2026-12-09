<?php

namespace App\Services\Storefront;

use App\Enums\ProductStatus;
use App\Enums\StockMovementType;
use App\Enums\StoreType;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\StockMovement;
use App\Services\Reports\SalesReport;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Support\Facades\Cache;

/**
 * The storefront's three sections, for the website and the phone app:
 *
 * - Coming Soon: Preorder products; one whose stock arrives leaves at once.
 * - On Sale: On Sale products that have stock, the soonest-ending first.
 * - All Merchandise: Available and On Sale products that were ever
 *   received: NEW ones (stock arrived in the last 3 days, newest first),
 *   then those on sale (soonest-ending first), then the rest newest first,
 *   sold-out ones last. Products never received stay hidden, and Draft
 *   products are never shown.
 *
 * The search covers every section: only products whose name matches show.
 * The store pop-up (spotlight) ignores it.
 */
final class StorefrontFeed
{
    public const RELATIONS = ['mainPhoto', 'packs', 'variants'];

    /** How long a size that came back stays in the store pop-up. */
    public const BACK_IN_STOCK_DAYS = 7;

    /** The most products the store pop-up shows. */
    public const SPOTLIGHT_LIMIT = 10;

    /** The most products in a section opened on its own (View all). */
    public const VIEW_ALL_LIMIT = 200;

    /** The banner's cards, and how far back their best sellers are counted. */
    public const DECK_LIMIT = 10;

    public const DECK_DAYS = 90;

    /** How long a product is NEW after its stock first arrived. */
    public const NEW_DAYS = 3;

    /** It has a size or color students can buy now. */
    private const IN_STOCK_SQL = 'exists (select 1 from product_variants where product_variants.product_id = products.id and product_variants.stock_on_hand > product_variants.held_pieces and product_variants.status <> \'draft\')';

    /**
     * @return list<array<string, mixed>>
     */
    public static function comingSoon(?string $search = null, int $limit = 20): array
    {
        return array_values(Product::query()
            ->where('status', ProductStatus::Preorder)
            // Those still taking preorders first.
            ->orderByRaw('case when preorders_close_on is null or preorders_close_on >= ? then 0 else 1 end', [now()->toDateString()])
            ->when($search, fn (Builder $query, string $name) => self::whereNameHas($query, $name))
            ->with(self::RELATIONS)
            ->latest('created_at')
            ->latest('id')
            ->limit($limit)
            ->get()
            ->map(StorefrontProduct::tile(...))
            ->all());
    }

    /**
     * @return list<array<string, mixed>>
     */
    public static function onSale(?string $search = null, int $limit = 20): array
    {
        return array_values(Product::query()
            ->where('status', ProductStatus::OnSale)
            ->where(fn (Builder $sales) => $sales->whereNull('sale_ends_at')->orWhere('sale_ends_at', '>', now()))
            ->whereHas('variants', fn (Builder $variants) => $variants->whereRaw(ProductVariant::FREE_TO_SELL_SQL.' > 0')->where('product_variants.status', '!=', ProductStatus::Draft))
            ->when($search, fn (Builder $query, string $name) => self::whereNameHas($query, $name))
            ->with(self::RELATIONS)
            ->orderBy('sale_ends_at')
            ->latest('id')
            ->limit($limit)
            ->get()
            ->map(StorefrontProduct::tile(...))
            ->all());
    }

    /**
     * The store pop-up, shown once per visit like an ad: products with a
     * size that was sold out and came back with a delivery in the last
     * BACK_IN_STOCK_DAYS days (newest first, with those sizes), then what is
     * on sale. Each product shows once, and only while it can be bought.
     *
     * @return list<array{reason: 'back_in_stock'|'on_sale', back_in_stock: list<string>, product: array<string, mixed>}>
     */
    public static function spotlight(): array
    {
        // A delivery that found the shelf empty (nothing was left before it
        // came in) for a size that had stock before: not its first arrival.
        $restocks = StockMovement::query()
            ->where('stock_movements.type', StockMovementType::Delivery)
            ->where('stock_movements.created_at', '>=', now()->subDays(self::BACK_IN_STOCK_DAYS))
            ->whereColumn('stock_movements.balance_after', '<=', 'stock_movements.quantity')
            ->whereExists(fn (QueryBuilder $earlier) => $earlier->from('stock_movements as earlier')
                ->whereColumn('earlier.product_variant_id', 'stock_movements.product_variant_id')
                ->whereColumn('earlier.id', '<', 'stock_movements.id')
                ->where('earlier.balance_after', '>', 0))
            ->join('product_variants', 'product_variants.id', '=', 'stock_movements.product_variant_id')
            ->latest('stock_movements.id')
            ->get(['stock_movements.product_variant_id', 'product_variants.product_id']);

        $products = Product::query()
            ->whereIn('id', $restocks->pluck('product_id')->unique())
            ->whereIn('status', [ProductStatus::Available, ProductStatus::OnSale])
            ->with(self::RELATIONS)
            ->get()
            ->keyBy('id');

        $items = [];

        foreach ($restocks->groupBy('product_id') as $productId => $movements) {
            $product = $products->get($productId);
            $restockedIds = $movements->pluck('product_variant_id')->all();
            $backNow = $product?->variants->filter(
                fn (ProductVariant $variant): bool => in_array($variant->id, $restockedIds, true) && $variant->freeToSell() > 0,
            );

            if ($product === null || $backNow->isEmpty()) {
                continue;
            }

            $items[$product->id] = [
                'reason' => 'back_in_stock',
                'back_in_stock' => array_values($backNow->filter(fn (ProductVariant $variant): bool => $variant->choices !== [])
                    ->map(fn (ProductVariant $variant): string => $variant->label())
                    ->all()),
                'product' => StorefrontProduct::tile($product),
            ];
        }

        foreach (self::onSale() as $tile) {
            $items[$tile['id']] ??= ['reason' => 'on_sale', 'back_in_stock' => [], 'product' => $tile];
        }

        return array_slice(array_values($items), 0, self::SPOTLIGHT_LIMIT);
    }

    /**
     * The website's sale pop-up (9 Dec 2026): how many items are on sale, how
     * much is off (the most, when it differs), when the first sale ends, and
     * the cards it shows. Null when nothing is on sale.
     *
     * @return array{items: int, percent: int|null, same_percent: bool, ends_at: string|null, same_end: bool, products: list<array<string, mixed>>}|null
     */
    public static function salePopup(): ?array
    {
        $tiles = collect(self::onSale(null, self::VIEW_ALL_LIMIT));

        if ($tiles->isEmpty()) {
            return null;
        }

        $percents = $tiles->map(function (array $tile): int {
            $pack = collect($tile['price']['packs'])->firstWhere('sale_price_centavos', '!==', null);
            [$normal, $sale] = $tile['price']['piece_centavos'] !== null
                ? [$tile['price']['piece_centavos'], $tile['price']['sale_centavos']]
                : [$pack['price_centavos'] ?? null, $pack['sale_price_centavos'] ?? null];

            return $normal > 0 && $sale !== null ? max(0, (int) round((1 - $sale / $normal) * 100)) : 0;
        });
        $ends = $tiles->pluck('sale_ends_at');

        return [
            'items' => $tiles->count(),
            'percent' => $percents->max() ?: null,
            'same_percent' => $percents->unique()->count() === 1 && ! $tiles->contains(fn (array $tile): bool => $tile['price']['piece_from']),
            // The soonest end; sales without one come last.
            'ends_at' => $ends->filter()->sort()->first(),
            'same_end' => $ends->unique()->count() === 1,
            'products' => $tiles->sortBy(fn (array $tile): int => $tile['photo_url'] === null ? 1 : 0)->take(self::SPOTLIGHT_LIMIT)->values()->all(),
        ];
    }

    /**
     * The live tags on the store menu (10 Dec 2026): how much is off in On
     * Sale ("20% OFF", or the most when it differs), and when the first
     * preorder closes ("11 days"). Worked out again every minute.
     *
     * @return array{sale_percent: int|null, sale_up_to: bool, on_sale: bool, preorders_open: bool, preorders_close_on: string|null}
     */
    public static function menuTags(): array
    {
        return Cache::remember('storefront.menu-tags', now()->addMinute(), function (): array {
            $sale = self::salePopup();
            $open = collect(self::comingSoon(null, self::VIEW_ALL_LIMIT))->where('accepts_preorders', true);

            return [
                'sale_percent' => $sale['percent'] ?? null,
                'sale_up_to' => $sale !== null && ! $sale['same_percent'],
                'on_sale' => $sale !== null,
                'preorders_open' => $open->isNotEmpty(),
                // The soonest close; a preorder without a close date has no countdown.
                'preorders_close_on' => $open->pluck('preorders_close_on')->filter()->sort()->first(),
            ];
        });
    }

    /**
     * The fanned cards on the website's banner, changing by themselves: what
     * sold the most in the last DECK_DAYS days, then the rest of All
     * Merchandise; each with a photo and pieces to buy. The best sellers are
     * worked out again every 10 minutes.
     *
     * @return list<array<string, mixed>>
     */
    public static function deck(): array
    {
        $bestSellers = Cache::remember('storefront.best-sellers', now()->addMinutes(10), fn (): array => SalesReport::bestSellers(CarbonImmutable::now()->subDays(self::DECK_DAYS), CarbonImmutable::now(), self::DECK_LIMIT * 2, 'deck_page')
            ->getCollection()->pluck('product_id')->filter()->values()->all());
        $sellable = fn (): Builder => self::merchandise(null, 'in_stock')->whereHas('mainPhoto');

        $top = $sellable()->whereIn('products.id', $bestSellers)->get()
            ->sortBy(fn (Product $product): int => (int) array_search($product->id, $bestSellers, true))
            ->take(self::DECK_LIMIT);
        $rest = $sellable()->whereNotIn('products.id', $top->modelKeys())->limit(self::DECK_LIMIT - $top->count())->get();

        return array_values($top->concat($rest)->map(StorefrontProduct::tile(...))->all());
    }

    /**
     * All Merchandise, to paginate, optionally by name (the search of every
     * section, and $find, typed at All Merchandise), in stock / sold out, and type.
     *
     * @param  'in_stock'|'sold_out'|null  $show
     * @return Builder<Product>
     */
    public static function merchandise(?string $search, ?string $show, ?string $find = null, ?StoreType $type = null): Builder
    {
        $now = now();

        return Product::query()
            ->whereIn('status', [ProductStatus::Available, ProductStatus::OnSale])
            ->whereHas('variants.stockMovements')
            ->with(self::RELATIONS)
            ->when($search, fn (Builder $query, string $name) => self::whereNameHas($query, $name))
            ->when($find, fn (Builder $query, string $name) => self::whereNameHas($query, $name))
            ->when($type, fn (Builder $query, StoreType $chosen) => $query->where('store_type', $chosen))
            ->when($show === 'in_stock', fn (Builder $query) => $query->whereHas('variants', fn (Builder $variants) => $variants->whereRaw(ProductVariant::FREE_TO_SELL_SQL.' > 0')->where('product_variants.status', '!=', ProductStatus::Draft)))
            ->when($show === 'sold_out', fn (Builder $query) => $query->whereDoesntHave('variants', fn (Builder $variants) => $variants->whereRaw(ProductVariant::FREE_TO_SELL_SQL.' > 0')->where('product_variants.status', '!=', ProductStatus::Draft)))
            // NEW, then on sale, then the rest; sold out last.
            ->orderByRaw('case when not '.self::IN_STOCK_SQL.' then 3 when new_until > ? then 0 when status = ? and (sale_ends_at is null or sale_ends_at > ?) then 1 else 2 end', [$now, ProductStatus::OnSale->value, $now])
            ->orderByRaw('case when new_until > ? then new_until end desc', [$now])
            ->orderByRaw('case when status = ? then sale_ends_at end', [ProductStatus::OnSale->value])
            ->latest('created_at')
            ->latest('id');
    }

    /**
     * Products whose name has the search in it, any case; "%" and "_" are
     * searched as typed, not as "anything".
     *
     * @param  Builder<Product>  $query
     * @return Builder<Product>
     */
    private static function whereNameHas(Builder $query, string $name): Builder
    {
        $pattern = '%'.str_replace(['!', '%', '_'], ['!!', '!%', '!_'], mb_strtolower($name)).'%';

        return $query->whereRaw("lower(products.name) like ? escape '!'", [$pattern]);
    }
}
