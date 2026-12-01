<?php

namespace App\Http\Requests;

use App\Enums\StockCorrectionReason;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Services\Stock\StockCost;
use App\Services\Stock\Units;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

/**
 * Stock Adjustments > Edit (1 Dec 2026): one product's sizes or colors
 * adjusted at once, with one Reason (Other: what happened, typed). For Damaged, Lost and
 * Returned to Head Office each size gets the pieces to take out; for Recount
 * and Other, the count on the shelf; a count that goes up asks why there are
 * more pieces. Only the sizes with a number are sent.
 */
class StoreStockCorrectionRequest extends FormRequest
{
    /**
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        $product = $this->route('product');

        return [
            // Free uniforms are recorded on the Free Uniforms page.
            'reason' => ['required', Rule::enum(StockCorrectionReason::class)->except([StockCorrectionReason::GivenFree])],
            // Other asks what happened (as on V1); a count that goes up asks
            // why there are more pieces (checked below).
            'note' => [
                Rule::requiredIf($this->input('reason') === StockCorrectionReason::Other->value),
                'nullable',
                'string',
                'min:5',
                'max:200',
            ],
            'items' => ['required', 'array', 'min:1', 'max:200'],
            'items.*.product_variant_id' => [
                'required',
                'integer',
                'distinct',
                Rule::exists('product_variants', 'id')->where('product_id', $product instanceof Product ? $product->id : 0),
            ],
            'items.*.amount' => ['required', 'integer', $this->removesPieces() ? 'min:1' : 'min:0', 'max:1000000'],
            // Pesos per piece, for a count that adds pieces (checked below).
            'items.*.unit_cost' => ['nullable', 'numeric', 'min:0.01', 'max:'.SaveProductRequest::MAX_PRICE_PESOS],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'reason.required' => 'Choose the reason for the adjustment.',
            'reason.enum' => 'Choose one of the reasons. Free uniforms are recorded on the Free Uniforms page.',
            'note.required' => 'Describe what happened, since the reason is Other.',
            'note.min' => 'Write at least 5 characters.',
            'note.max' => 'The description can have at most 200 characters.',
            'items.required' => 'Enter a number for at least one size or color.',
            'items.min' => 'Enter a number for at least one size or color.',
            'items.*.product_variant_id.exists' => 'Choose one of this product\'s sizes or colors.',
            'items.*.product_variant_id.distinct' => 'Each size or color can be adjusted once.',
            'items.*.amount.required' => 'Enter a number of pieces.',
            'items.*.amount.integer' => 'Enter a whole number of pieces.',
            'items.*.amount.min' => $this->removesPieces() ? 'Take out at least 1 piece.' : 'The count cannot be below 0.',
            'items.*.amount.max' => 'Enter at most 1,000,000 pieces.',
            'items.*.unit_cost.numeric' => 'Enter the eStore price per piece, e.g. 250 or 18.50.',
            'items.*.unit_cost.min' => 'The eStore price per piece must be more than ₱0.',
            'items.*.unit_cost.max' => 'The eStore price per piece cannot be more than ₱100,000.00.',
        ];
    }

    /**
     * Each size must change, cannot lose more pieces than it has, cannot
     * keep fewer than are held for orders and arrived preorders. Pieces
     * added need a reason typed (why there are more) and take the size's last
     * eStore price per piece; a size never delivered needs it typed.
     *
     * @return array<int, callable(Validator): void>
     */
    public function after(): array
    {
        return [
            function (Validator $validator): void {
                if ($validator->errors()->isNotEmpty()) {
                    return;
                }

                $variants = ProductVariant::query()->findMany(collect($this->input('items'))->pluck('product_variant_id'))->keyBy('id');
                $addsPieces = false;

                foreach ((array) $this->input('items') as $index => $item) {
                    $variant = $variants->get((int) $item['product_variant_id']);

                    if ($variant === null) {
                        continue;
                    }

                    $stock = $variant->stock_on_hand;
                    $amount = (int) $item['amount'];
                    $after = $this->removesPieces() ? $stock - $amount : $amount;
                    $held = $variant->held_pieces + $variant->preorder_held_pieces;

                    if ($this->removesPieces() && $amount > $stock) {
                        $validator->errors()->add("items.{$index}.amount", 'Only '.Units::count($stock, 'Piece').($stock === 1 ? ' is' : ' are').' in stock.');
                    } elseif (! $this->removesPieces() && $after === $stock) {
                        $validator->errors()->add("items.{$index}.amount", 'The stock is already '.Units::count($stock, 'Piece').', so nothing would change.');
                    } elseif ($after < $held) {
                        $validator->errors()->add("items.{$index}.amount", Units::count($held, 'Piece').($held === 1 ? ' is' : ' are').' held for orders and arrived preorders, so the shelf cannot have fewer. Cancel those first, or count again.');
                    } elseif ($after > $stock) {
                        $addsPieces = true;

                        if (! self::isPrice($item['unit_cost'] ?? null) && StockCost::lastPieceCost($variant->id) === null) {
                            $validator->errors()->add("items.{$index}.unit_cost", 'This size was never delivered, so enter the eStore price per piece of the '.Units::count($after - $stock, 'Piece').' being added.');
                        }
                    }
                }

                if ($addsPieces && trim((string) $this->input('note')) === '') {
                    $validator->errors()->add('note', 'Write why there are more pieces, e.g. Found 1 in the back room.');
                }
            },
        ];
    }

    private static function isPrice(mixed $value): bool
    {
        return is_numeric($value) && (float) $value > 0;
    }

    public function reason(): StockCorrectionReason
    {
        return StockCorrectionReason::from((string) $this->input('reason'));
    }

    /**
     * What happened (Other) or why there are more pieces, as typed; null
     * when nothing was asked.
     */
    public function note(): ?string
    {
        $note = trim((string) $this->input('note'));

        return $note === '' ? null : $note;
    }

    /**
     * Each size to adjust: pieces to take out or the count on the shelf, and
     * the eStore price per piece in centavos for pieces added (as typed, else
     * the size's last one).
     *
     * @return list<array{variant: ProductVariant, amount: int, centavos_per_piece: int|null}>
     */
    public function adjustments(): array
    {
        $items = collect((array) $this->input('items'));
        $variants = ProductVariant::query()->findMany($items->pluck('product_variant_id'))->keyBy('id');

        return $items->map(fn (array $item): array => [
            'variant' => $variants->get((int) $item['product_variant_id']),
            'amount' => (int) $item['amount'],
            'centavos_per_piece' => self::isPrice($item['unit_cost'] ?? null)
                ? (int) round((float) $item['unit_cost'] * 100)
                : StockCost::lastPieceCost((int) $item['product_variant_id']),
        ])->values()->all();
    }

    /**
     * Damaged, Lost and Returned to Head Office take pieces out; Recount and
     * Other set the count on the shelf.
     */
    private function removesPieces(): bool
    {
        return StockCorrectionReason::tryFrom((string) $this->input('reason'))?->removesPieces() ?? true;
    }
}
