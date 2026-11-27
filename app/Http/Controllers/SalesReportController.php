<?php

namespace App\Http\Controllers;

use App\Http\Requests\SalesReportRequest;
use App\Models\Product;
use App\Services\FreeUniforms\FreeUniformScreens;
use App\Services\Reports\SalesBreakdown;
use App\Services\Reports\SalesReport;
use Illuminate\Http\RedirectResponse;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * The Specialist's Reports for a period, in two pages (27 Nov 2026): the
 * Sales Report (Sales, Top Sellers, By Size, By Color, By Grade) and the
 * Inventory Report (eStore Purchases, Stock Movement, Fast & Slow Moving,
 * Free Uniforms Issued). In full: what was spent on eStore
 * orders, what was sold by product (Cost, Price, Profit, and Head Office's
 * price now; View Details has each size or color, every sale and every
 * eStore order of it), the best sellers, what was sold below cost, what
 * free uniforms (promo) were worth, by group; and a CSV of the items sold.
 * Every piece comes in with its eStore price (Stock In, Correct stock), so
 * every sale has a Cost.
 */
class SalesReportController extends Controller
{
    /**
     * The Sales Report: what was sold, the top sellers and sales by size,
     * color and grade level.
     */
    public function index(SalesReportRequest $request): Response|RedirectResponse
    {
        return $this->report($request, 'sales');
    }

    /**
     * The Inventory Report: what was bought from the eStore, how the stock
     * moved, fast and slow moving products and free uniforms issued.
     */
    public function inventory(SalesReportRequest $request): Response|RedirectResponse
    {
        return $this->report($request, 'inventory');
    }

    /**
     * One of the two reports. A tab of the other one (an old link) opens
     * there, with the same filters.
     */
    private function report(SalesReportRequest $request, string $section): Response|RedirectResponse
    {
        $tab = $request->tab($section);

        // Fast & Slow Moving was one tab with a filter until 27 Nov 2026.
        if ($tab === 'movement') {
            return to_route('sales-reports.inventory', [...$request->except(['tab', 'speed']), 'tab' => $request->speed() === 'slow' ? 'slow' : 'fast']);
        }

        if (! in_array($tab, SalesReportRequest::SECTIONS[$section], true)) {
            return to_route($section === 'sales' ? 'sales-reports.inventory' : 'sales-reports.index', $request->query());
        }

        [$from, $to] = $request->range();

        return Inertia::render('sales-reports/index', [
            'section' => $section,
            'summary' => SalesReport::summary($from, $to),
            // Not Received: only the orders closed short.
            'spent' => $tab === 'spent' ? SalesReport::spent($from, $to, $request->input('only') === 'short') : null,
            'sold' => $tab === 'sold' ? SalesReport::soldProducts($from, $to, $request->search(), $request->onlyBelowCost()) : null,
            'best' => $tab === 'best' ? SalesReport::bestSellers($from, $to) : null,
            'free' => $tab === 'free' ? SalesReport::free($from, $to) : null,
            // Panel revision D1: sales by size, color and grade level, fast and slow moving, and the stock trend.
            'options' => array_key_exists($tab, SalesBreakdown::GROUPS) ? SalesBreakdown::byOption($from, $to, $tab) : null,
            // Every sale in one size, color or grade level, for its View Details pop-up.
            'option_details' => Inertia::optional(fn (): ?array => $request->filled('option') && array_key_exists($tab, SalesBreakdown::GROUPS) ? SalesBreakdown::optionSales($from, $to, $tab, $request->string('option')->toString()) : null),
            // Fast-Moving Items and Slow-Moving Items, each its own tab (27 Nov 2026).
            'movement' => in_array($tab, ['fast', 'slow'], true) ? SalesBreakdown::movement($from, $to, $tab) : null,
            // Stock Movement per product (27 Nov 2026); View Details has each size or color and every entry.
            'stock_movement' => $tab === 'trend' ? SalesBreakdown::stockMovement($from, $to, $request->search()) : null,
            'stock_details' => Inertia::optional(fn (): ?array => $request->filled('stock') ? SalesBreakdown::stockMovementDetails($request->integer('stock'), $from, $to) : null),
            // Sales Trend (27 Nov 2026): sales per day, week or month, one product or all.
            'sales_trend' => $tab === 'sales_trend' ? SalesBreakdown::salesTrend($from, $to, $request->integer('product') ?: null, $request->trendBy()) : null,
            'trend_products' => $tab === 'sales_trend' ? Product::query()->orderBy('name')->get(['id', 'name'])->map(fn (Product $product): array => ['id' => $product->id, 'name' => $product->name])->all() : null,
            // A product's sizes and colors and its eStore orders, for its View Details pop-up.
            'sold_details' => Inertia::optional(fn (): ?array => $request->filled('details') ? SalesReport::soldDetails($request->integer('details'), $from, $to) : null),
            // A group's students and pieces, for its View Details pop-up.
            'free_group' => Inertia::optional(fn (): ?array => $request->filled('free_group') ? FreeUniformScreens::details($request->integer('free_group')) : null),
            'filters' => [
                'tab' => $tab,
                'period' => $request->period(),
                'date_from' => $from->toDateString(),
                'date_to' => $to->toDateString(),
                'search' => $request->search(),
                'only' => in_array($request->input('only'), ['below_cost', 'short'], true) ? $request->input('only') : null,
                'product' => $request->integer('product') ?: null,
                'speed' => $request->speed(),
                'by' => $request->trendBy(),
            ],
        ]);
    }

