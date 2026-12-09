<?php

namespace App\Services\Shop;

use App\Enums\ProductStatus;
use App\Models\CartItem;
use App\Models\Product;
use App\Models\ProductPack;
use App\Models\ProductVariant;
use App\Models\User;
use App\Models\WishlistItem;
use App\Services\Stock\Units;
use App\Services\Storefront\StorefrontFeed;
use App\Services\Storefront\StorefrontProduct;
use Illuminate\Contracts\Database\Eloquent\Builder;
use Illuminate\Support\Arr;
use Illuminate\Validation\ValidationException;

/**
 * A buyer's wishlist (panel revision, 20 Nov 2026), the same on the website
 * and the phone: items to buy later, with the size or color chosen (or
 * none). It holds no stock and has no quantity: on the phone, Add to Cart
 * from it opens the item's picker; on the website the buyer ticks items,
 * chooses each one's size and color, and adds them together. Each item says how it is doing now (its price today,
 * how many are left, sold out, coming soon), so the buyer knows when to buy.
 *
 * @phpstan-type WishlistRow array{id: int, product_id: int, product_variant_id: int|null, product_name: string, variant_label: string|null, photo_url: string|null, price: array<string, mixed>, on_sale: bool, can_buy: bool, can_preorder: bool, status_text: string, status_tone: string, added_on: string|null, product: array<string, mixed>, choices?: array<string, mixed>|null}
 */
final class Wishlist
{
    /** The most items one wishlist can hold. */
    public const MAX_ITEMS = 100;

    /**
     * Add an item (with its size or color, if one was chosen). Choosing a
     * size replaces the same item saved without one.
     *
     * @throws ValidationException when the wishlist is full
     */
    public function add(User $buyer, Product $product, ?ProductVariant $variant): string
    {
        $item = new WishlistItem(['product_id' => $product->id, 'product_variant_id' => $variant?->id]);
        $item->setRelation('product', $product)->setRelation('variant', $variant);
        $name = $item->displayName();

        $exists = $buyer->wishlistItems()
            ->where('product_id', $product->id)
            ->where('product_variant_id', $variant?->id)
            ->exists();

        if ($exists) {
            return "{$name} is already in your wishlist.";
        }

        if ($variant !== null) {
            $buyer->wishlistItems()->where('product_id', $product->id)->whereNull('product_variant_id')->delete();
        }

        if ($buyer->wishlistItems()->count() >= self::MAX_ITEMS) {
            throw ValidationException::withMessages(['wishlist' => 'Your wishlist can have up to '.self::MAX_ITEMS.' items. Remove some first.']);
        }

        $buyer->wishlistItems()->create(['product_id' => $product->id, 'product_variant_id' => $variant?->id]);

        return "{$name} has been added to your wishlist.";
    }

    /**
     * The heart on a product's tile (website, 8 Dec 2026): one click saves the
     * item without a size, chosen later at Add to Cart; another takes it out,
     * whichever sizes of it were saved.
     *
     * @throws ValidationException when the wishlist is full
     */
    public function toggle(User $buyer, Product $product): string
    {
        return $buyer->wishlistItems()->where('product_id', $product->id)->delete() > 0
            ? "{$product->name} has been removed from your wishlist."
            : $this->add($buyer, $product, null);
    }

    public function remove(WishlistItem $item): string
    {
        $item->loadMissing(['product', 'variant']);
        $name = $item->displayName();
        $item->delete();

        return "{$name} has been removed from your wishlist.";
    }

    /**
     * Remove the ticked items; other buyers' items are never touched.
     *
     * @param  list<int>  $itemIds
     *
     * @throws ValidationException when none of them is in the wishlist anymore
     */
    public function removeMany(User $buyer, array $itemIds): string
    {
        $items = $buyer->wishlistItems()->whereKey($itemIds)->get();

        if ($items->isEmpty()) {
            throw ValidationException::withMessages(['wishlist' => 'These items are no longer in your wishlist.']);
        }

        if ($items->count() === 1) {
            return $this->remove($items->sole());
        }

        $buyer->wishlistItems()->whereKey($items->modelKeys())->delete();

        return "{$items->count()} items have been removed from your wishlist.";
    }

    /**
     * Once ordered or preordered, an item leaves the wishlist (9 Dec 2026):
     * the sizes or colors ordered, and the product when it was saved without
     * one. Its other saved sizes stay. Adding to the cart alone keeps it.
     *
     * @param  iterable<ProductVariant>  $ordered
     */
    public static function removeOrdered(User $buyer, iterable $ordered): void
    {
        $variants = collect($ordered);

        $buyer->wishlistItems()
            ->where(fn (Builder $items) => $items
                ->whereIn('product_variant_id', $variants->pluck('id')->unique())
                ->orWhere(fn (Builder $unchosen) => $unchosen
                    ->whereNull('product_variant_id')
                    ->whereIn('product_id', $variants->pluck('product_id')->unique())))
            ->delete();
    }

    /**
     * An item saved in one size or color but added to the cart in another now
     * has that one, so it leaves the wishlist when ordered. Saved without one,
     * it stays so; a size saved on its own is not saved twice.
     */
    public static function keepChoice(User $buyer, int $itemId, ProductVariant $variant): void
    {
        if ($buyer->wishlistItems()->where('product_variant_id', $variant->id)->doesntExist()) {
            $buyer->wishlistItems()->whereKey($itemId)->whereNotNull('product_variant_id')->update(['product_variant_id' => $variant->id]);
        }
    }

