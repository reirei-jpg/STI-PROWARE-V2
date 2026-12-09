<?php

namespace App\Services\Preorders;

use App\Actions\Preorders\CancelPreorderByStudent;
use App\Enums\PreorderStatus;
use App\Models\Preorder;
use App\Models\User;
use App\Services\Storefront\StorefrontProduct;
use Illuminate\Contracts\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * The website's My Preorders (10 Dec 2026, the user's chosen table): one row
 * per size or color, in tabs (All, To Pay, Waiting to Arrive, Arrived,
 * Cancelled) with a search, ten rows a page. Ready-to-pick-up rows first,
 * then waiting, then arrived, then closed, newest first. The phone app keeps
 * its own list (CancelPreorderByStudent::studentPage).
 */
final class MyPreordersPage
{
    public const TABS = ['all', 'to_pay', 'waiting', 'arrived', 'cancelled'];

    public const PER_PAGE = 10;

    private const ARRIVED = [PreorderStatus::Held, PreorderStatus::Arrived, PreorderStatus::Ordered];

    private const CLOSED = [PreorderStatus::Cancelled, PreorderStatus::NotRestocked, PreorderStatus::HoldEnded, PreorderStatus::NotPaid];

    /**
     * @return array{preorders: mixed, counts: array<string, int>, filters: array{tab: string, search: string|null}}
     */
    public static function for(User $student, string $tab, ?string $search): array
    {
        $rank = "case when status = 'held' then 0 when status = 'active' then 1 when status in ('arrived', 'ordered') then 2 else 3 end";

        $page = self::inTab($student->preorders(), $tab)
            ->when($search, fn (Builder $query, string $words) => self::matching($query, $words))
            ->with(['product.mainPhoto', 'product.variants', 'product.packs', 'variant.product', 'order', 'slip'])
            ->orderByRaw($rank)
            ->latest('id')
            ->paginate(self::PER_PAGE)
            ->withQueryString()
            ->through(fn (Preorder $preorder): array => [
                ...CancelPreorderByStudent::row($preorder, CancelPreorderByStudent::slipInfo($preorder->slip)),
                // Arrived and not bought yet: Add to Cart opens the store's window.
                'product' => $preorder->status === PreorderStatus::Arrived ? StorefrontProduct::tile($preorder->product) : null,
            ]);

        return [
            'preorders' => $page,
            'counts' => collect(self::TABS)->mapWithKeys(fn (string $each): array => [$each => self::inTab($student->preorders(), $each)->count()])->all(),
            'filters' => ['tab' => $tab, 'search' => $search],
        ];
    }

    /**
     * To Pay: waiting and its slip not paid yet. Waiting to Arrive: all that
     * wait, paid or not. Arrived: ready to pick up, arrived or ordered.
     *
     * @param  HasMany<Preorder, User>|Builder  $query
     * @return HasMany<Preorder, User>|Builder
     */
    private static function inTab(HasMany|Builder $query, string $tab): HasMany|Builder
    {
        return match ($tab) {
            'to_pay' => $query->where('status', PreorderStatus::Active)->whereHas('slip', fn (Builder $slip) => $slip->whereNull('paid_at')),
            'waiting' => $query->where('status', PreorderStatus::Active),
            'arrived' => $query->whereIn('status', self::ARRIVED),
            'cancelled' => $query->whereIn('status', self::CLOSED),
            default => $query,
        };
    }

    /**
     * The item's name, or its slip number ("PR-0062" or "62").
     */
    private static function matching(Builder $query, string $words): Builder
    {
        $slipId = preg_match('/^(?:PR-?)?0*(\d+)$/i', $words, $match) === 1 ? (int) $match[1] : null;

        return $query->where(fn (Builder $either) => $either
            ->whereHas('product', fn (Builder $product) => $product->whereLike('name', '%'.$words.'%'))
            ->when($slipId !== null, fn (Builder $bySlip) => $bySlip->orWhereHas('slip', fn (Builder $slip) => $slip->whereKey($slipId))));
    }
}
