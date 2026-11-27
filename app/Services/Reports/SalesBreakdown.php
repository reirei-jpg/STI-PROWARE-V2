<?php

namespace App\Services\Reports;

use App\Enums\ProductCategory;
use App\Enums\ProductStatus;
use App\Enums\StockMovementType;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\StockMovement;
use Carbon\CarbonImmutable;
use Illuminate\Pagination\LengthAwarePaginator;

/**
 * Sales Reports tabs from the panel's revision D1, for the period chosen:
 *
 * - By Size, By Color, By Grade: the pieces released to buyers, what they
 *   paid, what those pieces cost and the gross profit, one row per size,
 *   color or grade level, with the products that sold most in each. Items
 *   without that option are a "No size" / "No color" row, so every table
 *   adds up to the Sales tab's total. View Details lists every sale in it.
 * - Fast & Slow Moving: every product sold in the period or in stock, Fast
 *   (10 or more pieces sold in the period) or Slow (fewer, or none).
 * - Stock Trend: pieces received, sold, given free and corrected per day (a
 *   month or less) or per week, and the stock at the end of each, for every
 *   product or one.
 *
 * @phpstan-type OptionRow array{label: string, products: int, top: string, pieces: int, price_total_centavos: int, cost_total_centavos: int|null, profit_centavos: int|null, share: float}
 * @phpstan-type MovementRow array{product_id: int, product_name: string, item_code: string|null, variants_count: int, price_from_centavos: int, price_to_centavos: int, pieces: int, stock: int, price_total_centavos: int, profit_centavos: int|null, speed: string}
 * @phpstan-type StockMovementRow array{product_id: int, product_name: string, item_code: string|null, variants_count: int, opening: int, received: int, sold: int, free: int, adjustments: int, closing: int}
 * @phpstan-type SalesTrendRow array{label: string, from: string, orders: int, pieces: int, price_total_centavos: int, cost_total_centavos: int|null, profit_centavos: int|null}
 */
final class SalesBreakdown
{
    /**
     * A product that sold this many pieces or more in the period is
     * Fast-moving; fewer (or none) is Slow-moving (user's choice, 25 Nov 2026).
     */
    public const FAST_MOVING_PIECES = 10;

    public const SPEEDS = ['all', 'fast', 'slow'];

    /** The three tabs, and the first column of each. */
    public const GROUPS = ['size' => 'Size', 'color' => 'Color', 'grade' => 'Grade Level'];

    /**
     * One table: a row per size, color or grade level ($group).
     *
     * @return array{group: string, rows: list<OptionRow>, pieces: int, price_total_centavos: int, cost_total_centavos: int|null, profit_centavos: int|null}
     */
    public static function byOption(CarbonImmutable $from, CarbonImmutable $to, string $group): array
    {
        $lines = SalesReport::soldLines($from, $to)
            ->groupBy('order_items.product_variant_id', 'order_items.product_id')
            ->select('order_items.product_variant_id', 'order_items.product_id')
            ->selectRaw('max(order_items.product_name) as product_name')
            ->selectRaw('sum((order_items.quantity - order_items.quantity_short) * order_items.pieces_per_unit) as pieces')
            ->selectRaw('sum(order_items.line_total_centavos) as price_total')
            ->selectRaw('coalesce(sum(order_items.cost_centavos), 0) as cost_total')
            ->selectRaw('coalesce(sum(case when order_items.cost_centavos is not null then order_items.line_total_centavos else 0 end), 0) as costed_price')
            ->selectRaw('coalesce(sum(case when order_items.cost_centavos is not null then 1 else 0 end), 0) as costed_lines')
            ->get();

        $labelOf = self::labeller($lines->pluck('product_variant_id')->all(), $lines->pluck('product_id')->all());
        $groups = [];

        foreach ($lines as $line) {
            $key = $labelOf($group, $line->getAttribute('product_variant_id'), $line->getAttribute('product_id'));
            $groups[$key] ??= ['pieces' => 0, 'price' => 0, 'cost' => 0, 'costed_price' => 0, 'costed_lines' => 0, 'products' => []];
            $groups[$key]['pieces'] += (int) $line->getAttribute('pieces');
            $groups[$key]['price'] += (int) $line->getAttribute('price_total');
            $groups[$key]['cost'] += (int) $line->getAttribute('cost_total');
            $groups[$key]['costed_price'] += (int) $line->getAttribute('costed_price');
            $groups[$key]['costed_lines'] += (int) $line->getAttribute('costed_lines');
            $name = (string) $line->getAttribute('product_name');
            $groups[$key]['products'][$name] = ($groups[$key]['products'][$name] ?? 0) + (int) $line->getAttribute('pieces');
        }

        $pieces = (int) $lines->sum(fn ($line): int => (int) $line->getAttribute('pieces'));
        $rows = self::rows($groups, $pieces);
        $costed = array_filter($rows, fn (array $row): bool => $row['profit_centavos'] !== null);

        return [
            'group' => $group,
            'rows' => $rows,
            'pieces' => $pieces,
            'price_total_centavos' => (int) $lines->sum(fn ($line): int => (int) $line->getAttribute('price_total')),
            'cost_total_centavos' => $costed === [] ? null : array_sum(array_column($costed, 'cost_total_centavos')),
            'profit_centavos' => $costed === [] ? null : array_sum(array_column($costed, 'profit_centavos')),
        ];
    }

