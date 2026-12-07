<?php

namespace App\Http\Controllers;

use App\Enums\UserRole;
use App\Http\Requests\FilterAccountsRequest;
use App\Http\Requests\StoreStaffAccountRequest;
use App\Models\User;
use App\Services\Auth\ManagedAccounts;
use App\Services\Auth\SignOutOtherDevices;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

/**
 * User accounts (7 Dec 2026). The School Admin has the User Accounts page
 * for the PROWARE Specialist and the cashiers: add, reset a password,
 * deactivate and activate. The Specialist resets the passwords of students
 * and STI staff on Maintenance > User Accounts.
 */
class UserAccountController extends Controller
{
    public function index(FilterAccountsRequest $request): Response
    {
        return Inertia::render('user-accounts/index', [
            'accounts' => ManagedAccounts::list($request->user(), $request->show(), $request->search()),
            'filters' => ['show' => $request->show(), 'search' => $request->search()],
        ]);
    }

    /**
     * Add a PROWARE Specialist or Cashier. The temporary password is in the
     * answer only, never in the session, so it is seen once.
     */
    public function store(StoreStaffAccountRequest $request): JsonResponse
    {
        $validated = $request->validated();

        $account = new User([
            'name' => $validated['name'],
            'email' => $validated['email'],
            'role' => UserRole::from($validated['role']),
            // Replaced by the temporary password below.
            'password' => Str::random(40),
        ]);
        $account->forceFill(['email_verified_at' => now()])->save();

        return $this->passwordOnce($account, ManagedAccounts::resetPassword($request->user(), $account));
    }

    public function resetPassword(Request $request, User $user): JsonResponse
    {
        abort_unless(ManagedAccounts::canManage($request->user(), $user), 403);

        if ($user->isDeactivated()) {
            throw ValidationException::withMessages(['account' => "{$user->name}'s account is deactivated. Activate it before you reset the password."]);
        }

        return $this->passwordOnce($user, ManagedAccounts::resetPassword($request->user(), $user));
    }

    /**
     * The account can no longer sign in, on the website or the phone app.
     * Its records stay. One PROWARE Specialist must always remain.
     */
    public function deactivate(Request $request, User $user): RedirectResponse
    {
        abort_unless(ManagedAccounts::canManage($request->user(), $user), 403);

        if ($user->isDeactivated()) {
            return $this->backWith('info', "{$user->name}'s account is already deactivated.");
        }

        if (ManagedAccounts::isLastSpecialist($user)) {
            return $this->backWith('error', 'Add another PROWARE Specialist account before you deactivate this one.');
        }

        $user->forceFill(['deactivated_at' => now(), 'deactivated_by' => $request->user()->id])->save();
        SignOutOtherDevices::handle($user);

        return $this->backWith('success', "{$user->name}'s account has been deactivated.");
    }

    public function activate(Request $request, User $user): RedirectResponse
    {
        abort_unless(ManagedAccounts::canManage($request->user(), $user), 403);

        if (! $user->isDeactivated()) {
            return $this->backWith('info', "{$user->name}'s account is already active.");
        }

        $user->forceFill(['deactivated_at' => null, 'deactivated_by' => null])->save();

        return $this->backWith('success', "{$user->name}'s account has been activated.");
    }

    private function passwordOnce(User $account, string $password): JsonResponse
    {
        return response()
            ->json(['name' => $account->name, 'email' => $account->email, 'temporary_password' => $password])
            ->header('Cache-Control', 'no-store');
    }

    private function backWith(string $type, string $message): RedirectResponse
    {
        Inertia::flash('toast', ['type' => $type, 'message' => $message]);

        return back();
    }
}
