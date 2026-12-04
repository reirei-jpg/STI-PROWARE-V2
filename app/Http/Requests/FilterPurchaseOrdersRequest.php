<?php

namespace App\Http\Requests;

use App\Enums\DeliveryStatus;
use App\Services\Reports\SchoolCalendar;
use Carbon\CarbonImmutable;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

/**
 * The filters on the Purchase Orders list, read from the page address: the
 * chosen card (All, Awaiting Delivery, Delayed or Completed; 4 Dec 2026), the
 * period of the Date Ordered as on the reports (All Time by default), and a
 * search by Order #. Category, status and sort still work from a link.
 */
class FilterPurchaseOrdersRequest extends FormRequest
{
    public const SORTS = ['oldest_waiting', 'newest'];

    /** The cards, the first one opening by default. */
    public const SHOW = ['all', 'awaiting', 'delayed', 'completed'];

    /**
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'show' => ['nullable', Rule::in(self::SHOW)],
            'period' => ['nullable', Rule::in(SalesReportRequest::PERIODS)],
            'search' => ['nullable', 'string', 'max:40'],
            'category' => ['nullable', 'string', 'max:120'],
            'status' => ['nullable', Rule::enum(DeliveryStatus::class)],
            'sort' => ['nullable', Rule::in(self::SORTS)],
            'date_from' => ['bail', Rule::requiredIf($this->input('period') === 'custom'), 'nullable', 'date_format:Y-m-d', 'before_or_equal:today'],
            'date_to' => ['bail', Rule::requiredIf($this->input('period') === 'custom'), 'nullable', 'date_format:Y-m-d', 'before_or_equal:today'],
            'view' => ['nullable', 'integer'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'show.in' => 'Choose All, Awaiting Delivery, Delayed or Completed.',
            'search.max' => 'The search may not be longer than 40 characters.',
            'category.max' => 'Choose a category from the list.',
            'status.enum' => 'Choose Awaiting Delivery, Partially Received, Completed or Completed (some missing).',
            'sort.in' => 'Choose Awaiting first or Newest first.',
            'view.integer' => 'That purchase order link is not valid.',
            'period.in' => 'Choose Today, This Week, This Month, This Semester, This School Year, All Time, or From and To days.',
            'date_from.required' => 'Choose the "From" date.',
            'date_to.required' => 'Choose the "To" date.',
            'date_from.date_format' => 'Choose a valid "From" date.',
            'date_to.date_format' => 'Choose a valid "To" date.',
            'date_from.before_or_equal' => 'The "From" date cannot be after today.',
            'date_to.before_or_equal' => 'The "To" date cannot be after today.',
        ];
    }

    /**
     * "To before From" is checked only once both days are valid, so a wrong
     * day is not also reported as "To before From".
     *
     * @return array<int, \Closure(Validator): void>
     */
    public function after(): array
    {
        return [
            function (Validator $validator): void {
                if ($validator->errors()->has('date_from') || $validator->errors()->has('date_to') || ! $this->filled('date_from') || ! $this->filled('date_to')) {
                    return;
                }

                if ((string) $this->input('date_to') < (string) $this->input('date_from')) {
                    $validator->errors()->add('date_to', 'The "To" date cannot be before the "From" date.');
                }
            },
        ];
    }

    public function show(): string
    {
        return $this->string('show')->toString() ?: self::SHOW[0];
    }

    /**
     * Today … All Time (the default) or "custom" for From / To days. A link
     * with only From or To days (before 4 Dec 2026) counts as custom.
     */
    public function period(): string
    {
        $period = $this->string('period')->toString();

        if ($period === '' && ($this->filled('date_from') || $this->filled('date_to'))) {
            return 'custom';
        }

        return $period ?: SalesReportRequest::DEFAULT_PERIOD;
    }

    /**
     * The Order # being searched for; "#30722" and "30722" both work.
     */
    public function search(): ?string
    {
        $search = trim(ltrim(trim((string) $this->input('search', '')), '#'));

        return $search === '' ? null : $search;
    }

    public function status(): ?DeliveryStatus
    {
        return $this->filled('status') ? DeliveryStatus::from((string) $this->input('status')) : null;
    }

    /**
     * How the list is ordered: "oldest_waiting" (orders still waiting first,
     * oldest at the top; the default) or "newest" (newest Date Ordered first).
     */
    public function sort(): string
    {
        $sort = (string) $this->input('sort', '');

        return in_array($sort, self::SORTS, true) ? $sort : 'oldest_waiting';
    }

    public function category(): ?string
    {
        return $this->filled('category') ? trim($this->string('category')->toString()) : null;
    }

    /** The first Date Ordered of the period; null for All Time. */
    public function dateFrom(): ?string
    {
        return match ($this->period()) {
            'all' => null,
            'custom' => $this->filled('date_from') ? $this->string('date_from')->toString() : null,
            default => SchoolCalendar::startOf($this->period(), CarbonImmutable::now())->toDateString(),
        };
    }

    /** The last Date Ordered of the period; null for All Time. */
    public function dateTo(): ?string
    {
        return match ($this->period()) {
            'all' => null,
            'custom' => $this->filled('date_to') ? $this->string('date_to')->toString() : null,
            default => CarbonImmutable::now()->toDateString(),
        };
    }
}
