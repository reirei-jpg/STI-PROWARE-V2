<?php

namespace App\Services\Auth;

use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\PersonalAccessToken;
use stdClass;

/**
 * Where a user is signed in now: the browser they are using first, then
 * their other browsers and the phone app, the last used first. A browser or
 * a phone whose sign-in already ended is not listed.
 *
 * @phpstan-type Device array{kind: 'computer'|'phone'|'app', current: bool, name: string|null, last_used_at: string|null}
 */
final class SignedInDevices
{
    /** What a browser calls itself, the more exact names first. */
    private const BROWSERS = [
        'Edg' => 'Edge',
        'OPR/' => 'Opera',
        'SamsungBrowser/' => 'Samsung Internet',
        'Firefox/' => 'Firefox',
        'FxiOS/' => 'Firefox',
        'CriOS/' => 'Chrome',
        'Chrome/' => 'Chrome',
        'Safari/' => 'Safari',
    ];

    private const SYSTEMS = [
        'Windows' => 'Windows',
        'Android' => 'Android',
        'iPhone' => 'iPhone',
        'iPad' => 'iPad',
        'Mac OS X' => 'Mac',
        'CrOS' => 'Chromebook',
        'Linux' => 'Linux',
    ];

    /**
     * @return list<Device>
     */
    public static function of(User $user, Request $request): array
    {
        $others = self::otherBrowsers($user, $request->session()->getId())
            ->concat(self::phones($user))
            ->sortByDesc('last_used_at')
            ->values()
            ->all();

        return [
            [...self::browser((string) $request->userAgent()), 'current' => true, 'last_used_at' => null],
            ...$others,
        ];
    }

    /**
     * @return Collection<int, Device>
     */
    private static function otherBrowsers(User $user, string $currentSessionId): Collection
    {
        return DB::table((string) config('session.table', 'sessions'))
            ->where('user_id', $user->id)
            ->where('id', '!=', $currentSessionId)
            ->where('last_activity', '>', now()->subMinutes((int) config('session.lifetime'))->getTimestamp())
            ->get(['user_agent', 'last_activity'])
            ->map(fn (stdClass $session): array => [
                ...self::browser((string) $session->user_agent),
                'current' => false,
                'last_used_at' => CarbonImmutable::createFromTimestamp((int) $session->last_activity, 'UTC')->toIso8601String(),
            ])
            ->toBase();
    }

    /**
     * @return Collection<int, Device>
     */
    private static function phones(User $user): Collection
    {
        return $user->tokens()
            ->where('created_at', '>', now()->subMinutes((int) config('sanctum.expiration')))
            ->get(['name', 'last_used_at', 'created_at'])
            ->map(fn (PersonalAccessToken $phone): array => [
                'kind' => 'app',
                'name' => $phone->name,
                'current' => false,
                'last_used_at' => ($phone->last_used_at ?? $phone->created_at)?->utc()->toIso8601String(),
            ])
            ->toBase();
    }

    /**
     * "Chrome on Windows", from what the browser says it is.
     *
     * @return array{kind: 'computer'|'phone', name: string|null}
     */
    private static function browser(string $userAgent): array
    {
        $names = array_filter([self::firstNamed(self::BROWSERS, $userAgent), self::firstNamed(self::SYSTEMS, $userAgent)]);

        return [
            'kind' => preg_match('/Android|iPhone|iPad|Mobile/', $userAgent) === 1 ? 'phone' : 'computer',
            'name' => $names === [] ? null : implode(' on ', $names),
        ];
    }

    /**
     * @param  array<string, string>  $names
     */
    private static function firstNamed(array $names, string $userAgent): ?string
    {
        foreach ($names as $sign => $name) {
            if (str_contains($userAgent, $sign)) {
                return $name;
            }
        }

        return null;
    }
}
