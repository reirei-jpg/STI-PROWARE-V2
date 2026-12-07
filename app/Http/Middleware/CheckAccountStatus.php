<?php

namespace App\Http\Middleware;

use App\Services\Auth\AccountStatus;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Laravel\Fortify\Fortify;
use Symfony\Component\HttpFoundation\Response;

/**
 * On every website page: a deactivated account is signed out, and an account
 * with a temporary password can only set a new one or log out.
 */
class CheckAccountStatus
{
    /**
     * @param  Closure(Request): (Response)  $next
     */
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();

        if ($user === null) {
            return $next($request);
        }

        if ($user->isDeactivated()) {
            Auth::guard('web')->logout();
            $request->session()->invalidate();
            $request->session()->regenerateToken();
            abort_if($request->expectsJson(), 403, AccountStatus::DEACTIVATED);

            return to_route('login')->withErrors([Fortify::username() => AccountStatus::DEACTIVATED]);
        }

        if ($user->hasTemporaryPassword() && ! $request->routeIs('temporary-password.*', 'logout')) {
            abort_if($request->expectsJson(), 403, 'Set a new password first.');

            return to_route('temporary-password.edit');
        }

        return $next($request);
    }
}