    /**
     * Up to 3 items by name, e.g. "1 pc of STI Cap (Black) and 2 pcs of STI
     * Mug have been added to your cart."; more are counted.
     *
     * @param  list<array{variant: ProductVariant, pack: ProductPack|null, quantity: int}>  $lines
     */
    public static function addedToCartMessage(array $lines): string
    {
        return count($lines) <= 3
            ? Cart::addedManyMessage($lines)
            : count($lines).' items have been added to your cart. Open the cart to place the order.';
    }

    /**
     * A cart line the buyer wants later: it goes to the wishlist (its size
     * or color) and leaves the cart. A uniform set cannot.
     *
     * @throws ValidationException for a uniform set, or a full wishlist
     */
    public function moveFromCart(CartItem $line): string
    {
        if ($line->set_key !== null) {
            throw ValidationException::withMessages(['wishlist' => 'A uniform set cannot be moved to the wishlist. Remove it instead.']);
        }

        $variant = $line->variant;
        $product = $variant->product;
        $this->add($line->student, $product, $variant);
        $line->delete();

        return "{$variant->displayName()} has been moved to your wishlist.";
    }

    /**
     * The buyer's wishlist, newest first. With choices (the website), each
     * item also has what its size, color and quantity can be chosen from.
     *
     * @return list<WishlistRow>
     */
    public static function view(User $buyer, bool $withChoices = false): array
    {
        $items = $buyer->wishlistItems()
            ->with(['product' => fn ($products) => $products->with($withChoices ? [...StorefrontFeed::RELATIONS, 'photos', 'options'] : StorefrontFeed::RELATIONS), 'variant'])
            ->latest('id')
            ->get();

        return array_values($items->map(fn (WishlistItem $item): array => $withChoices
            ? [...self::row($item), 'choices' => self::choices($buyer, $item)]
            : self::row($item))->all());
    }

    /**
     * What an item can be bought in now; null when nothing of it can be
     * added to the cart (out of stock, a preorder item, or not in the store).
     *
     * @return array<string, mixed>|null
     */
    private static function choices(User $buyer, WishlistItem $item): ?array
    {
        $product = $item->product;

        if (! ShopPrice::canBuy($product) || $item->variant?->isDraft() || ! $product->variants->contains(fn (ProductVariant $variant): bool => $variant->freeToSell() > 0)) {
            return null;
        }

        return [
            ...Arr::only(StorefrontProduct::details($product), ['options', 'variants', 'buy_packs']),
            'most_per_item' => BuyerLimit::for($buyer),
            'most_per_buyer' => $product->most_per_buyer,
            'per_buyer_left' => ProductBuyerLimit::left($buyer, $product),
        ];
    }

    /**
     * @return WishlistRow
     */
    private static function row(WishlistItem $item): array
    {
        $product = $item->product;
        $variant = $item->variant?->setRelation('product', $product);
        $inStore = $product->status !== ProductStatus::Draft && ($variant === null || ! $variant->isDraft());
        $tile = StorefrontProduct::tile($product);
        $comingSoon = $product->status === ProductStatus::Preorder;
        $canBuy = $inStore && ShopPrice::canBuy($product);
        $stock = $variant === null ? (int) $product->variants->sum(fn (ProductVariant $each): int => $each->freeToSell()) : $variant->freeToSell();
        $canPreorder = $inStore && ($variant === null ? $tile['accepts_preorders'] : $variant->canBePreordered());

        $price = $tile['price'];

        if ($variant !== null && $price['piece_centavos'] !== null) {
            $price = [...$price, 'piece_centavos' => $variant->normalPiecePrice(), 'piece_from' => false, 'sale_centavos' => $variant->salePiecePrice()];
        }

        [$text, $tone] = match (true) {
            ! $inStore => ['No longer in the store', 'slate'],
            $comingSoon => [$tile['accepts_preorders'] ? 'Coming soon · preorder it' : 'Coming soon', 'blue'],
            $stock === 0 => [$canPreorder ? 'Out of stock · preorder it' : 'Out of stock', 'red'],
            $stock <= $product->low_stock_alert_at => ['Only '.Units::count($stock, 'Piece').' left', 'amber'],
            default => [Units::count($stock, 'Piece').' left', 'green'],
        };

        return [
            'id' => $item->id,
            'product_id' => $product->id,
            'product_variant_id' => $variant?->id,
            'product_name' => $product->name,
            'variant_label' => $variant === null || $variant->choices === [] ? null : $variant->label(),
            'photo_url' => $tile['photo_url'],
            'price' => $price,
            'on_sale' => $inStore && ($price['sale_centavos'] ?? null) !== null,
            // Add to Cart (in stock) or Preorder opens the item's picker.
            'can_buy' => $canBuy && ! $comingSoon && $stock > 0,
            'can_preorder' => $canPreorder,
            'status_text' => $text,
            'status_tone' => $tone,
            'added_on' => $item->created_at?->toDateString(),
            // The store tile, so Add to Cart and Preorder open as in the store.
            'product' => $tile,
        ];
    }
}
