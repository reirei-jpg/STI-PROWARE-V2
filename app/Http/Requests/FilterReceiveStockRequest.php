<?php

namespace App\Http\Requests;

use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Validation\Rule;

/**
 * Stock In > Receive Stock filters, read from the page address (1 Dec 2026):
 * which card is chosen (Awaiting Delivery by default, Delayed Deliveries or
 * Received), the period of the received deliveries (as on the reports) and a
 * search by Order #, SI # or DR #.
 */
class FilterReceiveStockRequest extends SalesReportRequest
{
    /** The cards, the first one opening by default. */
    public const SHOW = ['awaiting', 'delayed', 'received'];

    /**
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            ...parent::rules(),
            'show' => ['nullable', Rule::in(self::SHOW)],
            'search' => ['nullable', 'string', 'max:40'],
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
            'show.in' => 'Choose Awaiting Delivery, Delayed Deliveries or Received.',
            'search.max' => 'The search may not be longer than 40 characters.',
        ];
    }

    public function show(): string
    {
        return $this->string('show')->toString() ?: self::SHOW[0];
    }

    /**
     * An Order #, SI # or DR # to look for ("#30722" finds 30722).
     */
    public function search(): ?string
    {
        $search = trim(ltrim(trim((string) $this->input('search', '')), '#'));

        return $search === '' ? null : $search;
    }
}
