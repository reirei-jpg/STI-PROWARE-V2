<?php

namespace App\Services\Stock;

use App\Models\Setting;

/**
 * PROWARE's one slow-moving rule (7 Dec 2026), set in Maintenance: an item
 * that sold 5 pieces or fewer in the last 18 days. Reports use the period
 * chosen on the page instead of the 18 days; an item that sold more is
 * fast-moving.
 */
final class SlowMoving
{
    public const DEFAULT_PIECES = 5;

    public const MIN_PIECES = 1;

    public const MAX_PIECES = 100;

    public const DEFAULT_DAYS = 18;

    public const MIN_DAYS = 1;

    public const MAX_DAYS = 365;

    /** The most pieces sold for an item to still be slow-moving. */
    public static function pieces(): int
    {
        return Setting::integer(Setting::SLOW_MOVING_PIECES, self::DEFAULT_PIECES);
    }

    /** The days of sales reviewed. */
    public static function days(): int
    {
        return Setting::integer(Setting::SLOW_MOVING_DAYS, self::DEFAULT_DAYS);
    }
}
