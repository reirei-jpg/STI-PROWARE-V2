<?php

namespace App\Http\Requests;

use App\Enums\ProductStatus;
use App\Services\Stock\SlowMoving;
use Carbon\CarbonImmutable;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

/**
 * The search, status filter and the "Low stock" / "Slow-moving" filters on
 * the Products list, read from the page address. Slow-moving
 * follows Maintenance (SlowMoving): 5 sold or fewer in the last 18 days,
 * unless another period is chosen.
 */
class FilterProductsRequest extends FormRequest
{
    private ?int $slowMostSold = null;

    /**
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'search' => ['nullable', 'string', 'max:120'],
            'status' => ['nullable', Rule::enum(ProductStatus::class)],
            'stock' => ['nullable', 'in:low,out,slow'],
            'slow_days' => ['nullable', 'integer', 'min:1', 'max:365'],
            // Slow-moving: the review period set in Maintenance, the last week, month or year, or From – To days picked on the calendar,
            'slow' => ['nullable', 'in:review,week,month,year,range'],
            'slow_from' => ['bail', 'required_if:slow,range', 'nullable', 'date_format:Y-m-d', 'before_or_equal:today'],
            'slow_to' => ['bail', 'nullable', 'date_format:Y-m-d', 'before_or_equal:today'],
            // and how slow: all slow (5 sold or fewer), no sales, 1–2 sold, or 3–5 sold (soldSteps).
            'sold' => ['nullable', 'in:all,none,few,some'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'status' => 'Choose All, Draft, Preorder, Available or On Sale.',
            'stock' => 'Choose Reorder now, Out of stock or Slow-moving.',
            'slow' => 'Choose '.SlowMoving::days().' days, 1 week, 1 month, 1 year or From – To.',
            'sold' => $this->soldMessage(),
            'slow_days.integer' => 'Enter the number of days as a whole number.',
            'slow_days.min' => 'Enter at least 1 day.',
            'slow_days.max' => 'Enter at most 365 days.',
            'slow_from.required_if' => 'Pick the From day on the calendar.',
            'slow_from.date_format' => 'Pick a valid From day.',
            'slow_from.before_or_equal' => 'The From day cannot be in the future.',
            'slow_to.date_format' => 'Pick a valid To day.',
            'slow_to.before_or_equal' => 'The To day cannot be in the future.',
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
                if ($validator->errors()->has('slow_from') || $validator->errors()->has('slow_to') || ! $this->filled('slow_from') || ! $this->filled('slow_to')) {
                    return;
                }

                if ((string) $this->input('slow_to') < (string) $this->input('slow_from')) {
                    $validator->errors()->add('slow_to', 'The To day cannot be before the From day.');
                }
            },
        ];
    }

    /**
     * Low stock (a few pieces left), Out of stock (none left) or
     * Slow-moving.
     *
     * @return 'low'|'out'|'slow'|null
     */
    public function stockFilter(): ?string
    {
        return match ($this->input('stock')) {
            'low' => 'low',
            'out' => 'out',
            'slow' => 'slow',
            default => null,
        };
    }

    public function slowMovingDays(): int
    {
        return $this->filled('slow_days') ? $this->integer('slow_days') : SlowMoving::days();
    }

    /** At most this many pieces sold in the time chosen: slow-moving. */
    public function slowMostSold(): int
    {
        return $this->slowMostSold ??= SlowMoving::pieces();
    }

    /**
     * The slow-moving items with sales, in two halves: 1–2 and 3–5 sold
     * with a threshold of 5. A threshold of 1 has only the second.
     *
     * @return array{few: array{0: int, 1: int}|null, some: array{0: int, 1: int}}
     */
    public function soldSteps(): array
    {
        $most = $this->slowMostSold();
        $half = intdiv($most, 2);

        return ['few' => $half === 0 ? null : [1, $half], 'some' => [$half + 1, $most]];
    }

    /** "Choose 5 or fewer, None, 1–2 or 3–5." */
    private function soldMessage(): string
    {
        $labels = array_map(
            fn (array $step): string => $step[0] === $step[1] ? (string) $step[0] : "{$step[0]}–{$step[1]}",
            array_values(array_filter($this->soldSteps())),
        );

        return "Choose {$this->slowMostSold()} or fewer, None".(count($labels) === 2 ? ", {$labels[0]} or {$labels[1]}." : " or {$labels[0]}.");
    }

    /**
     * Which time the Slow-moving list is for: the review period set in
     * Maintenance (the first one shown), 1 week, 1 month, 1 year, or From – To days picked on the calendar. A link
     * with a number of days (from the Dashboard) keeps that number.
     *
     * @return 'review'|'week'|'month'|'year'|'range'|'days'
     */
    public function slowChoice(): string
    {
        if ($this->filled('slow_days') && ! $this->filled('slow')) {
            return 'days';
        }

        return match ($this->input('slow')) {
            'week' => 'week',
            'month' => 'month',
            'year' => 'year',
            'range' => $this->filled('slow_from') ? 'range' : 'review',
            default => 'review',
        };
    }

    /**
     * The Slow-moving time, from its first moment to its last.
     *
     * @return array{0: CarbonImmutable, 1: CarbonImmutable}
     */
    public function slowPeriod(): array
    {
        $now = CarbonImmutable::now();

        return match ($this->slowChoice()) {
            'days' => [$now->subDays($this->slowMovingDays()), $now],
            'week' => [$now->subWeek(), $now],
            'month' => [$now->subMonth(), $now],
            'year' => [$now->subYear(), $now],
            'range' => [
                CarbonImmutable::parse((string) $this->input('slow_from'))->startOfDay(),
                $this->filled('slow_to') ? CarbonImmutable::parse((string) $this->input('slow_to'))->endOfDay() : $now,
            ],
            default => [$now->subDays(SlowMoving::days()), $now],
        };
    }

    /**
     * How slow: all slow (5 sold or fewer, the first shown), no sales,
     * 1–2 sold, or 3–5 sold. A Dashboard link with a number of days means
     * no sales.
     *
     * @return 'all'|'none'|'few'|'some'
     */
    public function soldChoice(): string
    {
        if ($this->slowChoice() === 'days' && ! $this->filled('sold')) {
            return 'none';
        }

        return match ($this->input('sold')) {
            'none' => 'none',
            'few' => $this->soldSteps()['few'] === null ? 'all' : 'few',
            'some' => 'some',
            default => 'all',
        };
    }

    /**
     * The fewest and most pieces sold for the choice.
     *
     * @return array{0: int, 1: int}
     */
    public function soldRange(): array
    {
        return match ($this->soldChoice()) {
            'none' => [0, 0],
            'few' => $this->soldSteps()['few'] ?? [0, $this->slowMostSold()],
            'some' => $this->soldSteps()['some'],
            default => [0, $this->slowMostSold()],
        };
    }

    public function search(): ?string
    {
        $search = trim((string) $this->input('search', ''));

        return $search === '' ? null : $search;
    }

    public function status(): ?ProductStatus
    {
        return $this->filled('status') ? ProductStatus::from((string) $this->input('status')) : null;
    }
}