    /**
     * A row's View Details: every sale in that size, color or grade level,
     * the oldest first (Date, Order #, Buyer, Item, Qty, Price, Cost, Profit).
     *
     * @return array{group: string, label: string, sales: list<array{sold_at: string, order_number: string|null, buyer: string, product_name: string, variant_label: string|null, quantity: int, unit_name: string, pieces: int, price_each_centavos: int, price_total_centavos: int, cost_total_centavos: int|null, profit_centavos: int|null}>}
     */
    public static function optionSales(CarbonImmutable $from, CarbonImmutable $to, string $group, string $label): array
    {
        $log = SalesReport::salesLog($from, $to);
        $labelOf = self::labeller(array_column($log, 'variant_id'), array_column($log, 'product_id'));

        $sales = [];

        foreach ($log as $sale) {
            if ($labelOf($group, $sale['variant_id'], $sale['product_id']) !== $label) {
                continue;
            }

            $sales[] = [
                'sold_at' => $sale['sold_at']->toIso8601String(),
                'order_number' => $sale['order_number'],
                'buyer' => $sale['buyer'],
                'product_name' => $sale['product_name'],
                'variant_label' => $sale['variant_label'],
                'quantity' => $sale['quantity'],
                'unit_name' => $sale['unit_name'],
                'pieces' => $sale['pieces'],
                'price_each_centavos' => $sale['price_each_centavos'],
                'price_total_centavos' => $sale['price_total_centavos'],
                'cost_total_centavos' => $sale['cost_total_centavos'],
                'profit_centavos' => $sale['profit_centavos'],
            ];
        }

        return ['group' => $group, 'label' => $label, 'sales' => $sales];
    }

