<?php

namespace App\Services\Dashboard;

use App\Enums\OrderStatus;
use App\Models\Order;
use App\Services\Reports\SalesBreakdown;
use Carbon\CarbonImmutable;

/**
 * The Specialist's web dashboard (6 Dec 2026, the user's approved picture):
 *
 * - Today: orders placed today, orders waiting for payment and paid orders
 *   ready for release.
 * - Sales: a line graph of the sales and the gross profit per day for Last
 *   7 Days, Last 30 Days or This Month (the default), with the same figures
 *   as the Sales Report (released orders).
 *
 * The Highlights come from StockCards; the phone's To-do keeps SpecialistTasks.
 *
 * @phpstan-type GraphDay array{date: string, label: string, orders: int, sales_centavos: int, profit_centavos: int|null}
 */
final class SpecialistDashboard
{
    /** The graph's periods, as they are written in the page address (?sales=). */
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
     * One point per day of the period, up to today, sold or not.
     *
     * @return array{period: string, from: string, to: string, days: list<GraphDay>, totals: array{orders: int, sales_centavos: int, profit_centavos: int|null}}
     */
    public static function salesGraph(string $period): array
    {
        $period = in_array($period, self::SALES_PERIODS, true) ? $period : self::DEFAULT_SALES_PERIOD;
        $to = CarbonImmutable::now();
        $from = match ($period) {
            'last_7_days' => $to->subDays(6)->startOfDay(),
            'last_30_days' => $to->subDays(29)->startOfDay(),
            default => $to->startOfMonth(),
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
        ];
    }
}
