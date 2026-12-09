<?php

namespace App\Services\Shop;

use App\Enums\OrderStatus;
use App\Models\Order;
use App\Models\User;
use Illuminate\Contracts\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * The website's My Orders (10 Dec 2026, like My Preorders): one row per
 * order, in tabs (All, To Pay, Ready to Claim, Released, Cancelled) with a
 * search, ten rows a page. Orders still to pay or claim come first, then
 * the rest, newest first. The phone app keeps its own list
 * (OrderRow::studentPage).
 */
final class MyOrdersPage
{
    public const TABS = ['all', 'to_pay', 'ready', 'released', 'cancelled'];

    public const PER_PAGE = 10;

    /**
     * @return array{orders: mixed, counts: array<string, int>, filters: array{tab: string, search: string|null}}
     */
    public static function for(User $student, string $tab, ?string $search): array
    {
        $page = self::inTab($student->orders(), $tab)
            ->when($search, fn (Builder $query, string $words) => self::matching($query, $words))
            ->with(['items.variant.product.mainPhoto', 'student'])
            ->orderByRaw("case when status in ('placed', 'paid') then 0 else 1 end")
            ->latest('id')
            ->paginate(self::PER_PAGE)
            ->withQueryString()
            ->through(fn (Order $order): array => OrderRow::forStudent($order));

        return [
            'orders' => $page,
            'counts' => collect(self::TABS)->mapWithKeys(fn (string $each): array => [$each => self::inTab($student->orders(), $each)->count()])->all(),
            'filters' => ['tab' => $tab, 'search' => $search],
        ];
    }

    /**
     * @param  HasMany<Order, User>|Builder  $query
     * @return HasMany<Order, User>|Builder
     */
    private static function inTab(HasMany|Builder $query, string $tab): HasMany|Builder
    {
        return match ($tab) {
            'to_pay' => $query->where('status', OrderStatus::Placed),
            'ready' => $query->where('status', OrderStatus::Paid),
            'released' => $query->where('status', OrderStatus::PickedUp),
            'cancelled' => $query->where('status', OrderStatus::Cancelled),
            default => $query,
        };
    }

    /**
     * The order number ("PW-0161" or "161"), or the name of an item in it.
     */
    private static function matching(Builder $query, string $words): Builder
    {
        $number = preg_match('/^(?:PW-?)?0*(\d+)$/i', $words, $match) === 1 ? (int) $match[1] : null;

        return $query->where(fn (Builder $either) => $either
            ->whereHas('items', fn (Builder $item) => $item->whereLike('product_name', '%'.$words.'%'))
            ->when($number !== null, fn (Builder $byNumber) => $byNumber->orWhereKey($number)));
    }
}
