<?php

namespace App\Http\Requests;

use App\Enums\ProductStatus;
use App\Models\CartItem;
use App\Models\ProductPack;
use App\Models\ProductVariant;
use App\Services\Shop\ShopPrice;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Validator;

/**
 * Another size or color, or piece or pack, for a line in the student's cart
 * (9 Dec 2026). Only one of the same item's sizes, colors and packs can be
 * chosen; whether there is enough stock is checked by the cart.
 */
class ChangeCartChoiceRequest extends FormRequest
{
    private ?ProductVariant $variant = null;

    private ?ProductPack $pack = null;

    public function authorize(): bool
    {
        // Another student's line is not found, as on the other cart routes.
        abort_unless($this->line()->user_id === $this->user()->id, 404);

        return true;
    }

    /**
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'product_variant_id' => ['required', 'integer'],
            'product_pack_id' => ['nullable', 'integer'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'product_variant_id.required' => 'Choose the size or color first.',
            'product_variant_id.integer' => 'Choose one of this item\'s sizes or colors.',
            'product_pack_id.integer' => 'Choose one of the packs shown.',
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

                $problem = $this->read();

                if ($problem !== null) {
                    $validator->errors()->add('product_variant_id', $problem);
                }
            },
        ];
    }

    public function line(): CartItem
    {
        $line = $this->route('cartItem');

        return $line instanceof CartItem ? $line : abort(404);
    }

    public function variant(): ProductVariant
    {
        return $this->variant ?? abort(422);
    }

    public function pack(): ?ProductPack
    {
        return $this->pack;
    }

    /**
     * Keeps the new choice, or says why it cannot be chosen.
     */
    private function read(): ?string
    {
        $line = $this->line()->loadMissing('variant.product.variants', 'variant.product.packs');
        $product = $line->variant->product;

        if ($line->set_key !== null) {
            return 'The sizes of a uniform set cannot be changed here. Remove the set and add it again.';
        }

        if (! ShopPrice::canBuy($product)) {
            return "{$product->name} cannot be bought right now.";
        }

        $variant = $product->variants->find($this->integer('product_variant_id'));

        // A Draft size or color is not sold yet.
        if ($variant === null || $variant->status === ProductStatus::Draft) {
            return "Choose one of the sizes or colors of {$product->name}.";
        }

        $packId = $this->integer('product_pack_id');
        $pack = $packId === 0 ? null : $product->packs->where('sold_to_students', true)->find($packId);

        if ($packId !== 0 && $pack === null) {
            return "Choose one of the packs of {$product->name}.";
        }

        $variant->setRelation('product', $product);

        if ($pack === null && ShopPrice::perPiece($variant) === null) {
            return "{$product->name} is sold by the pack only. Choose a pack.";
        }

        $this->variant = $variant;
        $this->pack = $pack;

        return null;
    }
}
