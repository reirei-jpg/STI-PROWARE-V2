<?php

namespace App\Http\Requests;

use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;

/**
 * Remove the ticked lines of the student's cart together (9 Dec 2026).
 * Only the student's own lines are removed.
 */
class RemoveCartItemsRequest extends FormRequest
{
    /**
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'cart_item_ids' => ['required', 'array', 'min:1', 'max:500'],
            'cart_item_ids.*' => ['integer'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'cart_item_ids.required' => 'Select at least one item.',
            'cart_item_ids.array' => 'Select at least one item.',
            'cart_item_ids.min' => 'Select at least one item.',
        ];
    }

    /**
     * @return list<int>
     */
    public function cartItemIds(): array
    {
        return array_values(array_map(intval(...), (array) $this->input('cart_item_ids')));
    }
}
