<?php

namespace App\Services\Shop;

use App\Enums\OrderStatus;
use App\Models\Order;
use App\Models\Payment;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Validation\Rule;

/**
 * The Specialist's list of students' orders (website Orders page and phone
 * app): by status, Paid (to release) by default, with a search by order
 * number, buyer name or the OR# the cashier typed (25 Nov 2026). Paid orders come the earliest paid first, orders
 * waiting for payment oldest first; others newest first.
 */
final class SpecialistOrders
{
    public const SHOW = ['paid', 'placed', 'picked_up', 'cancelled', 'all'];

    /**
     * @return array{show: string, search: string|null}
     */
    public static function filters(Request $request): array
    {
        $validated = $request->validate([
            'show' => ['nullable', Rule::in(self::SHOW)],
            'search' => ['nullable', 'string', 'max:120'],
        ]);
        $search = trim((string) ($validated['search'] ?? ''));

        return [
            // Paid orders, to release, are the Specialist's work.
            'show' => $validated['show'] ?? 'paid',
            'search' => $search === '' ? null : $search,
        ];
    }

    /**
     * One page of orders. Released and Cancelled follow the period (the
     * website's period buttons; null is every order).
     *
     * @param  array{0: string, 1: string}|null  $dates
     * @return LengthAwarePaginator<int, array<string, mixed>>
     */
    public static function page(string $show, ?string $search, ?array $dates = null): LengthAwarePaginator
    {
        return Order::query()
            ->with(['items', 'student', 'handler', 'standingPayment'])
            ->when($show !== 'all', fn (Builder $query) => $query->where('status', $show))
            ->when($dates !== null && $show === 'picked_up', fn (Builder $query) => $query->whereBetween('picked_up_at', $dates))
            ->when($dates !== null && $show === 'cancelled', fn (Builder $query) => $query->whereBetween('cancelled_at', $dates))
            ->when($search !== null, fn (Builder $query) => $query->where(fn (Builder $matches) => $matches
                ->whereLike('number', "%{$search}%")
                ->orWhereHas('student', fn (Builder $students) => $students->whereLike('name', "%{$search}%"))
                ->orWhereIn('id', Payment::query()->valid()->whereNotNull('order_id')->whereRaw('lower(or_number) like ?', ['%'.mb_strtolower($search).'%'])->select('order_id'))))
            ->when($show === 'placed', fn (Builder $query) => $query->orderBy('id'))
            // Paid the earliest, first: they have waited the longest.
            ->when($show === 'paid', fn (Builder $query) => $query->orderBy('paid_at')->orderBy('id'))
            ->latest('id')
            ->paginate(20)
            ->withQueryString()
            ->through(self::row(...));
    }

    /**
     * One order as the list shows it, for its View Details popup once it
     * has moved to another tab (e.g. just released). Null when not found.
     *
     * @return array<string, mixed>|null
     */
    public static function one(int $orderId): ?array
    {
        $order = Order::query()->with(['items', 'student', 'handler', 'standingPayment'])->find($orderId);

        return $order === null ? null : self::row($order);
    }

    /**
     * An order with who handled it. Expects the items, student and handler
     * to be loaded.
     *
     * @return array<string, mixed>
     */
    public static function row(Order $order): array
    {
        return [
            ...OrderRow::of($order),
            'status_label' => $order->status->staffLabel(),
            'handled_by' => $order->handler?->name,
            // The OR# the cashier typed, to find and check the order before release.
            // Who took the payment is the cashier's record.
            'or_number' => $order->standingPayment?->or_number,
            // "OR# 0012345", or the old receipt number of a payment from before OR#s.
            'payment_reference' => $order->standingPayment === null ? null : ucfirst($order->standingPayment->reference()),
            'payment_method' => $order->standingPayment?->method->label(),
        ];
    }

    /**
     * The order an issuance slip is for, from its QR code (or its order
     * number, e.g. typed as "PW-0042" when there is nothing to scan), with
     * the student's other open orders. Null when it is not a PROWARE slip.
     *
     * @return array{order: array<string, mixed>, slip: array<string, mixed>, other_open_orders: list<array{id: int, number: string|null, status_label: string}>}|null
     */
    public static function bySlip(string $code): ?array
    {
        $order = self::findBySlip($code);

        if ($order === null) {
            return null;
        }

        return [
            'order' => self::row($order),
            'slip' => IssuanceSlip::of($order),
            'other_open_orders' => array_values(Order::query()
                ->open()
                ->where('user_id', $order->user_id)
                ->whereKeyNot($order->id)
                ->orderBy('id')
                ->get()
                ->map(fn (Order $other): array => ['id' => $other->id, 'number' => $other->number, 'status_label' => $other->status->staffLabel()])
                ->all()),
        ];
    }

    /**
     * The order of an issuance slip's QR code, or of a typed order number
     * ("pw-0042" works too); null when there is none.
     */
    public static function findBySlip(string $code): ?Order
    {
        $code = trim($code);

        if ($code === '') {
            return null;
        }

        return Order::query()
            ->with(['items', 'student', 'handler', 'standingPayment'])
            ->where('slip_code', $code)
            ->orWhere('number', strtoupper($code))
            ->first();
    }

    /** Orders shown in a dashboard card's popup; the rest are on Student Orders. */
    public const SHOWN_ON_DASHBOARD = 8;

    /**
     * The order cards on the Specialist's dashboard, each with how many
     * orders it has and the first ones for its popup: orders waiting for
     * payment (the oldest first), orders paid and ready to release (the
     * earliest paid first) and orders released today.
     *
     * @return array<'waiting'|'paid'|'released_today', array{count: int, orders: list<array<string, mixed>>}>
     */
    public static function dashboardCards(): array
    {
        $groups = [
            'waiting' => fn () => Order::query()->where('status', OrderStatus::Placed)->orderBy('id'),
            'paid' => fn () => Order::query()->where('status', OrderStatus::Paid)->orderBy('paid_at')->orderBy('id'),
            'released_today' => fn () => Order::query()->where('status', OrderStatus::PickedUp)->whereDate('picked_up_at', now()->toDateString())->latest('picked_up_at')->latest('id'),
        ];

        return array_map(fn (callable $orders): array => [
            'count' => $orders()->count(),
            'orders' => array_values($orders()
                ->with(['items', 'student', 'handler', 'standingPayment'])
                ->limit(self::SHOWN_ON_DASHBOARD)
                ->get()
                ->map(self::row(...))
                ->all()),
        ], $groups);
    }

    /**
     * How many orders there are of each status, for the cards.
     *
     * @param  array{0: string, 1: string}|null  $dates
     * @return array{paid: int, placed: int, picked_up: int, cancelled: int}
     */
    public static function counts(?array $dates = null): array
    {
        $counts = Order::query()->selectRaw('status, count(*) as total')->groupBy('status')->pluck('total', 'status');

        return [
            'paid' => (int) ($counts[OrderStatus::Paid->value] ?? 0),
            'placed' => (int) ($counts[OrderStatus::Placed->value] ?? 0),
            // Released and Cancelled in the period, as their lists.
            'picked_up' => $dates === null
                ? (int) ($counts[OrderStatus::PickedUp->value] ?? 0)
                : Order::query()->where('status', OrderStatus::PickedUp)->whereBetween('picked_up_at', $dates)->count(),
            'cancelled' => $dates === null
                ? (int) ($counts[OrderStatus::Cancelled->value] ?? 0)
                : Order::query()->where('status', OrderStatus::Cancelled)->whereBetween('cancelled_at', $dates)->count(),
        ];
    }
}
