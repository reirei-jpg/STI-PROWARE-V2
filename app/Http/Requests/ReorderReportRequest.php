<?php

namespace App\Http\Requests;

use App\Services\Stock\ReorderList;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/**
 * Reorder Products' filters, read from the page address: the status
 * (Out of stock, Reorder now or On order; all when empty) and a search by
 * product name or eStore item code.
 */
class ReorderReportRequest extends FormRequest
{
    /**
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'status' => ['nullable', Rule::in(ReorderList::STATUSES)],
            'search' => ['nullable', 'string', 'max:120'],
            'page' => ['nullable', 'integer', 'min:1'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'status.in' => 'Choose Items to Reorder, Out of Stock, Below Reorder Point or Awaiting Delivery.',
            'search.max' => 'The search may not be longer than 120 characters.',
        ];
    }

    public function status(): ?string
    {
        return $this->filled('status') ? $this->string('status')->toString() : null;
    }

    public function search(): ?string
    {
        $search = trim((string) $this->input('search', ''));

        return $search === '' ? null : $search;
    }
}
