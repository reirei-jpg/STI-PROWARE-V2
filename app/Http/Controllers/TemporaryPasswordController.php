<?php

namespace App\Http\Controllers;

use App\Concerns\PasswordValidationRules;
use App\Services\Auth\SignOutOtherDevices;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\Rules\Password;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

/**
 * "Set a new password": the only page open to someone who signed in with a
 * temporary password (CheckAccountStatus), until they set their own.
 */
class TemporaryPasswordController extends Controller
{
    use PasswordValidationRules;

    public function edit(Request $request): Response|RedirectResponse
    {
        if (! $request->user()->hasTemporaryPassword()) {
            return to_route('dashboard');
        }

        return Inertia::render('auth/set-password', [
            'passwordRules' => Password::defaults()->toPasswordRulesString(),
        ]);
    }

    public function update(Request $request): RedirectResponse
    {
        $user = $request->user();

        // Already set, e.g. in another tab: My Account changes it from now on, with the current password.
        if (! $user->hasTemporaryPassword()) {
            return to_route('dashboard');
        }

        $password = (string) $request->validate(['password' => $this->passwordRules()], $this->passwordMessages())['password'];

        if (Hash::check($password, $user->password)) {
            throw ValidationException::withMessages(['password' => 'Choose a password different from the temporary password.']);
        }

        $user->forceFill(['password' => $password, 'temporary_password_at' => null, 'temporary_password_by' => null])->save();
        SignOutOtherDevices::handle($user, $request->session()->getId());

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Your new password has been saved.']);

        return to_route('dashboard');
    }
}
