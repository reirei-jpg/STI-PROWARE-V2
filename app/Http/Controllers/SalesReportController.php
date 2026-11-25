<?php

namespace App\Http\Controllers;

use App\Http\Requests\SalesReportRequest;
use App\Models\Product;
use App\Services\FreeUniforms\FreeUniformScreens;
use App\Services\Reports\SalesBreakdown;
use App\Services\Reports\SalesReport;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * The Specialist's Sales Reports for a period: what was spent on eStore
 * orders, what was sold by product (Cost, Price, Profit, and Head Office's
 * price now; View Details has each size or color, every sale and every
 * eStore order of it), the best sellers, what was sold below cost, what
 * free uniforms (promo) were worth, by group; and a CSV of the items sold.
 * Every piece comes in with its eStore price (Stock In, Correct stock), so
 * every sale has a Cost.
 */
class SalesReportController extends Controller
{
    public function index(SalesReportRequest $request): Response
    {
        [$from, $to] = $request->range();
        $tab = $request->tab();

        return Inertia::render('sales-reports/index', [
            'summary' => SalesReport::summary($from, $to),
            'spent' => $tab === 'spent' ? SalesReport::spent($from, $to) : null,
            'sold' => $tab === 'sold' ? SalesReport::soldProducts($from, $to, $request->search(), $request->onlyBelowCost()) : null,
            'best' => $tab === 'best' ? SalesReport::bestSellers($from, $to) : null,
            'free' => $tab === 'free' ? SalesReport::free($from, $to) : null,
            // Panel revision D1: sales by size, color and grade level, and the stock trend.
            'options' => $tab === 'options' ? SalesBreakdown::byOption($from, $to, $request->speed()) : null,
            'trend' => $tab === 'trend' ? SalesBreakdown::stockTrend($from, $to, $request->integer('product') ?: null) : null,
            'trend_products' => $tab === 'trend' ? Product::query()->orderBy('name')->get(['id', 'name'])->map(fn (Product $product): array => ['id' => $product->id, 'name' => $product->name])->all() : null,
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
                'only' => $request->onlyBelowCost() ? 'below_cost' : null,
                'product' => $request->integer('product') ?: null,
                'speed' => $request->speed(),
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
     * By Size, Color, Grade as a CSV file for Excel: the three tables of the
     * screen, one under the other, for the period and products shown.
     */
    public function exportOptions(SalesReportRequest $request): StreamedResponse
    {
        [$from, $to] = $request->range();
        $speed = $request->speed();
        $data = SalesBreakdown::byOption($from, $to, $speed);
        $shown = ['all' => 'All products', 'fast' => 'Fast-moving products', 'slow' => 'Slow-moving products'][$speed];

        return $this->csv("sales-by-size-color-grade-{$from->toDateString()}-to-{$to->toDateString()}.csv", function (\Closure $row) use ($data, $from, $to, $shown): void {
            $row(['STI PROWARE Sales by Size, Color and Grade Level']);
            $row(['Period', $from->format('M j, Y').' to '.$to->format('M j, Y')]);
            $row(['Products', $shown]);

            foreach (['size' => 'Size', 'color' => 'Color', 'grade' => 'Grade Level'] as $group => $title) {
                $row([]);
                $row([$title, 'Pieces Sold', 'Sales (PHP)', 'Share (%)', 'Top Products']);

                foreach ($data[$group] as $line) {
                    $row([$line['label'], $line['pieces'], self::peso($line['price_total_centavos']), $line['share'], $line['top']]);
                }

                $row(['TOTAL', $data['pieces'], self::peso($data['price_total_centavos']), $data['pieces'] === 0 ? 0 : 100, '']);
            }
        });
    }

    /**
     * Stock Trend as a CSV file for Excel: one row per day or week, for the
     * product shown or every product.
     */
    public function exportTrend(SalesReportRequest $request): StreamedResponse
    {
        [$from, $to] = $request->range();
        $productId = $request->integer('product') ?: null;
        $trend = SalesBreakdown::stockTrend($from, $to, $productId);
        $product = $productId === null ? 'All products' : (string) Product::query()->whereKey($productId)->value('name');

        return $this->csv("stock-trend-{$from->toDateString()}-to-{$to->toDateString()}.csv", function (\Closure $row) use ($trend, $from, $to, $product): void {
            $row(['STI PROWARE Stock Trend']);
            $row(['Period', $from->format('M j, Y').' to '.$to->format('M j, Y')]);
            $row(['Product', $product]);
            $row([]);
            $row([$trend['by'] === 'day' ? 'Day' : 'Week', 'Received', 'Sold', 'Given Free', 'Corrections', 'Stock at the End']);

            foreach ($trend['rows'] as $line) {
                $row([$line['label'], $line['received'], $line['sold'], $line['free'], $line['corrections'], $line['stock_at_end']]);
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
