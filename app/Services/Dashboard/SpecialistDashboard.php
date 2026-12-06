<?php

namespace App\Services\Dashboard;

use App\Enums\OrderStatus;
use App\Models\Order;
use App\Services\Reports\SalesBreakdown;
use App\Services\Reports\SalesReport;
use Carbon\CarbonImmutable;

/**
 * The Specialist's web dashboard (6 Dec 2026, the user's approved picture):
 *
 * - Today: orders placed today, orders awaiting payment and paid orders
 *   ready for release.
 * - Sales: a line graph of the sales and the gross profit per day for Last
 *   7 Days, Last 30 Days, This Month (the default) or an earlier month with
 *   sales (?sales=2026-11), with the same figures as the Sales Report
 *   (released orders).
 *
 * The Highlights come from StockCards; the phone's To-do keeps SpecialistTasks.
 *
 * @phpstan-type GraphDay array{date: string, label: string, orders: int, sales_centavos: int, profit_centavos: int|null}
 * @phpstan-type GraphMonth array{value: string, label: string}
 */
final class SpecialistDashboard
{
    /** The graph's periods, as they are written in the page address (?sales=), besides a month. */
    public const SALES_PERIODS = ['last_7_days', 'last_30_days', 'this_month'];

    /** The user chose This Month (6 Dec 2026): "so it will have much info". */
    public const DEFAULT_SALES_PERIOD = 'this_month';

    /**
     * @return array{orders_today: int, waiting_for_payment: int, ready_for_release: int}
     */
    public static function today(): array
    {
        return [
            'orders_today' => Order::query()->whereDate('created_at', today())->count(),
            'waiting_for_payment' => Order::query()->where('status', OrderStatus::Placed)->count(),
            'ready_for_release' => Order::query()->where('status', OrderStatus::Paid)->count(),
        ];
    }

    /**
     * The earlier months with sales, newest first, for the This Month button
     * ("November 2026"); this month is This Month.
     *
     * @return list<GraphMonth>
     */
    public static function earlierMonths(): array
    {
        $thisMonth = CarbonImmutable::now()->startOfMonth();
        $firstSale = SalesReport::soldLines(CarbonImmutable::create(2000), $thisMonth->subSecond())->min('orders.picked_up_at');

        if ($firstSale === null) {
            return [];
        }

        $months = [];

        for ($month = $thisMonth->subMonth(); $month >= CarbonImmutable::parse((string) $firstSale)->startOfMonth(); $month = $month->subMonth()) {
            if (SalesReport::soldLines($month, $month->endOfMonth())->exists()) {
                $months[] = ['value' => $month->format('Y-m'), 'label' => $month->format('F Y')];
            }
        }

        return $months;
    }

    /** Whether the address's ?sales= is a graph period: a named one or an earlier month with sales. */
    public static function isSalesPeriod(string $period): bool
    {
        return in_array($period, self::SALES_PERIODS, true)
            || in_array($period, array_column(self::earlierMonths(), 'value'), true);
    }

    /**
     * One point per day of the period, sold or not: up to today, or the
     * whole of an earlier month.
     *
     * @return array{period: string, from: string, to: string, days: list<GraphDay>, totals: array{orders: int, sales_centavos: int, profit_centavos: int|null}, months: list<GraphMonth>}
     */
    public static function salesGraph(string $period): array
    {
        $months = self::earlierMonths();
        $isMonth = in_array($period, array_column($months, 'value'), true);
        $period = $isMonth || in_array($period, self::SALES_PERIODS, true) ? $period : self::DEFAULT_SALES_PERIOD;
        $now = CarbonImmutable::now();

        [$from, $to] = match (true) {
            $isMonth => [CarbonImmutable::parse($period.'-01')->startOfMonth(), CarbonImmutable::parse($period.'-01')->endOfMonth()],
            $period === 'last_7_days' => [$now->subDays(6)->startOfDay(), $now],
            $period === 'last_30_days' => [$now->subDays(29)->startOfDay(), $now],
            default => [$now->startOfMonth(), $now],
        };

        $trend = SalesBreakdown::salesTrend($from, $to, null, 'day');

        return [
            'period' => $period,
            'from' => $from->toDateString(),
            'to' => $to->toDateString(),
            'days' => array_map(fn (array $row): array => [
                'date' => $row['from'],
                'label' => $row['label'],
                'orders' => $row['orders'],
                'sales_centavos' => $row['price_total_centavos'],
                'profit_centavos' => $row['profit_centavos'],
            ], $trend['rows']),
            'totals' => [
                'orders' => $trend['totals']['orders'],
                'sales_centavos' => $trend['totals']['price_total_centavos'],
                'profit_centavos' => $trend['totals']['profit_centavos'],
            ],
            'months' => $months,
        ];
    }
}
