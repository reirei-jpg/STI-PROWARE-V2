<?php

namespace App\Http\Requests;

use App\Enums\StockCorrectionReason;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/**
 * Products > Corrections filters, read from the page address: a search by
 * product, item code or reason, the kind of correction, and the product
 * chosen for Add Correction (its sizes and stock are loaded then).
 */
class FilterStockCorrectionsRequest extends FormRequest
{
    /**
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'search' => ['nullable', 'string', 'max:120'],
            'reason' => ['nullable', Rule::enum(StockCorrectionReason::class)],
            'add' => ['nullable', 'integer', Rule::exists('products', 'id')],
            'page' => ['nullable', 'integer', 'min:1'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'search.max' => 'The search may not be longer than 120 characters.',
            'reason.enum' => 'Choose one of the kinds of correction.',
            'add.exists' => 'That product was not found. Choose one from the list.',
            'add.integer' => 'Choose a product from the list.',
        ];
    }

    public function search(): ?string
    {
        $search = trim((string) $this->input('search', ''));

        return $search === '' ? null : $search;
    }

    public function reason(): ?StockCorrectionReason
    {
        return $this->filled('reason') ? StockCorrectionReason::from($this->string('reason')->toString()) : null;
    }
}
