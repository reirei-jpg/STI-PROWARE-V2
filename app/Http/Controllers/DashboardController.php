<?php

namespace App\Http\Controllers;

use App\Http\Requests\FilterAdminDashboardRequest;
use App\Services\Auth\SignInLock;
use App\Services\Dashboard\SchoolAdminDashboard;
use App\Services\Dashboard\SpecialistDashboard;
use App\Services\Dashboard\StockCards;
use Illuminate\Http\RedirectResponse;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Where signing in lands: the staff dashboard, or the storefront for a
 * student (students have no staff pages). The Specialist's dashboard has
 * Quick Actions, today's order counts, the sales graph (?sales=) and the
 * Highlights; the School Admin's shows what needs their
 * attention (SchoolAdminDashboard).
 */
class DashboardController extends Controller
{
    public function __invoke(FilterAdminDashboardRequest $request, StockCards $stockCards): Response|RedirectResponse
    {
        $user = $request->user();

        if ($user?->isBuyer()) {
            return to_route('home');
        }

        // The cashier's only page is Payments.
        if ($user?->isCashier()) {
            return to_route('cashier.index');
        }

        if ($user?->isSchoolAdmin()) {
            return Inertia::render('school-admin/dashboard', [
                'overview' => SchoolAdminDashboard::all(),
                // They unlock the Specialist's or the cashier's account, locked after 5 wrong passwords.
                'lockedAccounts' => SignInLock::lockedFor($user),
            ]);
        }

        return Inertia::render('dashboard', [
            'today' => SpecialistDashboard::today(),
            'salesGraph' => SpecialistDashboard::salesGraph($request->salesPeriod()),
            'stockCards' => $stockCards->all(),
        ]);
    }
}