    /**
     * Fast & Slow Moving: every product released to buyers in the period or
     * for sale with stock, its pieces sold, the stock left and Fast or Slow.
     * Fast-moving first (most sold first); Slow-moving shows the slowest
     * first. $speed keeps only one of the two. 20 a page; every row on one
     * page when $perPage is null (the CSV).
     *
     * @return array{rows: LengthAwarePaginator<int, MovementRow>, fast: int, slow: int}
     */
    public static function movement(CarbonImmutable $from, CarbonImmutable $to, string $speed, ?int $perPage = 20): array
    {
        $sold = SalesReport::soldLines($from, $to)
            ->groupBy('order_items.product_id')
            ->select('order_items.product_id')
            ->selectRaw('sum((order_items.quantity - order_items.quantity_short) * order_items.pieces_per_unit) as pieces')
            ->selectRaw('sum(order_items.line_total_centavos) as price_total')
            ->selectRaw('coalesce(sum(order_items.cost_centavos), 0) as cost_total')
            ->selectRaw('coalesce(sum(case when order_items.cost_centavos is not null then order_items.line_total_centavos else 0 end), 0) as costed_price')
            ->selectRaw('coalesce(sum(case when order_items.cost_centavos is not null then 1 else 0 end), 0) as costed_lines')
            // What a piece sold for, as on the Sales tab.
            ->selectRaw('min(order_items.unit_price_centavos / order_items.pieces_per_unit) as price_from')
            ->selectRaw('max(order_items.unit_price_centavos / order_items.pieces_per_unit) as price_to')
            ->get()
            ->keyBy('product_id');

        $products = Product::query()
            ->with('variants:id,product_id,price_centavos,stock_on_hand')
            ->where(fn ($query) => $query
                ->whereIn('id', $sold->keys())
                ->orWhere(fn ($forSale) => $forSale
                    ->whereIn('status', [ProductStatus::Available, ProductStatus::OnSale])
                    ->whereHas('variants', fn ($variants) => $variants->where('stock_on_hand', '>', 0))))
            ->get();

        $all = $products->map(function (Product $product) use ($sold): array {
            $line = $sold->get($product->id);
            $pieces = (int) $line?->getAttribute('pieces');
            // Not sold in the period: its price now (a size without its own price has the product's).
            $prices = $line !== null
                ? collect([(int) $line->getAttribute('price_from'), (int) $line->getAttribute('price_to')])
                : $product->variants->map(fn (ProductVariant $variant): int => (int) ($variant->price_centavos ?: $product->price_centavos));
            $hasCost = (int) $line?->getAttribute('costed_lines') > 0;

            return [
                'product_id' => $product->id,
                'product_name' => $product->name,
                'item_code' => $product->item_code,
                'variants_count' => $product->variants->count(),
                'price_from_centavos' => (int) ($prices->min() ?? $product->price_centavos),
                'price_to_centavos' => (int) ($prices->max() ?? $product->price_centavos),
                'pieces' => $pieces,
                'stock' => (int) $product->variants->sum('stock_on_hand'),
                'price_total_centavos' => (int) $line?->getAttribute('price_total'),
                'profit_centavos' => $hasCost ? (int) $line->getAttribute('costed_price') - (int) $line->getAttribute('cost_total') : null,
                'speed' => $pieces >= self::FAST_MOVING_PIECES ? 'fast' : 'slow',
            ];
        });

        $rows = $all
            ->filter(fn (array $row): bool => $speed === 'all' || $row['speed'] === $speed)
            ->sortBy($speed === 'slow'
                ? [['pieces', 'asc'], ['stock', 'desc'], ['product_name', 'asc']]
                : [['pieces', 'desc'], ['product_name', 'asc']])
            ->values();

        $perPage ??= max(1, $rows->count());
        $page = min(LengthAwarePaginator::resolveCurrentPage(), max(1, (int) ceil($rows->count() / $perPage)));

        return [
            'rows' => new LengthAwarePaginator($rows->forPage($page, $perPage)->values(), $rows->count(), $perPage, $page, [
                'path' => LengthAwarePaginator::resolveCurrentPath(),
                'query' => request()->query(),
            ]),
            'fast' => $all->where('speed', 'fast')->count(),
            'slow' => $all->where('speed', 'slow')->count(),
        ];
    }

    /**
     * Finds a sold item's size, color or grade level from its variant's
     * choices and its product's category.
     *
     * @param  array<int, mixed>  $variantIds
     * @param  array<int, mixed>  $productIds
     * @return \Closure(string, mixed, mixed): string
     */
    private static function labeller(array $variantIds, array $productIds): \Closure
    {
        $variants = ProductVariant::query()->whereIn('id', array_filter($variantIds))->get()->keyBy('id');
        $categories = Product::query()->whereIn('id', array_filter($productIds))->pluck('category', 'id');

        return function (string $group, mixed $variantId, mixed $productId) use ($variants, $categories): string {
            $variant = $variants->get(is_numeric($variantId) ? (int) $variantId : 0);
            $choices = collect($variant?->choices ?? [])->mapWithKeys(fn (array $choice): array => [mb_strtolower($choice['option']) => $choice['choice']]);

            return match ($group) {
                'size' => $choices->get('size') ?? 'No size',
                'color' => $choices->get('color') ?? $choices->get('colour') ?? 'No color',
                default => self::gradeOf(
                    $choices->get('program') ?? $choices->get('grade') ?? $choices->get('grade level'),
                    self::category($categories->get(is_numeric($productId) ? (int) $productId : 0)),
                ),
            };
        };
    }

    private static function category(mixed $category): ?ProductCategory
    {
        return $category instanceof ProductCategory ? $category : ProductCategory::tryFrom(is_string($category) ? $category : '');
    }

