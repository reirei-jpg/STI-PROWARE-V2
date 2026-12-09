<?php

namespace App\Http\Middleware;

use App\Enums\OrderStatus;
use App\Enums\UserRole;
use App\Models\Order;
use App\Models\PurchaseOrderItem;
use App\Services\Deliveries\FollowUp;
use App\Services\NotificationRow;
use App\Services\Shop\CashierRecords;
use App\Services\Storefront\StorefrontFeed;
use Illuminate\Http\Request;
use Inertia\Middleware;

class HandleInertiaRequests extends Middleware
{
    /**
     * The root template that's loaded on the first page visit.
     *
     * @see https://inertiajs.com/server-side-setup#root-template
     *
     * @var string
     */
    protected $rootView = 'app';

    /**
     * Determines the current asset version.
     *
     * @see https://inertiajs.com/asset-versioning
     */
    public function version(Request $request): ?string
    {
        return parent::version($request);
    }

    /**
     * Define the props that are shared by default.
     *
     * @see https://inertiajs.com/shared-data
     *
     * @return array<string, mixed>
     */
    public function share(Request $request): array
    {
        return [
            ...parent::share($request),
            'name' => config('app.name'),
            'auth' => [
                'user' => $request->user(),
            ],
            'notifications' => fn (): ?array => $this->notifications($request),
            // A uniform set's two lines count as one.
            'cart_count' => fn (): ?int => $request->user()?->isBuyer()
                ? $request->user()->cartItems()->whereNull('set_key')->count() + $request->user()->cartItems()->whereNotNull('set_key')->distinct()->count('set_key')
                : null,
            'wishlist_count' => fn (): ?int => $request->user()?->isBuyer()
                ? $request->user()->wishlistItems()->count()
                : null,
            'menu_counts' => fn (): ?array => $this->menuCounts($request),
            // The store menu's live tags, on the buyers' pages (and the store for staff).
            'store_menu' => fn (): ?array => $request->user() === null || $request->user()->isBuyer() || $request->routeIs('home')
                ? StorefrontFeed::menuTags()
                : null,
        ];
    }

    /**
     * The badges on the staff sidebar (1 Dec 2026): what needs doing.
     * Orders: paid orders to release; Stock In: deliveries not complete after
     * the follow-up days; Products: delivered items not linked to a product;
     * Pending Payment: orders and preorder slips the cashier still has to
     * take payment for (preorder slips too since 6 Dec 2026).
     *
     * @return array<string, int>|null
     */
    private function menuCounts(Request $request): ?array
    {
        $role = $request->user()?->role;

        return match ($role) {
            UserRole::Specialist => [
                'orders' => Order::query()->where('status', OrderStatus::Paid)->count(),
                'stock_in' => FollowUp::dueOrders()->count(),
                'products' => self::unlinkedItems(),
            ],
            UserRole::SchoolAdmin => [
                'stock_in' => FollowUp::dueOrders()->count(),
                'products' => self::unlinkedItems(),
            ],
            UserRole::Cashier => [
                'awaiting_payment' => CashierRecords::awaitingCount(),
            ],
            default => null,
        };
    }

    private static function unlinkedItems(): int
    {
        return PurchaseOrderItem::query()->notLinkedToProduct()->distinct()->count('item_code');
    }

    /**
     * The signed-in user's latest notifications for the bell in the top bar:
     * uploaded orders for the School Admin; delivery, stock, sale and new
     * order notices for the Specialist; order and preorder notices for a
     * student.
     *
     * The notification data is whatever the notification stored (see
     * e.g. PurchaseOrderUploaded), decoded from the
     * database.
     *
     * @return array{unread_count: int, recent: list<array{id: string, data: array<mixed>, read: bool, created_at: ?string}>}|null
     */
    private function notifications(Request $request): ?array
    {
        $user = $request->user();

        if ($user === null) {
            return null;
        }

        $recent = $user->notifications()
            ->latest()
            ->limit(10)
            ->get()
            ->map(NotificationRow::of(...))
            ->all();

        return [
            'unread_count' => $user->unreadNotifications()->count(),
            'recent' => array_values($recent),
        ];
    }
}
