<?php

namespace App\Http\Requests;

use App\Enums\AdminDeliveryTab;
use App\Enums\UserRole;
use App\Services\Dashboard\SpecialistDashboard;
use App\Services\Reports\SchoolCalendar;
use Closure;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/**
 * The School Admin phone app's Deliveries tab, Order # search and Top
 * sellers period, and the Specialist's sales graph period on the website's
 * dashboard, read from the address.
 */
class FilterAdminDashboardRequest extends FormRequest
{
    public const PERIODS = SchoolCalendar::PERIODS;

    /**
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        // Only the phone app has the tabs, the search and the Sales box; the website's dashboard ignores them.
        $phoneOnly = Rule::excludeIf(fn (): bool => ! $this->is('api/*'));

        return [
            'tab' => [$phoneOnly, 'nullable', Rule::enum(AdminDeliveryTab::class)],
            'search' => [$phoneOnly, 'nullable', 'string', 'max:40'],
            'period' => [$phoneOnly, 'nullable', Rule::in(self::PERIODS)],
            // The Specialist's sales graph (a named period or an earlier month with sales); the School Admin has none.
            'sales' => [
                Rule::excludeIf(fn (): bool => $this->user()?->role !== UserRole::Specialist),
                'nullable',
                'string',
                function (string $attribute, mixed $value, Closure $fail): void {
                    if (! is_string($value) || ! SpecialistDashboard::isSalesPeriod($value)) {
                        $fail($this->messages()['sales']);
                    }
                },
            ],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'tab' => 'Choose Awaiting Delivery, Partially Received or Completed.',
            'search' => 'Type an Order # of up to 40 characters.',
            'period' => 'Choose Today, This week, This month, This semester, This school year or All time.',
            'sales' => 'Invalid sales period. Showing This Month.',
        ];
    }

    /** The Specialist's sales graph: This Month unless another period or month is chosen (SpecialistDashboard checks it). */
    public function salesPeriod(): string
    {
        return (string) $this->input('sales', SpecialistDashboard::DEFAULT_SALES_PERIOD);
    }

    /** The Sales period: this month by default (panel revision D2), or another of SchoolCalendar's. */
    public function period(): string
    {
        $period = (string) $this->input('period', '');

        return in_array($period, self::PERIODS, true) ? $period : SchoolCalendar::DEFAULT_PERIOD;
    }

    /** Ongoing unless another tab is chosen. */
    public function tab(): AdminDeliveryTab
    {
        return AdminDeliveryTab::tryFrom((string) $this->input('tab')) ?? AdminDeliveryTab::Ongoing;
    }

    /**
     * The Order # being searched for; "#30722" and "30722" both work.
     */
    public function search(): ?string
    {
        $search = trim(ltrim(trim((string) $this->input('search', '')), '#'));

        return $search === '' ? null : $search;
    }
}
