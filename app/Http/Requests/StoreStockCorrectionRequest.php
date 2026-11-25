<?php

namespace App\Http\Requests;

use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Validation\Rule;

/**
 * Add Correction on Products > Corrections (25 Nov 2026): the same as the
 * Correct stock pop-up on a product's stock page, for any product, and the
 * reason is always typed (at least 5 characters).
 */
class StoreStockCorrectionRequest extends CorrectStockRequest
{
    /**
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            ...parent::rules(),
            'product_variant_id' => ['required', 'integer', Rule::exists('product_variants', 'id')],
            'note' => ['required', 'string', 'min:5', 'max:200'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            ...parent::messages(),
            'product_variant_id.exists' => 'Choose one of the product\'s variants.',
            'note.required' => 'Type the reason for the correction.',
            'note.min' => 'Write at least 5 characters.',
            'note.max' => 'The reason can have at most 200 characters.',
        ];
    }
}
