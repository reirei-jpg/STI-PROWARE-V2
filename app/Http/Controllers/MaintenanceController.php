<?php

namespace App\Http\Controllers;

use App\Enums\UserRole;
use App\Http\Requests\FilterAccountsRequest;
use App\Models\Setting;
use App\Models\User;
use App\Services\Auth\ManagedAccounts;
use App\Services\Auth\SignInLock;
use App\Services\Deliveries\FollowUp;
use App\Services\FreeUniforms\PromoRules;
use App\Services\Shop\BuyerLimit;
use App\Services\Stock\LowStockAlerts;
use App\Services\Stock\ReorderPoints;
use App\Services\Stock\SlowMoving;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

/**
 * The Specialist's Maintenance page, in three tabs (7 Dec 2026):
 *
 * - System Settings: values that change how PROWARE works without changing
 *   its code, each with who changed it last: Maximum Quantity per Item,
 *   Delayed Delivery Threshold, Head Office Lead Time, Free Uniform Group
 *   Size, Slow-Moving Threshold and Slow-Moving Review Period.
 * - User Accounts: the students and STI staff (ManagedAccounts), to reset a
 *   password or unlock an account.
 * - Purchase Limit Exceptions: the buyers allowed more of one item.
 */
class MaintenanceController extends Controller
{
    public function index(FilterAccountsRequest $request): Response
    {
        return Inertia::render('maintenance/index', [
            'tab' => $request->tab(),
            'accounts' => ManagedAccounts::list($request->user(), $request->show(), $request->search()),
            'filters' => ['show' => $request->show(), 'search' => $request->search()],
            'slowMovingPieces' => [
                'value' => SlowMoving::pieces(),
                'min' => SlowMoving::MIN_PIECES,
                'max' => SlowMoving::MAX_PIECES,
                ...Setting::lastChange(Setting::SLOW_MOVING_PIECES),
            ],
            'slowMovingDays' => [
                'value' => SlowMoving::days(),
                'min' => SlowMoving::MIN_DAYS,
                'max' => SlowMoving::MAX_DAYS,
                ...Setting::lastChange(Setting::SLOW_MOVING_DAYS),
            ],
            'followUpDays' => [
                'value' => FollowUp::days(),
                'choices' => FollowUp::CHOICES,
                ...Setting::lastChange(Setting::DELIVERY_FOLLOW_UP_DAYS),
            ],
            'mostPerItem' => [
                'value' => BuyerLimit::everyone(),
                'min' => BuyerLimit::MIN,
                'max' => BuyerLimit::MAX,
                'default' => BuyerLimit::DEFAULT,
                ...Setting::lastChange(Setting::MOST_PER_ITEM),
            ],
            // Buyers locked after 5 wrong passwords: unlocked here once it is surely them asking.
            'lockedAccounts' => SignInLock::lockedFor($request->user()),
            'buyersAllowedMore' => User::query()
                ->whereNotNull('most_per_item')
                ->orderBy('name')
                ->get(['id', 'name', 'email', 'most_per_item'])
                ->map(fn (User $buyer): array => ['id' => $buyer->id, 'name' => $buyer->name, 'email' => $buyer->email, 'most_per_item' => (int) $buyer->most_per_item])
                ->all(),
            'promoGroupSize' => [
                'value' => PromoRules::groupSize(),
                'min' => PromoRules::MIN_GROUP_SIZE,
                'max' => PromoRules::MAX_GROUP_SIZE,
                ...Setting::lastChange(Setting::PROMO_GROUP_SIZE),
            ],
            'reorderLeadDays' => [
                'value' => ReorderPoints::leadDays(),
                'min' => ReorderPoints::MIN_LEAD_DAYS,
                'max' => ReorderPoints::MAX_LEAD_DAYS,
                'default' => ReorderPoints::DEFAULT_LEAD_DAYS,
                ...Setting::lastChange(Setting::REORDER_LEAD_DAYS),
            ],
        ]);
    }