    /**
     * Grade 11 or 12 from the Program option ("Grade 11 (Senior High)"),
     * College for a program like BSIT or a Tertiary Uniform, Senior High for
     * an SHS Uniform without a grade, else Not grade-specific.
     */
    public static function gradeOf(?string $program, ?ProductCategory $category): string
    {
        if ($program !== null && preg_match('/grade\s*(\d+)/i', $program, $match)) {
            return "Grade {$match[1]}";
        }

        return match (true) {
            $program !== null && preg_match('/^bs|college|tertiary/i', $program) === 1 => 'College',
            $category === ProductCategory::TertiaryUniform => 'College',
            $category === ProductCategory::ShsUniform => 'Senior High',
            default => 'Not grade-specific',
        };
    }

    /**
     * @param  array<string, array{pieces: int, price: int, cost: int, costed_price: int, costed_lines: int, products: array<string, int>}>  $groups
     * @return list<OptionRow>
     */
    private static function rows(array $groups, int $allPieces): array
    {
        $rows = [];

        foreach ($groups as $label => $numbers) {
            arsort($numbers['products']);
            $top = array_slice($numbers['products'], 0, 3, true);
            $hasCost = $numbers['costed_lines'] > 0;

            $rows[] = [
                'label' => (string) $label,
                'products' => count($numbers['products']),
                'top' => implode(', ', array_map(fn (string $name, int $pieces): string => "{$name} {$pieces}", array_keys($top), $top)),
                'pieces' => $numbers['pieces'],
                'price_total_centavos' => $numbers['price'],
                'cost_total_centavos' => $hasCost ? $numbers['cost'] : null,
                'profit_centavos' => $hasCost ? $numbers['costed_price'] - $numbers['cost'] : null,
                'share' => $allPieces === 0 ? 0.0 : round($numbers['pieces'] * 100 / $allPieces, 1),
            ];
        }

        usort($rows, fn (array $a, array $b): int => [$b['pieces'], $a['label']] <=> [$a['pieces'], $b['label']]);

        return $rows;
    }

    /**
     * Stock Movement (Inventory Report, 27 Nov 2026): per product, the
     * pieces on the shelf at the start of the period, what came in, what was
     * sold (net of cancellations), given free, adjusted, and what was left at
     * the end, worked back from the stock now. Products that moved or still
     * have stock, by name; search by name or Item Code. 20 a page; every row
     * on one page when $perPage is null (the CSV).
     *
     * @return LengthAwarePaginator<int, StockMovementRow>
     */
    public static function stockMovement(CarbonImmutable $from, CarbonImmutable $to, ?string $search, ?int $perPage = 20): LengthAwarePaginator
    {
        $variants = self::movementByVariant($from, $to);
        $products = Product::query()
            ->with('variants:id,product_id')
            ->when($search !== null, fn ($query) => $query->where(fn ($matches) => $matches
                ->whereLike('name', "%{$search}%")
                ->orWhereLike('item_code', "%{$search}%")))
            ->orderBy('name')
            ->get(['id', 'name', 'item_code']);

        $rows = $products
            ->map(function (Product $product) use ($variants): array {
                $sum = self::emptyMovement();

                foreach ($product->variants as $variant) {
                    foreach ($variants[$variant->id] ?? [] as $key => $pieces) {
                        $sum[$key] += $pieces;
                    }
                }

                return [
                    'product_id' => $product->id,
                    'product_name' => $product->name,
                    'item_code' => $product->item_code,
                    'variants_count' => $product->variants->count(),
                    ...$sum,
                ];
            })
            ->filter(fn (array $row): bool => $row['closing'] !== 0 || $row['opening'] !== 0 || $row['received'] !== 0 || $row['sold'] !== 0 || $row['free'] !== 0 || $row['adjustments'] !== 0)
            ->values();

        $perPage ??= max(1, $rows->count());
        $page = min(LengthAwarePaginator::resolveCurrentPage(), max(1, (int) ceil($rows->count() / $perPage)));

        return new LengthAwarePaginator($rows->forPage($page, $perPage)->values(), $rows->count(), $perPage, $page, [
            'path' => LengthAwarePaginator::resolveCurrentPath(),
            'query' => request()->query(),
        ]);
    }

