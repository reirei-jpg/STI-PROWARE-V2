<?php

namespace App\Http\Requests;

use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/**
 * Stock Adjustments filters, read from the page address (1 Dec 2026): a
 * search by product or item code, and the product opened with View or Edit
 * (its sizes and stock are loaded then).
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
            'product' => ['nullable', 'integer', Rule::exists('products', 'id')],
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
            'product.exists' => 'That product was not found. Choose one from the list.',
            'product.integer' => 'Choose a product from the list.',
        ];
    }

    public function search(): ?string
    {
        $search = trim((string) $this->input('search', ''));

        return $search === '' ? null : $search;
    }
}
