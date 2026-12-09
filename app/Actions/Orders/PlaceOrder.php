<?php

namespace App\Actions\Orders;

use App\Enums\LowerPriceReason;
use App\Enums\OrderStatus;
use App\Enums\UserRole;
use App\Models\CartItem;
use App\Models\Order;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\User;
use App\Notifications\OrderPlaced;
use App\Services\Shop\BuyerLimit;
use App\Services\Shop\ProductBuyerLimit;
use App\Services\Shop\ShopPrice;
use App\Services\Shop\UniformSetPrice;
use App\Services\Shop\Wishlist;
use App\Services\Stock\LowStockAlerts;
use App\Services\Stock\Units;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Illuminate\Validation\ValidationException;

/**
 * Turns the ticked items in a buyer's cart into an order: checks that each
 * item can still be bought and enough is on the shelf, keeps each line with
 * today's price, removes them from the cart (unticked items stay) and the
 * wishlist, and tells the Specialist. The order does not hold stock: whoever pays first gets it
 * (HandleOrderBySpecialist::release). The student's course/section is kept for the
 * issuance slip. A uniform set's two pieces are ordered at their own
 * prices and keep the set's name.
 */
class PlaceOrder
{
    /** Ordered from the wishlist (its ticked items), not the cart: the reasons say so. */
    private bool $fromWishlist = false;

    public function __construct(private LowStockAlerts $lowStockAlerts) {}

    /**
     * @param  Collection<int, CartItem>|null  $lines  lines to order instead of the cart's ticked ones (not saved: the
     *                                                 wishlist's ticked items, 10 Dec 2026); the cart is left as it is
     */
    public function handle(User $student, ?string $section = null, ?Collection $lines = null): Order
    {
        $this->fromWishlist = $lines !== null;
        $section = $section === null || trim($section) === '' ? null : trim($section);

        if ($section !== null && $section !== $student->section) {
            $student->forceFill(['section' => $section])->save();
        }

        $order = DB::transaction(function () use ($student, $section, $lines): Order {
            $cart = $lines ?? $student->cartItems()->where('selected', true)->with(['variant.product', 'pack.product', 'uniformSet'])->orderBy('id')->get();

            if ($cart->isEmpty()) {
                throw ValidationException::withMessages(['cart' => $this->fromWishlist || $student->cartItems()->exists()
                    ? 'Tick the items you want to order.'
                    : 'Your cart is empty.']);
            }

            // Lock the variants so two students cannot take the last pieces.
            $variants = ProductVariant::query()
                ->with('product')
                ->whereKey($cart->pluck('product_variant_id')->unique()->all())
                ->lockForUpdate()
                ->get()
                ->keyBy('id');

            // The locked variants (fresh stock) for the set lines' prices too.
            $cart->each(fn (CartItem $line) => $line->setRelation('variant', $variants->get($line->product_variant_id)));
            $setPrices = UniformSetPrice::forCart($cart);

            $this->ensureCanBeOrdered($cart->all(), $variants->all(), $setPrices, BuyerLimit::for($student));
            $this->ensureWithinProductLimits($student, $cart->all(), $variants->all());

            $order = $student->orders()->create([
                'student_section' => $section ?? $student->section,
                'status' => OrderStatus::Placed,
                'total_centavos' => 0,
            ]);
            $order->forceFill(['number' => Order::numberFor($order->id)])->save();

            $total = 0;

            foreach ($cart as $line) {
                /** @var ProductVariant $variant */
                $variant = $variants->get($line->product_variant_id);
                $unitPrice = (int) ($line->set_key === null ? ShopPrice::perUnit($variant, $line->pack) : $setPrices[$line->id]);
                $normalPrice = ShopPrice::normalPerUnit($variant, $line->pack) ?? $unitPrice;
                $piecesPerUnit = $line->pack->pieces ?? 1;

                $item = $order->items()->create([
                    'product_id' => $variant->product_id,
                    'product_variant_id' => $variant->id,
                    'product_name' => $variant->product->name,
                    'variant_label' => $variant->choices === [] ? null : $variant->label(),
                    'set_name' => $line->set_key === null || $line->uniformSet === null || $line->set_for === null
                        ? null
                        : "{$line->uniformSet->displayName()} ({$line->set_for->label()})",
                    'set_key' => $line->set_key,
                    'unit_name' => $line->pack->name ?? 'Piece',
                    'pieces_per_unit' => $piecesPerUnit,
                    'quantity' => $line->quantity,
                    'unit_price_centavos' => $unitPrice,
                    // The regular price too, so a sale price shows as a discount.
                    'normal_unit_price_centavos' => $normalPrice,
                    'lower_price_reason' => $unitPrice < $normalPrice ? LowerPriceReason::Sale : null,
                    'line_total_centavos' => $unitPrice * $line->quantity,
                ]);

                $total += $item->line_total_centavos;
            }

            $order->forceFill(['total_centavos' => $total])->save();
            // Only what was ordered leaves the cart; unticked items stay for later.
            if ($lines === null) {
                $student->cartItems()->whereKey($cart->modelKeys())->delete();
            }
            Wishlist::removeOrdered($student, $variants);

            foreach ($variants as $variant) {
                $this->lowStockAlerts->check($variant);
            }

            return $order;
        });

        Notification::send(User::query()->where('role', UserRole::Specialist)->get(), new OrderPlaced($order));

        return $order;
    }

