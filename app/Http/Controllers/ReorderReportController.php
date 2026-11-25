<?php

namespace App\Http\Controllers;

use App\Http\Requests\ReorderReportRequest;
use App\Services\Stock\ReorderList;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Sales Reports > Reorder Products (25 Nov 2026): the sizes and colors at
 * or below their Reorder Point, what to order on the eStore, and View
 * Details with how it was worked out. The Specialist only.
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
}