    /**
     * The period's sales as a CSV file for Excel, like a report card: a
     * title with the period, every sale (one row per item of a released
     * order) with its date, in the order they happened (morning first), a TOTAL
     * row, and the summary at the bottom (sales, cost, profit, and the
     * eStore purchases of the same period).
     */
    public function export(SalesReportRequest $request): StreamedResponse
    {
        [$from, $to] = $request->range();
        $sales = SalesReport::salesLog($from, $to);
        $summary = SalesReport::summary($from, $to);
        $peso = fn (?int $centavos): string => $centavos === null ? '' : number_format($centavos / 100, 2, '.', '');

        return response()->streamDownload(function () use ($sales, $summary, $from, $to, $peso): void {
            $file = fopen('php://output', 'w');

            if ($file === false) {
                return;
            }

            $row = fn (array $cells) => fputcsv($file, $cells, escape: '');

            // Lets Excel read the file as UTF-8 (₱, ñ).
            fwrite($file, "\xEF\xBB\xBF");
            $row(['STI PROWARE Sales Report']);
            $row(['Period', $from->format('M j, Y').' to '.$to->format('M j, Y')]);
            $row([]);
            $row(['Date', 'Order #', 'Buyer', 'Item', 'Size / Color', 'Unit', 'Quantity Sold', 'Pieces', 'Price Each (PHP)', 'Lower Price Because', 'Total Price (PHP)', 'Total Cost (PHP)', 'Profit (PHP)']);

            foreach ($sales as $sale) {
                $row([
                    $sale['sold_at']->format('M j, Y'),
                    $sale['order_number'] ?? '',
                    $sale['buyer'],
                    $sale['set_name'] ? "{$sale['product_name']} ({$sale['set_name']})" : $sale['product_name'],
                    $sale['variant_label'] ?? '',
                    $sale['unit_name'],
                    $sale['quantity'],
                    $sale['pieces'],
                    $peso($sale['price_each_centavos']),
                    $sale['lower_price_label'] ?? '',
                    $peso($sale['price_total_centavos']),
                    $peso($sale['cost_total_centavos']),
                    $peso($sale['profit_centavos']),
                ]);
            }

            $costed = array_filter($sales, fn (array $sale): bool => $sale['cost_total_centavos'] !== null);
            $row([
                'TOTAL', '', '', '', '', '',
                array_sum(array_column($sales, 'quantity')),
                array_sum(array_column($sales, 'pieces')),
                '', '',
                $peso(array_sum(array_column($sales, 'price_total_centavos'))),
                $peso(array_sum(array_column($costed, 'cost_total_centavos'))),
                $peso(array_sum(array_column($costed, 'profit_centavos'))),
            ]);

            // The summary reads like a report card: three groups, amounts in pesos.
            $money = fn (int $centavos): string => ($centavos < 0 ? '-₱' : '₱').number_format(abs($centavos) / 100, 2);
            $row([]);
            $row([]);
            $row(['SUMMARY', $from->format('M j, Y').' to '.$to->format('M j, Y')]);
            $row([]);
            $row(['Sales']);
            $row(['Orders released', $summary['orders']]);
            $row(['Pieces sold', $summary['pieces']]);
            $row(['Total sales', $money($summary['price_centavos'])]);
            $row([]);
            $row(['Profit']);
            $row(['Cost of the items sold', $money($summary['cost_centavos'])]);
            $row(['Gross profit', $money($summary['profit_centavos'])]);
            if ($summary['below_cost_loss_centavos'] > 0) {
                $row(['Loss on below-cost sales', $money($summary['below_cost_loss_centavos'])]);
            }
            $row([]);
            $row(['Purchases']);
            $row(['Total purchases', $money($summary['spent_centavos'])]);
            if ($summary['not_arrived_centavos'] > 0) {
                $row(['Not received (not included)', $money($summary['not_arrived_centavos'])]);
            }
            $row(['Sales minus purchases', $money($summary['price_centavos'] - $summary['spent_centavos'])]);
            fclose($file);
        }, "sales-{$from->toDateString()}-to-{$to->toDateString()}.csv", ['Content-Type' => 'text/csv; charset=UTF-8']);
    }

