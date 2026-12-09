<?php

namespace App\Http\Controllers;

use App\Enums\OrderStatus;
use App\Enums\PreorderStatus;
use App\Enums\StoreType;
use App\Http\Requests\FilterStorefrontRequest;
use App\Models\Order;
use App\Models\Preorder;
use App\Models\Product;
use App\Models\User;
use App\Services\Shop\BuyerLimit;
use App\Services\Storefront\StorefrontFeed;
use App\Services\Storefront\StorefrontProduct;
use App\Services\Storefront\StorefrontUniformSets;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

/**
 * The public storefront: anyone can browse; signing in is only asked for at
 * Add to Cart or Preorder. The sections are in StorefrontFeed, shared with
 * the phone app.
 */
class StorefrontController extends Controller
{
    public function home(FilterStorefrontRequest $request): Response
    {
        $search = $request->search();
        $find = $request->find();
        $show = $request->show();
        $type = $request->type();
        $view = $request->view();
        $buyer = $request->user()?->isBuyer() ? $request->user() : null;

        return Inertia::render('storefront/home', [
            'comingSoon' => StorefrontFeed::comingSoon($search, $view === 'preorder' ? StorefrontFeed::VIEW_ALL_LIMIT : 20),
            'onSale' => StorefrontFeed::onSale($search, $view === 'on_sale' ? StorefrontFeed::VIEW_ALL_LIMIT : 20),
            'uniformSets' => StorefrontUniformSets::all($search),
            // The most uniform sets this buyer can add at once (BuyerLimit).
            'mostPerItem' => BuyerLimit::for($request->user()),
            // The store pop-up: the sale, or what came back in stock when there is none.
            'salePopup' => fn (): ?array => StorefrontFeed::salePopup(),
            'spotlight' => fn (): array => StorefrontFeed::spotlight(),
            // The banner's changing cards; the banner shows only on the whole store.
            'deck' => fn (): array => $search === null && $view === null ? StorefrontFeed::deck() : [],
            'myOrders' => fn (): ?array => $buyer === null ? null : self::openOrders($buyer),
            // The pink hearts.
            'wishlistedIds' => fn (): array => $buyer === null ? [] : $buyer->wishlistItems()->distinct()->pluck('product_id')->all(),
            'types' => StoreType::options(),
            'merchandise' => Inertia::scroll(fn () => StorefrontFeed::merchandise($search, $show, $find, $type)
                ->paginate(20)
                ->withQueryString()
                ->through(StorefrontProduct::tile(...))),
            'filters' => [
                'search' => $search,
                'find' => $find,
                'show' => $show,
                'type' => $type?->value,
                'view' => $view,
            ],
        ]);
    }

    /**
     * What the banner tells a signed-in buyer: paid orders to pick up, orders
     * to pay, and preorders waiting for their items.
     *
     * @return array{ready: int, to_pay: int, preorders: int}
     */
    private static function openOrders(User $buyer): array
    {
        return [
            'ready' => Order::query()->whereBelongsTo($buyer, 'student')->where('status', OrderStatus::Paid)->count(),
            'to_pay' => Order::query()->whereBelongsTo($buyer, 'student')->where('status', OrderStatus::Placed)->count(),
            'preorders' => Preorder::query()->where('user_id', $buyer->id)->where('status', PreorderStatus::Active)->count(),
        ];
    }

    /**
     * Everything the view pop-up shows. Draft products do not exist for
     * students.
     */
    public function show(Request $request, Product $product): JsonResponse
    {
        return response()->json(StorefrontProduct::forStudents($product, $request->user()));
    }
}