    /**
     * A product's View Details on Stock Movement: each size or color with the
     * same columns, and every stock entry of the period, the oldest first.
     *
     * @return array{product_id: int, product_name: string, item_code: string|null, variants: list<array{variant_id: int, label: string, opening: int, received: int, sold: int, free: int, adjustments: int, closing: int}>, entries: list<array{at: string, variant: string, type: string, pieces: int, balance_after: int, by: string|null, note: string|null}>}|null
     */
    public static function stockMovementDetails(int $productId, CarbonImmutable $from, CarbonImmutable $to): ?array
    {
        $product = Product::query()->with('variants')->find($productId);

        if ($product === null) {
            return null;
        }

        $movement = self::movementByVariant($from, $to);
        $labels = $product->variants->mapWithKeys(fn (ProductVariant $variant): array => [$variant->id => $variant->combination !== '' ? $variant->combination : 'One size']);

        $entries = StockMovement::query()
            ->with('recorder:id,name')
            ->whereIn('product_variant_id', $product->variants->pluck('id'))
            ->whereBetween('created_at', [$from, $to])
            ->orderBy('created_at')
            ->orderBy('id')
            ->get()
            ->map(fn (StockMovement $entry): array => [
                'at' => $entry->created_at?->toIso8601String() ?? '',
                'variant' => (string) ($labels[$entry->product_variant_id] ?? ''),
                'type' => $entry->type->label(),
                'pieces' => $entry->quantity,
                'balance_after' => $entry->balance_after,
                'by' => $entry->recorder?->name,
                'note' => $entry->reason?->label() ?? $entry->note,
            ]);

        return [
            'product_id' => $product->id,
            'product_name' => $product->name,
            'item_code' => $product->item_code,
            'variants' => array_values($product->variants->map(fn (ProductVariant $variant): array => [
                'variant_id' => $variant->id,
                'label' => (string) $labels[$variant->id],
                ...($movement[$variant->id] ?? self::emptyMovement()),
            ])->all()),
            'entries' => array_values($entries->all()),
        ];
    }

    /**
     * @return array{opening: int, received: int, sold: int, free: int, adjustments: int, closing: int}
     */
    private static function emptyMovement(): array
    {
        return ['opening' => 0, 'received' => 0, 'sold' => 0, 'free' => 0, 'adjustments' => 0, 'closing' => 0];
    }

    /**
     * Every size or color's movement in the period: the stock at its end is
     * today's stock less what changed after it; the stock at its start is
     * that less what changed during it.
     *
     * @return array<int, array{opening: int, received: int, sold: int, free: int, adjustments: int, closing: int}>
     */
    private static function movementByVariant(CarbonImmutable $from, CarbonImmutable $to): array
    {
        $during = StockMovement::query()
            ->whereBetween('created_at', [$from, $to])
            ->groupBy('product_variant_id', 'type')
            ->selectRaw('product_variant_id, type, sum(quantity) as pieces')
            ->get();
        $after = StockMovement::query()
            ->where('created_at', '>', $to)
            ->groupBy('product_variant_id')
            ->selectRaw('product_variant_id, sum(quantity) as pieces')
            ->pluck('pieces', 'product_variant_id');

        $rows = [];

        foreach (ProductVariant::query()->pluck('stock_on_hand', 'id') as $id => $stock) {
            $rows[$id] = [...self::emptyMovement(), 'closing' => (int) $stock - (int) ($after[$id] ?? 0)];
        }

        foreach ($during as $line) {
            $id = (int) $line->getAttribute('product_variant_id');
            $pieces = (int) $line->getAttribute('pieces');
            $rows[$id] ??= self::emptyMovement();

            match ($line->type) {
                StockMovementType::Delivery => $rows[$id]['received'] += $pieces,
                StockMovementType::FreePromo => $rows[$id]['free'] -= $pieces,
                StockMovementType::Correction => $rows[$id]['adjustments'] += $pieces,
                default => $rows[$id]['sold'] -= $pieces,
            };
        }

        foreach ($rows as $id => $row) {
            $rows[$id]['opening'] = $row['closing'] - $row['received'] + $row['sold'] + $row['free'] - $row['adjustments'];
        }

        return $rows;
    }

    /** How Sales Trend groups the period: per day, per week (from Monday) or per month. */
    public const TREND_BY = ['day', 'week', 'month'];

