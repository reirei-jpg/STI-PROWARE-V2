<?php

namespace App\Http\Controllers;

use App\Http\Requests\FilterStockMovementsRequest;
use App\Services\Stock\StockMovementLog;
use Carbon\CarbonImmutable;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Products > Stock Movements (1 Dec 2026): every stock entry in the period,
 * one line each, with the four kinds as cards that filter the list, and a
 * CSV for Excel. The Specialist and the School Admin, like the rest of
 * Products.
 */
class StockMovementController extends Controller
{
    public function index(FilterStockMovementsRequest $request): Response
    {
        [$from, $to] = $this->range($request);
        $log = StockMovementLog::page($from, $to, $request->group(), $request->search());

        return Inertia::render('products/movements', [
            ...$log,
            'filters' => [
                'period' => $request->period(),
                'date_from' => $from->toDateString(),
                'date_to' => $to->toDateString(),
                'group' => $request->group(),
                'search' => $request->search(),
            ],
        ]);
    }

    /**
     * The list as a CSV file for Excel (all pages), as filtered on the screen.
     */
    public function export(FilterStockMovementsRequest $request): StreamedResponse
    {
        [$from, $to] = $this->range($request);
        $rows = StockMovementLog::page($from, $to, $request->group(), $request->search(), PHP_INT_MAX)['rows'];

        return response()->streamDownload(function () use ($rows, $from, $to): void {
            $file = fopen('php://output', 'w');

            if ($file === false) {
                return;
            }

            // Lets Excel read the file as UTF-8 (?).
            fwrite($file, "\xEF\xBB\xBF");
            fputcsv($file, ['STI PROWARE Stock Movements'], escape: '');
            fputcsv($file, ['Period', $from->format('M j, Y').' to '.$to->format('M j, Y')], escape: '');
            fputcsv($file, [], escape: '');
            fputcsv($file, ['Date', 'Product', 'Size / Color', 'Item Code', 'Entry', 'Pieces', 'Balance After', 'Reference', 'Buyer', 'Note', 'Recorded By'], escape: '');

            foreach ($rows as $row) {
                fputcsv($file, [
                    $row['created_at'] === null ? '' : CarbonImmutable::parse($row['created_at'])->timezone(config('app.timezone'))->format('M j, Y g:i A'),
                    $row['product_name'],
                    $row['variant_label'] ?? '',
                    $row['item_code'] ?? '',
                    $row['type_label'],
                    $row['quantity'],
                    $row['balance_after'],
                    $row['reference'] ?? '',
                    $row['buyer'] ?? '',
                    $row['note'] ?? '',
                    $row['recorded_by'] ?? '',
                ], escape: '');
            }

            fclose($file);
        }, "stock-movements-{$from->toDateString()}-to-{$to->toDateString()}.csv", ['Content-Type' => 'text/csv; charset=UTF-8']);
    }

    /**
     * The period; All Time goes back to the first stock entry, even one
     * before the first sale or eStore order.
     *
     * @return array{0: CarbonImmutable, 1: CarbonImmutable}
     */
    private function range(FilterStockMovementsRequest $request): array
    {
        [$from, $to] = $request->range();

        if ($request->period() === 'all' && ($first = StockMovementLog::firstDay()) !== null && $first->lt($from)) {
            $from = $first;
        }

        return [$from, $to];
    }
}
