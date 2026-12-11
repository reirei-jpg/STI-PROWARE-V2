<?php

namespace App\Http\Controllers\Settings;

use App\Http\Controllers\Controller;
use App\Services\Auth\SignOutOtherDevices;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;

/**
 * "Sign out other devices" on the cashier's Account Settings: every other
 * browser and the phone app are signed out, the one in use stays signed in.
 */
class OtherDevicesController extends Controller
{
    public function destroy(Request $request): RedirectResponse
    {
        SignOutOtherDevices::handle($request->user(), $request->session()->getId());

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Your other devices have been signed out. You are still signed in here.']);

        return to_route('profile.edit');
    }
}
