<?php

namespace App\Http\Requests;

use App\Services\Stock\StockMovementLog;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Validation\Rule;

/**
 * Products > Stock Movements filters, read from the page address: the period
 * (as on the reports), the kind of entry (Received, Sold, Issued Free,
 * Adjustments; every kind when empty) and a search by product, item code,
 * note or the student given a free uniform.
 */
class FilterStockMovementsRequest extends SalesReportRequest
{
    /**
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            ...parent::rules(),
            'group' => ['nullable', Rule::in(array_keys(StockMovementLog::GROUPS))],
            'page' => ['nullable', 'integer', 'min:1'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            ...parent::messages(),
            'group.in' => 'Choose Received, Sold, Issued Free or Adjustments.',
            'search.max' => 'The search may not be longer than 120 characters.',
        ];
    }

    public function group(): ?string
    {
        return $this->filled('group') ? $this->string('group')->toString() : null;
    }
}
