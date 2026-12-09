<?php

namespace App\Http\Requests;

use App\Services\Shop\MyOrdersPage;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/**
 * The tab and search of the website's My Orders (10 Dec 2026).
 */
class FilterMyOrdersRequest extends FormRequest
{
    /**
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'tab' => ['nullable', Rule::in(MyOrdersPage::TABS)],
            'search' => ['nullable', 'string', 'max:100'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'tab' => 'Choose All, To Pay, Ready to Claim, Released or Cancelled.',
            'search' => 'Search with 100 characters or fewer.',
        ];
    }

    public function tab(): string
    {
        return $this->filled('tab') ? $this->string('tab')->value() : 'all';
    }

    public function search(): ?string
    {
        $search = trim((string) $this->input('search', ''));

        return $search === '' ? null : $search;
    }
}
