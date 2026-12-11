<?php

namespace App\Http\Controllers\Settings;

use App\Http\Controllers\Controller;
use App\Http\Requests\Settings\ProfileUpdateRequest;
use App\Services\Auth\SignedInDevices;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rules\Password;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Your profile: the name can be changed here. The email is shown only,
 * since changing it needs the new address verified by email. Students get
 * one My Account page in the store (name, Student ID, password), and the
 * cashier one Account Settings page (name, password, where they are signed
 * in).
 */
class ProfileController extends Controller
{
    public function edit(Request $request): Response
    {
        $user = $request->user();

        if ($user->isBuyer()) {
            return Inertia::render('storefront/account', ['passwordRules' => Password::defaults()->toPasswordRulesString()]);
        }

        if ($user->isCashier()) {
            return Inertia::render('cashier/account', [
                'passwordRules' => Password::defaults()->toPasswordRulesString(),
                'devices' => SignedInDevices::of($user, $request),
            ]);
        }

        return Inertia::render('settings/profile');
    }

    public function update(ProfileUpdateRequest $request): RedirectResponse
    {
        $request->user()->update(['name' => $request->validated('name')]);

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Your profile has been updated.']);

        return to_route('profile.edit');
    }
}