    /**
     * By Size, By Color or By Grade (?tab=) as a CSV file for Excel: the
     * table on the screen, with its TOTAL row.
     */
    public function exportOptions(SalesReportRequest $request): StreamedResponse
    {
        [$from, $to] = $request->range();
        $group = array_key_exists($request->tab(), SalesBreakdown::GROUPS) ? $request->tab() : 'size';
        $title = SalesBreakdown::GROUPS[$group];
        $data = SalesBreakdown::byOption($from, $to, $group);
        $money = fn (?int $centavos): string => $centavos === null ? '' : self::peso($centavos);

        return $this->csv('sales-by-'.strtolower(strtok($title, ' '))."-{$from->toDateString()}-to-{$to->toDateString()}.csv", function (\Closure $row) use ($data, $from, $to, $title, $money): void {
            $row(["STI PROWARE Sales by {$title}"]);
            $row(['Period', $from->format('M j, Y').' to '.$to->format('M j, Y')]);
            $row([]);
            $row([$title, 'Products', 'Top Products', 'Qty Sold (pcs)', 'Total Sales (PHP)', 'Total Cost (PHP)', 'Gross Profit (PHP)', 'Share (%)']);

            foreach ($data['rows'] as $line) {
                $row([$line['label'], $line['products'], $line['top'], $line['pieces'], $money($line['price_total_centavos']), $money($line['cost_total_centavos']), $money($line['profit_centavos']), $line['share']]);
            }

            $row(['TOTAL', '', '', $data['pieces'], $money($data['price_total_centavos']), $money($data['cost_total_centavos']), $money($data['profit_centavos']), $data['pieces'] === 0 ? 0 : 100]);
        });
    }

    /**
     * Fast-Moving Items or Slow-Moving Items as a CSV file for Excel: every
     * product of that tab (all pages).
     */
    public function exportMovement(SalesReportRequest $request): StreamedResponse
    {
        [$from, $to] = $request->range();
        // Fast-Moving Items or Slow-Moving Items (?tab=), as on the screen.
        $speed = $request->input('tab') === 'slow' ? 'slow' : 'fast';
        $rows = SalesBreakdown::movement($from, $to, $speed, perPage: null)['rows'];
        $title = $speed === 'fast' ? 'Fast-Moving Items' : 'Slow-Moving Items';

        return $this->csv(strtolower(str_replace(' ', '-', $title))."-{$from->toDateString()}-to-{$to->toDateString()}.csv", function (\Closure $row) use ($rows, $from, $to, $title): void {
            $row(["STI PROWARE {$title}"]);
            $row(['Period', $from->format('M j, Y').' to '.$to->format('M j, Y')]);
            $row([]);
            $row(['Product', 'Item Code', 'Selling Price (PHP)', 'Qty Sold (pcs)', 'Stock on Hand (pcs)', 'Total Sales (PHP)', 'Gross Profit (PHP)']);

            foreach ($rows as $line) {
                $price = $line['price_from_centavos'] === $line['price_to_centavos'] ? self::peso($line['price_from_centavos']) : self::peso($line['price_from_centavos']).' - '.self::peso($line['price_to_centavos']);
                $row([$line['product_name'], $line['item_code'] ?? '', $price, $line['pieces'], $line['stock'], self::peso($line['price_total_centavos']), $line['profit_centavos'] === null ? '' : self::peso($line['profit_centavos'])]);
            }
        });
    }

