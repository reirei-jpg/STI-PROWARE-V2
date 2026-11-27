<?php

namespace App\Http\Requests;

use App\Services\Reports\CancelledReport;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Validation\Rule;

/**
 * Sales Reports > Cancelled filters, read from the page address: the
 * period (as on Sales Reports), Orders or Preorders (both when empty) and
 * a search by number, buyer or item.
 */
class CancelledReportRequest extends SalesReportRequest
{
    /**
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            ...parent::rules(),
            'type' => ['nullable', Rule::in(CancelledReport::TYPES)],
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
            'type.in' => 'Choose Cancelled Orders or Cancelled Preorders.',
            'search.max' => 'The search may not be longer than 120 characters.',
        ];
    }

    public function type(): ?string
    {
        return $this->filled('type') ? $this->string('type')->toString() : null;
    }
}