    /**
     * Day for a month or less, week up to three months, month beyond (This
     * Semester, This School Year, All Time).
     */
    public static function defaultTrendBy(CarbonImmutable $from, CarbonImmutable $to): string
    {
        $days = $from->diffInDays($to);

        return $days <= 31 ? 'day' : ($days <= 92 ? 'week' : 'month');
    }

    /**
     * Sales Trend (27 Nov 2026): per day, week or month of the period, the
     * orders released, the pieces, what buyers paid, what those pieces cost
     * and the gross profit; every day, week or month shown, sold or not.
     * One product, or all. The totals match the Sales Report's cards.
     *
     * @return array{by: string, rows: list<SalesTrendRow>, totals: array{orders: int, pieces: int, price_total_centavos: int, cost_total_centavos: int|null, profit_centavos: int|null}}
     */
    public static function salesTrend(CarbonImmutable $from, CarbonImmutable $to, ?int $productId, ?string $by): array
    {
        $by ??= self::defaultTrendBy($from, $to);
        $start = fn (CarbonImmutable $day): CarbonImmutable => match ($by) {
            'week' => $day->startOfWeek(),
            'month' => $day->startOfMonth(),
            default => $day->startOfDay(),
        };

        $buckets = [];

        for ($day = $start($from); $day <= $to; $day = match ($by) {
            'week' => $day->addWeek(),
            'month' => $day->addMonth(),
            default => $day->addDay(),
        }) {
            $buckets[$day->toDateString()] = ['from' => $day, 'orders' => [], 'pieces' => 0, 'price' => 0, 'cost' => 0, 'costed_price' => 0, 'costed' => false];
        }

        $lines = SalesReport::soldLines($from, $to)
            ->when($productId !== null, fn ($query) => $query->where('order_items.product_id', $productId))
            ->get(['orders.picked_up_at', 'order_items.order_id', 'order_items.quantity', 'order_items.quantity_short', 'order_items.pieces_per_unit', 'order_items.line_total_centavos', 'order_items.cost_centavos']);

        foreach ($lines as $line) {
            $key = $start(CarbonImmutable::parse((string) $line->getAttribute('picked_up_at')))->toDateString();

            if (! isset($buckets[$key])) {
                continue;
            }

            $price = (int) $line->getAttribute('line_total_centavos');
            $cost = $line->getAttribute('cost_centavos');
            $buckets[$key]['orders'][(int) $line->getAttribute('order_id')] = true;
            $buckets[$key]['pieces'] += ((int) $line->getAttribute('quantity') - (int) $line->getAttribute('quantity_short')) * (int) $line->getAttribute('pieces_per_unit');
            $buckets[$key]['price'] += $price;

            if ($cost !== null) {
                $buckets[$key]['cost'] += (int) $cost;
                $buckets[$key]['costed_price'] += $price;
                $buckets[$key]['costed'] = true;
            }
        }

        $rows = [];
        $orders = [];
        $costed = false;

        foreach ($buckets as $bucket) {
            $orders += $bucket['orders'];
            $costed = $costed || $bucket['costed'];
            $rows[] = [
                'label' => match ($by) {
                    'week' => 'Week of '.$bucket['from']->format('M j'),
                    'month' => $bucket['from']->format('F Y'),
                    default => $bucket['from']->format('M j'),
                },
                'from' => $bucket['from']->toDateString(),
                'orders' => count($bucket['orders']),
                'pieces' => $bucket['pieces'],
                'price_total_centavos' => $bucket['price'],
                'cost_total_centavos' => $bucket['costed'] ? $bucket['cost'] : null,
                'profit_centavos' => $bucket['costed'] ? $bucket['costed_price'] - $bucket['cost'] : null,
            ];
        }

        $sum = fn (string $key): int => (int) array_sum(array_column($rows, $key));

        return [
            'by' => $by,
            'rows' => $rows,
            'totals' => [
                'orders' => count($orders),
                'pieces' => $sum('pieces'),
                'price_total_centavos' => $sum('price_total_centavos'),
                'cost_total_centavos' => $costed ? $sum('cost_total_centavos') : null,
                'profit_centavos' => $costed ? $sum('profit_centavos') : null,
            ],
        ];
    }
}
