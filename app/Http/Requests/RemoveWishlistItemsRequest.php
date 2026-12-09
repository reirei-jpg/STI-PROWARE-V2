<?php

namespace App\Http\Requests;

use App\Services\Shop\Wishlist;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;

/**
 * Remove the ticked items of My Wishlist together. Only the buyer's own
 * items are removed.
 */
class RemoveWishlistItemsRequest extends FormRequest
{
    /**
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'wishlist_item_ids' => ['required', 'array', 'min:1', 'max:'.Wishlist::MAX_ITEMS],
            'wishlist_item_ids.*' => ['integer'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'wishlist_item_ids.required' => 'Select at least one item.',
            'wishlist_item_ids.array' => 'Select at least one item.',
            'wishlist_item_ids.min' => 'Select at least one item.',
        ];
    }

    /**
     * @return list<int>
     */
    public function wishlistItemIds(): array
    {
        return array_values(array_map(intval(...), (array) $this->input('wishlist_item_ids')));
    }
}