    /** "your cart", or "your selection" when ordering from the wishlist. */
    private function chosen(): string
    {
        return $this->fromWishlist ? 'your selection' : 'your cart';
    }

    private function removeIt(): string
    {
        return $this->fromWishlist ? 'Untick it to order the rest.' : 'Remove it from your cart.';
    }

    /**
     * "Order PW-0001 has been placed. Pay at the cashier with its issuance
     * slip, then claim your items at the PROWARE office." (website and phone app).
     */
    public static function message(Order $order): string
    {
        return "Order {$order->number} has been placed. Pay at the cashier with its issuance slip, then claim your items at the PROWARE office. First to pay, first served.";
    }

    /**
     * A product with a Most per buyer: what is ordered now, with the buyer's
     * other orders and preorders of it, stays within it (the limit may have
     * been set, or another order placed, since it was added to the cart).
     * Uniform sets are not limited.
     *
     * @param  array<int, CartItem>  $cart
     * @param  array<int, ProductVariant>  $variants  by id
     */
    private function ensureWithinProductLimits(User $student, array $cart, array $variants): void
    {
        /** @var array<int, array{product: Product, pieces: int}> $wanted */
        $wanted = [];

        foreach ($cart as $line) {
            $product = $variants[$line->product_variant_id]->product;

            if ($line->set_key !== null || $product->most_per_buyer === null) {
                continue;
            }

            $wanted[$product->id] = ['product' => $product, 'pieces' => ($wanted[$product->id]['pieces'] ?? 0) + $line->pieces()];
        }

        foreach ($wanted as ['product' => $product, 'pieces' => $pieces]) {
            $taken = ProductBuyerLimit::taken($student, $product, withCart: false);

            if ($taken + $pieces > (int) $product->most_per_buyer) {
                $already = $taken === 0 ? '' : ' You already have '.Units::count($taken, 'Piece').' in your orders or preorders.';

                throw ValidationException::withMessages(['cart' => 'Each buyer can get at most '.Units::count((int) $product->most_per_buyer, 'Piece')." of {$product->name}, and {$this->chosen()} has ".Units::count($pieces, 'Piece').'.'.$already.' Lower the quantity'.($this->fromWishlist ? '.' : ' in your cart.')]);
            }
        }
    }

    /**
     * Every item must still be for sale at a price (a set as a whole, with
     * both its pieces ticked), and the pieces asked for each size or color
     * must be free to sell (not held for other orders). No line can hold more
     * than the buyer's limit (it may have been lowered since it was added).
     *
     * @param  array<int, CartItem>  $cart
     * @param  array<int, ProductVariant>  $variants  locked, by id
     * @param  array<int, int|null>  $setPrices  today's price per piece of set lines, by line id
     * @param  int  $limit  the most of one item this buyer can get
     */
    private function ensureCanBeOrdered(array $cart, array $variants, array $setPrices, int $limit): void
    {
        $piecesWanted = [];
        $linesPerSet = collect($cart)->whereNotNull('set_key')->countBy('set_key');

        foreach ($cart as $line) {
            $variant = $variants[$line->product_variant_id];
            $name = $variant->displayName();

            if ($line->set_key !== null && (($setPrices[$line->id] ?? null) === null || $linesPerSet->get($line->set_key) !== 2)) {
                throw ValidationException::withMessages(['cart' => ($line->uniformSet?->displayName() ?? 'A uniform set').' is no longer for sale as it is. '.$this->removeIt()]);
            }

            if (! ShopPrice::canBuy($variant->product) || $variant->isDraft() || ShopPrice::perUnit($variant, $line->pack) === null) {
                throw ValidationException::withMessages(['cart' => "{$name} is no longer for sale. {$this->removeIt()}"]);
            }

            if ($line->quantity > $limit) {
                throw ValidationException::withMessages(['cart' => 'You can get at most '.number_format($limit).' of one item, and '.$this->chosen().' has '.number_format($line->quantity).' of '.($line->set_key === null ? $name : ($line->uniformSet?->displayName() ?? 'a uniform set')).'. Lower the quantity, or contact the PROWARE office to get more.']);
            }

            $piecesWanted[$variant->id] = ($piecesWanted[$variant->id] ?? 0) + $line->pieces();
        }

        foreach ($piecesWanted as $variantId => $pieces) {
            $variant = $variants[$variantId];
            $free = $variant->freeToSell();

            if ($pieces > $free) {
                throw ValidationException::withMessages(['cart' => $free === 0
                    ? "{$variant->displayName()} is out of stock. {$this->removeIt()}"
                    : 'Only '.Units::count($free, 'Piece')." of {$variant->displayName()} ".($free === 1 ? 'is' : 'are').' left. '.($this->fromWishlist ? 'Lower the quantity.' : 'Change your cart.')]);
            }
        }
    }
}
