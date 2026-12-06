<?php

namespace App\Http\Controllers;

use App\Enums\UserRole;
use App\Http\Requests\FilterAdminDashboardRequest;
use App\Services\Auth\SignInLock;
use App\Services\Dashboard\SchoolAdminOverview;
use App\Services\Dashboard\SpecialistDashboard;
use App\Services\Dashboard\StockCards;
use Illuminate\Http\RedirectResponse;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Where signing in lands: the staff dashboard, or the storefront for a
 * student (students have no staff pages). The Specialist's dashboard has
 * Quick Actions, today's order counts, the sales graph (?sales=) and the
 * Highlights; the School Admin's monitors the eStore orders in Coming /
 * Ongoing / Completed (?tab=), with a search by Order # (?search=).
 */
class DashboardController extends Controller
{
    public function __invoke(FilterAdminDashboardRequest $request, SchoolAdminOverview $overview, StockCards $stockCards): Response|RedirectResponse
    {
        $user = $request->user();

        if ($user?->isBuyer()) {
            return to_route('home');
        }

        // The cashier's only page is Payments.
        if ($user?->isCashier()) {
            return to_route('cashier.index');
        }

        $isSpecialist = $user?->role === UserRole::Specialist;

        return Inertia::render('dashboard', [
            'today' => $isSpecialist ? SpecialistDashboard::today() : null,
            'salesGraph' => $isSpecialist ? SpecialistDashboard::salesGraph($request->salesPeriod()) : null,
            'stockCards' => $isSpecialist ? $stockCards->all() : null,
            'overview' => $user?->role === UserRole::SchoolAdmin ? $overview->withoutSales($request->tab(), $request->search()) : null,
            // The School Admin unlocks the Specialist's account, locked after 5 wrong passwords.
            'lockedAccounts' => $user?->role === UserRole::SchoolAdmin ? SignInLock::lockedFor($user) : [],
        ]);
    }
}
