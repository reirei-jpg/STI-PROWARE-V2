<?php

namespace App\Http\Controllers;

use App\Http\Requests\CancelledReportRequest;
use App\Services\Reports\CancelledReport;
use Carbon\CarbonImmutable;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Reports > Cancelled Orders (25 Nov 2026; redone 27 Nov): the orders and
 * preorders cancelled in a period, who cancelled them and why, with View
 * Details and a CSV for Excel. The Specialist only.
 */
class CancelledReportController extends Controller
{
    public function index(CancelledReportRequest $request): Response
    {
        [$from, $to] = $this->range($request);
        $report = CancelledReport::page($from, $to, $request->type(), $request->search());

        return Inertia::render('sales-reports/cancelled', [
            ...$report,
            'filters' => [
                'period' => $request->period(),
                'date_from' => $from->toDateString(),
                'date_to' => $to->toDateString(),
                'type' => $request->type(),
                'search' => $request->search(),
            ],
        ]);
    }

    /**
     * The list as a CSV file for Excel (all pages), as filtered on the screen.
     */
    public function export(CancelledReportRequest $request): StreamedResponse
    {
        [$from, $to] = $this->range($request);
        $rows = CancelledReport::page($from, $to, $request->type(), $request->search(), PHP_INT_MAX)['rows'];

        return response()->streamDownload(function () use ($rows, $from, $to): void {
            $file = fopen('php://output', 'w');

            if ($file === false) {
                return;
            }

            // Lets Excel read the file as UTF-8 (₱, ñ).
            fwrite($file, "\xEF\xBB\xBF");
            fputcsv($file, ['STI PROWARE Cancelled Orders'], escape: '');
            fputcsv($file, ['Period', $from->format('M j, Y').' to '.$to->format('M j, Y')], escape: '');
            fputcsv($file, [], escape: '');
            fputcsv($file, ['Date Cancelled', 'Reference', 'Type', 'Buyer', 'ID', 'Items', 'Pieces', 'Cancelled By', 'Reason'], escape: '');

            foreach ($rows as $row) {
                fputcsv($file, [
                    $row['cancelled_at'] === null ? '' : CarbonImmutable::parse($row['cancelled_at'])->timezone(config('app.timezone'))->format('M j, Y g:i A'),
                    $row['number'] ?? '',
                    ucwords($row['type_label']),
                    $row['buyer_name'],
                    $row['buyer_id'] ?? '',
                    $row['items_text'],
                    $row['pieces'],
                    $row['cancelled_by'],
                    $row['reason'] ?? 'No reason given',
                ], escape: '');
            }

            fclose($file);
        }, "cancelled-orders-{$from->toDateString()}-to-{$to->toDateString()}.csv", ['Content-Type' => 'text/csv; charset=UTF-8']);
    }

    /**
     * The period; All Time goes back to the first cancellation, even one
     * before the first sale.
     *
     * @return array{0: CarbonImmutable, 1: CarbonImmutable}
     */
    private function range(CancelledReportRequest $request): array
    {
        [$from, $to] = $request->range();

        if ($request->period() === 'all' && ($first = CancelledReport::firstDay()) !== null && $first->lt($from)) {
            $from = $first;
        }

        return [$from, $to];
    }
}
