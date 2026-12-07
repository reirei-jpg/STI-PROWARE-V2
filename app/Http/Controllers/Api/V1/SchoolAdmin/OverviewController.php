<?php

namespace App\Http\Controllers\Api\V1\SchoolAdmin;

use App\Actions\PurchaseOrders\RemindSpecialist;
use App\Http\Controllers\Controller;
use App\Http\Controllers\PurchaseOrderController;
use App\Http\Requests\FilterAdminDashboardRequest;
use App\Models\PurchaseOrder;
use App\Services\Auth\SignInLock;
use App\Services\Dashboard\SchoolAdminOverview;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * The School Admin on the phone, view only:
 * the eStore orders by what has arrived (Awaiting Delivery, Partially
 * Received, Completed) with a search by Order #, what sells, and the staff
 * accounts locked after wrong passwords. The only actions are Remind
 * Specialist about a late order and Unlock (LockedAccountController).
 */
class OverviewController extends Controller
{
    /**
     * The phone's own School Admin data (SchoolAdminOverview); the website's
     * dashboard is SchoolAdminDashboard.
     */
    public function index(FilterAdminDashboardRequest $request, SchoolAdminOverview $overview): JsonResponse
    {
        return response()->json([
            ...$overview->all($request->tab(), $request->search(), $request->period()),
            'locked_accounts' => SignInLock::lockedFor($request->user()),
        ]);
    }

    /**
     * One eStore order in full, the same as the website's View Details. Its
     * own action, so the website's route helper for PurchaseOrderController
     * show stays one route.
     */
    public function purchaseOrder(PurchaseOrder $purchaseOrder, PurchaseOrderController $orders): JsonResponse
    {
        return $orders->show($purchaseOrder);
    }

    /**
     * Remind the Specialist about a late eStore order (once a week).
     */
    public function remind(Request $request, PurchaseOrder $purchaseOrder, RemindSpecialist $remind): JsonResponse
    {
        return response()->json([
            'message' => $remind->handle($purchaseOrder, $request->user()),
            ...SchoolAdminOverview::reminder($purchaseOrder->refresh()->load('reminder')),
        ]);
    }
}
