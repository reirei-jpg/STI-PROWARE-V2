<?php

namespace App\Http\Controllers;

use App\Http\Requests\ReorderReportRequest;
use App\Services\Stock\ReorderList;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Reports > Reorder Report (25 Nov 2026; redone 27 Nov): the sizes and
 * colors at or below their Reorder Point, the suggested quantity to order on
 * the eStore, View Details with how it was worked out, and a CSV for Excel.
 * The Specialist only.
 */
class ReorderReportController extends Controller
{
    public function index(ReorderReportRequest $request): Response
    {
        $list = ReorderList::page($request->status(), $request->search(), max(1, $request->integer('page', 1)));

        return Inertia::render('sales-reports/reorder', [
            'rows' => $list['rows'],
            'counts' => $list['counts'],
            'filters' => ['status' => $request->status(), 'search' => $request->search()],
        ]);
    }

    /**
     * The list as a CSV file for Excel (all pages), with the filter and search shown.
     */
    public function export(ReorderReportRequest $request): StreamedResponse
    {
        $rows = ReorderList::page($request->status(), $request->search(), 1, PHP_INT_MAX)['rows'];
        $labels = ['out_of_stock' => 'Out of Stock', 'reorder' => 'Below Reorder Point', 'on_order' => 'Awaiting Delivery'];

        return response()->streamDownload(function () use ($rows, $labels): void {
            $file = fopen('php://output', 'w');

            if ($file === false) {
                return;
            }

            // Lets Excel read the file as UTF-8 (ñ).
            fwrite($file, "\xEF\xBB\xBF");
            fputcsv($file, ['STI PROWARE Reorder Report'], escape: '');
            fputcsv($file, ['As of', now()->format('M j, Y g:i A')], escape: '');
            fputcsv($file, [], escape: '');
            fputcsv($file, ['Product', 'Size / Color', 'Item Code', 'Status', 'Available Stock (pcs)', 'Reorder Point (pcs)', 'Awaiting Delivery (pcs)', 'Suggested Qty (pcs)', 'Order By'], escape: '');

            foreach ($rows as $row) {
                fputcsv($file, [$row['product_name'], $row['variant_label'] ?? '', $row['item_code'] ?? '', $labels[$row['reorder']['status']] ?? $row['reorder']['status_label'], $row['free_to_sell'], $row['reorder']['reorder_point'], $row['reorder']['on_order'], $row['reorder']['suggested'], $row['sent_by'] ?? ''], escape: '');
            }

            fclose($file);
        }, 'reorder-report-'.now()->toDateString().'.csv', ['Content-Type' => 'text/csv; charset=UTF-8']);
    }
}
