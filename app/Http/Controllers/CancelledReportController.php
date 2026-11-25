<?php

namespace App\Http\Controllers;

use App\Http\Requests\CancelledReportRequest;
use App\Services\Reports\CancelledReport;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Sales Reports > Cancelled (25 Nov 2026): the orders and preorders
 * cancelled in a period, who cancelled them and why, with View Details.
 * The Specialist only.
 */
class CancelledReportController extends Controller
{
    public function index(CancelledReportRequest $request): Response
    {
        [$from, $to] = $request->range();

        // All Time goes back to the first cancellation, even one before the first sale.
        if ($request->period() === 'all' && ($first = CancelledReport::firstDay()) !== null && $first->lt($from)) {
            $from = $first;
        }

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
}
