<?php

namespace App\Http\Requests;

use App\Services\Shop\SpecialistOrders;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Validation\Rule;

/**
 * The Specialist's Orders page filters, read from the page address (6 Dec
 * 2026): which card is chosen (Ready to Release by default, Awaiting
 * Payment, Released, Cancelled, or All when the chosen card is clicked
 * again), the period of the released or cancelled orders (as on the
 * reports, All Time by default) and a search by order number, OR# or name.
 * Find: the search was sent with Enter, Search or the camera, so an exact
 * order number, preorder slip number, slip QR or OR# opens its slip.
 */
class FilterOrdersRequest extends SalesReportRequest
{
    /** The cards whose orders keep growing, so they follow the period. */
    public const DATED = ['picked_up', 'cancelled'];

    /**
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            ...parent::rules(),
            'show' => ['nullable', Rule::in(SpecialistOrders::SHOW)],
            'page' => ['nullable', 'integer', 'min:1'],
            'viewing' => ['nullable', 'integer'],
            'find' => ['nullable', 'boolean'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            ...parent::messages(),
            'show.in' => 'Choose Ready to Release, Awaiting Payment, Released, Cancelled or All.',
            'search.max' => 'The search may not be longer than 120 characters.',
        ];
    }

    public function show(): string
    {
        return $this->string('show')->toString() ?: SpecialistOrders::SHOW[0];
    }

    /**
     * The first and last moment of the period, for the Released and
     * Cancelled cards and lists; null for All Time (every order).
     *
     * @return array{0: string, 1: string}|null
     */
    public function dates(): ?array
    {
        if ($this->period() === 'all') {
            return null;
        }

        [$from, $to] = $this->range();

        return [$from->toDateTimeString(), $to->toDateTimeString()];
    }
}
