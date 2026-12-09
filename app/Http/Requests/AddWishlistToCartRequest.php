<?php

namespace App\Http\Requests;

use App\Enums\ProductStatus;
use App\Models\ProductPack;
use App\Models\ProductVariant;
use App\Models\WishlistItem;
use App\Services\Shop\ShopPrice;
use App\Services\Shop\Wishlist;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Validator;

/**
 * Add the ticked items of My Wishlist to the cart together (9 Dec 2026),
 * each with the size and color chosen there, by the piece or a pack, and how
 * many. Whether there is enough stock is checked by the cart.
 */
class AddWishlistToCartRequest extends FormRequest
{
    /** @var list<array{variant: ProductVariant, pack: ProductPack|null, quantity: int}> */
    private array $lines = [];

    /**
     * A very long number still counts as a number, so the buyer is told how
     * many are left (as in AddToCartRequest).
     */
    protected function prepareForValidation(): void
    {
        $items = $this->input('items');

        if (! is_array($items)) {
            return;
        }

        $this->merge(['items' => array_map(
            fn (mixed $item): mixed => is_array($item) && is_string($item['quantity'] ?? null) && preg_match('/^\d{10,}$/', $item['quantity']) === 1
                ? [...$item, 'quantity' => '999999999']
                : $item,
            array_values($items),
        )]);
    }

    /**
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'items' => ['required', 'array', 'min:1', 'max:'.Wishlist::MAX_ITEMS],
            'items.*' => ['required', 'array'],
            'items.*.wishlist_item_id' => ['required', 'integer', 'distinct'],
            'items.*.product_variant_id' => ['required', 'integer'],
            'items.*.product_pack_id' => ['nullable', 'integer'],
            'items.*.quantity' => ['required', 'integer', 'min:1'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'items.required' => 'Select at least one item.',
            'items.array' => 'Select at least one item.',
            'items.min' => 'Select at least one item.',
            'items.max' => 'At most '.Wishlist::MAX_ITEMS.' items can be added at once.',
            'items.*.product_variant_id.required' => 'Choose the size and color first.',
            'items.*.quantity.required' => 'Enter how many you want.',
            'items.*.quantity.integer' => 'Enter a whole number.',
            'items.*.quantity.min' => 'The quantity must be at least 1.',
        ];
    }

    /**
     * @return array<int, callable(Validator): void>
     */
    public function after(): array
    {
        return [
            function (Validator $validator): void {
                if ($validator->errors()->isNotEmpty()) {
                    return;
                }

                /** @var list<array{wishlist_item_id: int|string, product_variant_id: int|string, product_pack_id?: int|string|null, quantity: int|string}> $items */
                $items = $this->input('items');
                $saved = $this->user()->wishlistItems()
                    ->whereKey(array_column($items, 'wishlist_item_id'))
                    ->with(['product.variants', 'product.packs'])
                    ->get()
                    ->keyBy('id');

                foreach ($items as $index => $item) {
                    $problem = $this->read($saved->get((int) $item['wishlist_item_id']), $item);

                    if ($problem !== null) {
                        $validator->errors()->add("items.{$index}.product_variant_id", $problem);
                    }
                }
            },
        ];
    }

    /**
     * The lines to add, in the order sent.
     *
     * @return list<array{variant: ProductVariant, pack: ProductPack|null, quantity: int}>
     */
    public function lines(): array
    {
        return $this->lines;
    }

    /**
     * The wishlist items the lines are for, in the same order.
     *
     * @return list<int>
     */
    public function wishlistItemIds(): array
    {
        return array_map(intval(...), array_column($this->input('items'), 'wishlist_item_id'));
    }

    /**
     * Keeps the line, or says why it cannot be added.
     *
     * @param  array{product_variant_id: int|string, product_pack_id?: int|string|null, quantity: int|string}  $item
     */
    private function read(?WishlistItem $saved, array $item): ?string
    {
        if ($saved === null) {
            return 'This item is no longer in your wishlist.';
        }

        $product = $saved->product;

        if (! ShopPrice::canBuy($product)) {
            return "{$product->name} cannot be bought right now.";
        }

        $variant = $product->variants->find((int) $item['product_variant_id']);

        // A Draft size or color is not sold yet.
        if ($variant === null || $variant->status === ProductStatus::Draft) {
            return "Choose one of the sizes or colors of {$product->name}.";
        }

        $variant->setRelation('product', $product);
        $packId = (int) ($item['product_pack_id'] ?? 0);
        $pack = $packId === 0 ? null : $product->packs->where('sold_to_students', true)->find($packId);

        if ($packId !== 0 && $pack === null) {
            return "Choose one of the packs of {$product->name}.";
        }

        if ($pack === null && ShopPrice::perPiece($variant) === null) {
            return "{$product->name} is sold by the pack only. Choose a pack.";
        }

        $this->lines[] = ['variant' => $variant, 'pack' => $pack, 'quantity' => (int) $item['quantity']];

        return null;
    }
}