    /**
     * The days Head Office takes to deliver an eStore order. Every Reorder
     * Point is worked out again with it; sizes that reach theirs are warned.
     */
    public function updateReorderLeadDays(Request $request, ReorderPoints $reorderPoints, LowStockAlerts $lowStockAlerts): RedirectResponse
    {
        $min = ReorderPoints::MIN_LEAD_DAYS;
        $max = ReorderPoints::MAX_LEAD_DAYS;
        $message = "Enter a whole number of days from {$min} to {$max}.";
        $days = (int) $request->validate(
            ['lead_days' => ['required', 'integer', "between:{$min},{$max}"]],
            ['lead_days.required' => $message, 'lead_days.integer' => $message, 'lead_days.between' => $message],
        )['lead_days'];

        Setting::put(Setting::REORDER_LEAD_DAYS, $days, $request->user());

        // The suggestions use the new days; the Reorder Points set on Edit Product stay.
        foreach ($reorderPoints->refreshAll() as $variant) {
            $lowStockAlerts->check($variant);
        }

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => "Head Office Lead Time has been updated to {$days} ".($days === 1 ? 'day' : 'days').'.',
        ]);

        return back();
    }

    /**
     * After how many days from its Date Ordered a purchase order not
     * complete is shown to follow up with Head Office.
     */
    public function updateFollowUpDays(Request $request): RedirectResponse
    {
        // "14, 21, 30, 45 or 60"
        $choices = implode(', ', array_slice(FollowUp::CHOICES, 0, -1)).' or '.FollowUp::CHOICES[array_key_last(FollowUp::CHOICES)];
        $message = "Choose {$choices} days.";
        $days = (int) $request->validate(
            ['follow_up_days' => ['required', 'integer', 'in:'.implode(',', FollowUp::CHOICES)]],
            ['follow_up_days.in' => $message, 'follow_up_days.required' => $message, 'follow_up_days.integer' => $message],
        )['follow_up_days'];

        Setting::put(Setting::DELIVERY_FOLLOW_UP_DAYS, $days, $request->user());

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => "Delayed Delivery Threshold has been updated to {$days} days.",
        ]);

        return back();
    }

    /**
     * How many students must enroll together for each to get a free
     * uniform set. Groups already recorded stay as they are.
     */
    public function updatePromoGroupSize(Request $request): RedirectResponse
    {
        $min = PromoRules::MIN_GROUP_SIZE;
        $max = PromoRules::MAX_GROUP_SIZE;
        $size = (int) $request->validate(
            ['group_size' => ['required', 'integer', "between:{$min},{$max}"]],
            ['group_size.between' => "Choose {$min} to {$max} students.", 'group_size.required' => "Choose {$min} to {$max} students.", 'group_size.integer' => "Choose {$min} to {$max} students."],
        )['group_size'];

        Setting::put(Setting::PROMO_GROUP_SIZE, $size, $request->user());

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => "Free Uniform Group Size has been updated to {$size} students.",
        ]);

        return back();
    }

    /**
     * The most of one item every buyer can get at once (in the cart, per
     * uniform set line, and preordered per size). Buyers allowed more keep
     * their own number.
     */
    public function updateMostPerItem(Request $request): RedirectResponse
    {
        $most = (int) $request->validate(
            ['most_per_item' => ['required', 'integer', 'between:'.BuyerLimit::MIN.','.BuyerLimit::MAX]],
            self::mostMessages('most_per_item'),
        )['most_per_item'];

        Setting::put(Setting::MOST_PER_ITEM, $most, $request->user());

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => 'Maximum Quantity per Item has been updated to '.number_format($most).($most === 1 ? ' piece.' : ' pieces.'),
        ]);

        return back();
    }

    /**
     * An item that sold this many pieces or fewer is slow-moving; one that
     * sold more is fast-moving (SlowMoving).
     */
    public function updateSlowMovingPieces(Request $request): RedirectResponse
    {
        $message = 'Enter a whole number from '.SlowMoving::MIN_PIECES.' to '.SlowMoving::MAX_PIECES.'.';
        $pieces = (int) $request->validate(
            ['slow_moving_pieces' => ['required', 'integer', 'between:'.SlowMoving::MIN_PIECES.','.SlowMoving::MAX_PIECES]],
            ['slow_moving_pieces' => $message],
        )['slow_moving_pieces'];

        Setting::put(Setting::SLOW_MOVING_PIECES, $pieces, $request->user());

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => "Slow-Moving Threshold has been updated to {$pieces} ".($pieces === 1 ? 'piece.' : 'pieces.'),
        ]);

        return back();
    }

    /**
     * The days of sales reviewed for slow-moving items, where no period is
     * chosen on the page.
     */
    public function updateSlowMovingDays(Request $request): RedirectResponse
    {
        $message = 'Enter a whole number of days from '.SlowMoving::MIN_DAYS.' to '.SlowMoving::MAX_DAYS.'.';
        $days = (int) $request->validate(
            ['slow_moving_days' => ['required', 'integer', 'between:'.SlowMoving::MIN_DAYS.','.SlowMoving::MAX_DAYS]],
            ['slow_moving_days' => $message],
        )['slow_moving_days'];

        Setting::put(Setting::SLOW_MOVING_DAYS, $days, $request->user());

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => "Slow-Moving Review Period has been updated to {$days} ".($days === 1 ? 'day.' : 'days.'),
        ]);

        return back();
    }

    /**
     * Let one buyer get more of one item than everyone else (e.g. 500
     * shirts for an event), found by their email.
     */
    public function allowBuyerMore(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'email' => ['required', 'string', 'email'],
            'most_per_item' => ['required', 'integer', 'between:'.BuyerLimit::MIN.','.BuyerLimit::MAX],
        ], [
            'email.required' => 'Enter the buyer\'s email.',
            'email.email' => 'Enter a valid email, e.g. delacruz.123456@sti.edu.ph.',
            ...self::mostMessages('most_per_item'),
        ]);

        $buyer = User::query()
            ->whereRaw('lower(email) = ?', [mb_strtolower(trim((string) $validated['email']))])
            ->whereIn('role', [UserRole::Student, UserRole::Employee])
            ->first();

        if ($buyer === null) {
            throw ValidationException::withMessages(['email' => 'No buyer has this email. Check it, or ask the buyer to register first.']);
        }

        $most = (int) $validated['most_per_item'];

        // "Allowed more": a number at or below everyone's limit would give them less.
        if ($most <= BuyerLimit::everyone()) {
            throw ValidationException::withMessages(['most_per_item' => 'Enter a number higher than '.number_format(BuyerLimit::everyone()).', the Maximum Quantity per Item.']);
        }

        $buyer->forceFill(['most_per_item' => $most])->save();

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => "{$buyer->name} can now order up to ".number_format($most).' pieces of one item.',
        ]);

        return back();
    }

    /**
     * The buyer goes back to the limit for everyone.
     */
    public function removeBuyerAllowance(User $buyer): RedirectResponse
    {
        abort_if($buyer->most_per_item === null, 404);

        $buyer->forceFill(['most_per_item' => null])->save();

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => "{$buyer->name}'s purchase limit exception has been removed.",
        ]);

        return back();
    }

    /**
     * @return array<string, string>
     */
    private static function mostMessages(string $field): array
    {
        $message = 'Enter a whole number from '.number_format(BuyerLimit::MIN).' to '.number_format(BuyerLimit::MAX).'.';

        return ["{$field}.required" => $message, "{$field}.integer" => $message, "{$field}.between" => $message];
    }
}
