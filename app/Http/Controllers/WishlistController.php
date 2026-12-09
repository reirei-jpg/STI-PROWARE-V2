<?php

namespace App\Http\Controllers;

use App\Actions\Orders\PlaceOrder;
use App\Enums\ProductStatus;
use App\Http\Requests\AddToWishlistRequest;
use App\Http\Requests\AddWishlistToCartRequest;
use App\Http\Requests\RemoveWishlistItemsRequest;
use App\Models\CartItem;
use App\Models\Product;
use App\Models\ProductPack;
use App\Models\ProductVariant;
use App\Models\User;
use App\Models\WishlistItem;
use App\Services\Shop\Cart;
use App\Services\Shop\Wishlist;
use App\Services\Stock\Units;
use Closure;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

/**
 * A buyer's wishlist (panel revision, 20 Nov 2026): Add to Wishlist from an
 * item's Add to Cart window, Move to wishlist from the cart, and the My
 * Wishlist page. The phone app has the same (Api\V1\WishlistController).
 */
class WishlistController extends Controller
{
    public function index(Request $request): Response
    {
        return Inertia::render('storefront/wishlist', [
            'items' => Wishlist::view($request->user(), withChoices: true),
        ]);
    }

    public function store(AddToWishlistRequest $request, Product $product, Wishlist $wishlist): RedirectResponse
    {
        return $this->respond(fn (): string => $wishlist->add($request->user(), $request->product(), $request->variant()));
    }

    /**
     * The heart on a product's tile: saves it or takes it out, no size needed.
     */
    public function toggle(Request $request, Product $product, Wishlist $wishlist): RedirectResponse
    {
        abort_if($product->status === ProductStatus::Draft, 404);

        return $this->respond(fn (): string => $wishlist->toggle($request->user(), $product));
    }

    public function destroy(Request $request, WishlistItem $wishlistItem, Wishlist $wishlist): RedirectResponse
    {
        abort_unless($wishlistItem->user_id === $request->user()->id, 404);

        return $this->respond(fn (): string => $wishlist->remove($wishlistItem));
    }

    /**
     * Add the ticked items to the cart: all of them, or none when one cannot
     * be added. They stay in the wishlist until they are ordered or removed.
     */
    public function addToCart(AddWishlistToCartRequest $request, Cart $cart): RedirectResponse
    {
        $lines = $request->lines();

        try {
            $cart->addMany($request->user(), $lines, fn (int $index, string $field): string => "items.{$index}.{$field}");
        } catch (ValidationException $refused) {
            throw ValidationException::withMessages($this->withCartCounts($request->user(), $lines, $refused->errors()));
        }

        foreach ($request->wishlistItemIds() as $index => $itemId) {
            Wishlist::keepChoice($request->user(), $itemId, $lines[$index]['variant']);
        }

        Inertia::flash('toast', ['type' => 'success', 'kind' => 'cart', 'message' => Wishlist::addedToCartMessage($lines)]);

        return back();
    }

    /**
     * The cart is not on this page, so a refusal also says what it already
     * has: "... (only 4 pcs left). Your cart already has 1 pc."
     *
     * @param  list<array{variant: ProductVariant, pack: ProductPack|null, quantity: int}>  $lines
     * @param  array<string, list<string>>  $errors
     * @return array<string, string>
     */
    private function withCartCounts(User $student, array $lines, array $errors): array
    {
        return collect($errors)->map(function (array $messages, string $field) use ($student, $lines): string {
            $variant = $lines[(int) explode('.', $field)[1]]['variant'];
            $pieces = $student->cartItems()->with('pack')->whereBelongsTo($variant, 'variant')->get()
                ->sum(fn (CartItem $item): int => $item->pieces());

            return $pieces === 0 || str_starts_with($messages[0], 'Your cart already has')
                ? $messages[0]
                : $messages[0].' Your cart already has '.Units::count($pieces, 'Piece').'.';
        })->all();
    }

    /**
     * Place Order straight from the wishlist (10 Dec 2026): the ticked items,
     * with the sizes and quantities chosen, become an order at once, checked
     * like the cart's Place Order. The cart is left as it is; the ordered
     * items leave the wishlist. The student lands on the issuance slip.
     */
    public function placeOrder(AddWishlistToCartRequest $request, PlaceOrder $placeOrder): RedirectResponse
    {
        $student = $request->user();
        $lines = collect($request->lines())->map(fn (array $line): CartItem => (new CartItem)
            ->forceFill([
                'user_id' => $student->id,
                'product_variant_id' => $line['variant']->id,
                'product_pack_id' => $line['pack']?->id,
                'quantity' => $line['quantity'],
                'selected' => true,
            ])
            ->setRelation('variant', $line['variant'])
            ->setRelation('pack', $line['pack'])
            ->setRelation('uniformSet', null));

        // A size changed here is the one saved, so the ordered item leaves the wishlist.
        foreach ($request->wishlistItemIds() as $index => $itemId) {
            Wishlist::keepChoice($student, $itemId, $request->lines()[$index]['variant']);
        }

        $order = $placeOrder->handle($student, null, $lines);

        Inertia::flash('toast', ['type' => 'success', 'message' => PlaceOrder::message($order)]);

        return to_route('my-orders.slip', $order);
    }

    /**
     * Remove the ticked items.
     */
    public function destroyMany(RemoveWishlistItemsRequest $request, Wishlist $wishlist): RedirectResponse
    {
        return $this->respond(fn (): string => $wishlist->removeMany($request->user(), $request->wishlistItemIds()));
    }

    /**
     * Move to wishlist, from the cart.
     */
    public function moveFromCart(Request $request, CartItem $cartItem, Wishlist $wishlist): RedirectResponse
    {
        abort_unless($cartItem->user_id === $request->user()->id, 404);

        return $this->respond(fn (): string => $wishlist->moveFromCart($cartItem));
    }

    /**
     * What happened, or why it was refused, as a toast.
     *
     * @param  Closure(): string  $step
     */
    private function respond(Closure $step): RedirectResponse
    {
        try {
            Inertia::flash('toast', ['type' => 'success', 'kind' => 'wishlist', 'message' => $step()]);
        } catch (ValidationException $refused) {
            Inertia::flash('toast', ['type' => 'error', 'message' => $refused->validator->errors()->first()]);
        }

        return back();
    }
}