    /**
     * Sales Trend as a CSV file for Excel: one row per day, week or month,
     * and the TOTAL.
     */
    public function exportSalesTrend(SalesReportRequest $request): StreamedResponse
    {
        [$from, $to] = $request->range();
        $productId = $request->integer('product') ?: null;
        $trend = SalesBreakdown::salesTrend($from, $to, $productId, $request->trendBy());
        $product = $productId === null ? 'All products' : (string) Product::query()->whereKey($productId)->value('name');
        $money = fn (?int $centavos): string => $centavos === null ? '' : self::peso($centavos);

        return $this->csv("sales-trend-{$from->toDateString()}-to-{$to->toDateString()}.csv", function (\Closure $row) use ($trend, $from, $to, $product, $money): void {
            $row(['STI PROWARE Sales Trend']);
            $row(['Period', $from->format('M j, Y').' to '.$to->format('M j, Y')]);
            $row(['Product', $product]);
            $row([]);
            $row([['day' => 'Day', 'week' => 'Week', 'month' => 'Month'][$trend['by']], 'Orders', 'Pieces Sold', 'Total Sales (PHP)', 'Total Cost (PHP)', 'Gross Profit (PHP)']);

            // As on the screen: only the days (weeks, months) with sales.
            foreach (array_filter($trend['rows'], fn (array $line): bool => $line['orders'] > 0) as $line) {
                $row([$line['label'], $line['orders'], $line['pieces'], $money($line['price_total_centavos']), $money($line['cost_total_centavos']), $money($line['profit_centavos'])]);
            }

            $totals = $trend['totals'];
            $row(['TOTAL', $totals['orders'], $totals['pieces'], $money($totals['price_total_centavos']), $money($totals['cost_total_centavos']), $money($totals['profit_centavos'])]);
        });
    }

    /**
     * Stock Movement as a CSV file for Excel: one row per product (all
     * pages), as on the screen.
     */
    public function exportTrend(SalesReportRequest $request): StreamedResponse
    {
        [$from, $to] = $request->range();
        $rows = SalesBreakdown::stockMovement($from, $to, $request->search(), perPage: null);

        return $this->csv("stock-movement-{$from->toDateString()}-to-{$to->toDateString()}.csv", function (\Closure $row) use ($rows, $from, $to): void {
            $row(['STI PROWARE Stock Movement']);
            $row(['Period', $from->format('M j, Y').' to '.$to->format('M j, Y')]);
            $row([]);
            $row(['Product', 'Item Code', 'Opening Stock', 'Received', 'Sold', 'Issued Free', 'Adjustments', 'Closing Stock']);

            foreach ($rows as $line) {
                $row([$line['product_name'], $line['item_code'] ?? '', $line['opening'], $line['received'], $line['sold'], $line['free'], $line['adjustments'], $line['closing']]);
            }
        });
    }

    /**
     * @param  \Closure(\Closure(list<string|int|float>): void): void  $write
     */
    private function csv(string $name, \Closure $write): StreamedResponse
    {
        return response()->streamDownload(function () use ($write): void {
            $file = fopen('php://output', 'w');

            if ($file === false) {
                return;
            }

            // Lets Excel read the file as UTF-8 (₱, ñ).
            fwrite($file, "\xEF\xBB\xBF");
            $write(fn (array $cells) => fputcsv($file, $cells, escape: ''));
            fclose($file);
        }, $name, ['Content-Type' => 'text/csv; charset=UTF-8']);
    }

    private static function peso(int $centavos): string
    {
        return number_format($centavos / 100, 2, '.', '');
    }
}
