<?php

use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Inertia\Testing\AssertableInertia as Assert;

const CHROME_ON_WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36';
const EDGE_ON_WINDOWS = CHROME_ON_WINDOWS.' Edg/141.0.0.0';
const CHROME_ON_ANDROID = 'Mozilla/5.0 (Linux; Android 15; RMX3999) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36';

beforeEach(function () {
    $this->travelTo(CarbonImmutable::parse('2026-12-11 14:30', 'Asia/Manila'));
    $this->cashier = User::factory()->cashier()->create(['name' => 'Cashier 1']);
});

/**
 * A browser the user is signed in on, last used some minutes ago.
 */
function signedInBrowser(User $user, string $id, string $userAgent, int $minutesAgo): void
{
    DB::table('sessions')->insert([
        'id' => $id,
        'user_id' => $user->id,
        'ip_address' => '10.0.0.2',
        'user_agent' => $userAgent,
        'payload' => '',
        'last_activity' => now()->subMinutes($minutesAgo)->getTimestamp(),
    ]);
}

test('the cashier sees where they are signed in: this browser first, then the last used', function () {
    signedInBrowser($this->cashier, 'edge', EDGE_ON_WINDOWS, 70);
    signedInBrowser($this->cashier, 'android', CHROME_ON_ANDROID, 5);
    signedInBrowser($this->cashier, 'strange', 'curl', 90);
    $this->cashier->createToken('realme RMX3999')->accessToken->forceFill(['last_used_at' => now()->subDay()])->save();

    $this->actingAs($this->cashier)
        ->withHeader('User-Agent', CHROME_ON_WINDOWS)
        ->get(route('profile.edit'))
        ->assertInertia(fn (Assert $page) => $page
            ->component('cashier/account')
            ->where('devices', [
                ['kind' => 'computer', 'name' => 'Chrome on Windows', 'current' => true, 'last_used_at' => null],
                ['kind' => 'phone', 'name' => 'Chrome on Android', 'current' => false, 'last_used_at' => '2026-12-11T06:25:00+00:00'],
                ['kind' => 'computer', 'name' => 'Edge on Windows', 'current' => false, 'last_used_at' => '2026-12-11T05:20:00+00:00'],
                ['kind' => 'computer', 'name' => null, 'current' => false, 'last_used_at' => '2026-12-11T05:00:00+00:00'],
                ['kind' => 'app', 'name' => 'realme RMX3999', 'current' => false, 'last_used_at' => '2026-12-10T06:30:00+00:00'],
            ]));
});

test('a sign-in that ended and the devices of others are not listed', function () {
    signedInBrowser($this->cashier, 'ended', EDGE_ON_WINDOWS, (int) config('session.lifetime') + 1);
    $this->cashier->createToken('old phone')->accessToken->forceFill(['created_at' => now()->subDays(31)])->save();

    $someoneElse = User::factory()->specialist()->create();
    signedInBrowser($someoneElse, 'someone-else', EDGE_ON_WINDOWS, 5);
    $someoneElse->createToken('Pixel 8');

    $this->actingAs($this->cashier)
        ->get(route('profile.edit'))
        ->assertInertia(fn (Assert $page) => $page->has('devices', 1)->where('devices.0.current', true));
});

test('signing out other devices ends every other browser and the phone app, not this browser or others', function () {
    $this->cashier->forceFill(['remember_token' => 'old-remember-token'])->save();
    signedInBrowser($this->cashier, 'edge', EDGE_ON_WINDOWS, 5);
    $this->cashier->createToken('realme RMX3999');
    $someoneElse = User::factory()->specialist()->create();
    signedInBrowser($someoneElse, 'someone-else', EDGE_ON_WINDOWS, 5);

    $this->actingAs($this->cashier)
        ->delete(route('other-devices.destroy'))
        ->assertRedirect(route('profile.edit'))
        ->assertInertiaFlash('toast.message', 'Your other devices have been signed out. You are still signed in here.');

    $this->assertAuthenticatedAs($this->cashier);
    expect($this->cashier->tokens()->count())->toBe(0)
        ->and($this->cashier->refresh()->remember_token)->not->toBe('old-remember-token')
        ->and(DB::table('sessions')->pluck('id')->all())->toBe(['someone-else']);
});

test('only a signed-in cashier can sign out other devices here', function () {
    $this->delete(route('other-devices.destroy'))->assertRedirect(route('login'));

    $specialist = User::factory()->specialist()->create();
    $specialist->createToken('Pixel 8');

    $this->actingAs($specialist)->delete(route('other-devices.destroy'))->assertForbidden();

    expect($specialist->tokens()->count())->toBe(1);
});
