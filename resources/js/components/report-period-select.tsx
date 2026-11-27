import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import InputError from '@/components/input-error';
import type { ReportPeriod } from '@/components/report-period-bar';
import { monthBefore, todayIso } from '@/lib/dates';
import { formatDateOrdered } from '@/lib/format';
import { openCalendar } from '@/lib/open-calendar';
import type { SalesPeriod } from '@/types';

const periods: { value: SalesPeriod; label: string }[] = [
    { value: 'today', label: 'Today' },
    { value: 'week', label: 'This Week' },
    { value: 'month', label: 'This Month' },
    { value: 'semester', label: 'This Semester' },
    { value: 'school_year', label: 'This School Year' },
    { value: 'all', label: 'All Time' },
    { value: 'custom', label: 'Custom dates…' },
];

const box =
    'h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-slate-800 shadow-sm outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100';

/**
 * The period of a report in one drop-down (Sales Report, 27 Nov 2026):
 * Today … All Time, or Custom dates…, which shows From / To (days up to
 * today; either can be picked first). The dates in words underneath.
 */
export default function ReportPeriodSelect({
    filters,
    error,
    onChange,
}: {
    filters: ReportPeriod;
    /** A wrong From or To day, from the server. */
    error?: string;
    onChange: (next: Partial<ReportPeriod>) => void;
}) {
    // Custom dates chosen, before a day is picked.
    const [choosingDates, setChoosingDates] = useState(false);
    const pickedDates = filters.period === 'custom';
    const showDates = pickedDates || choosingDates;
    const today = todayIso();
    const periodText =
        filters.date_from === filters.date_to
            ? formatDateOrdered(filters.date_from)
            : `${formatDateOrdered(filters.date_from)} to ${formatDateOrdered(filters.date_to)}`;

    return (
        <div className="flex flex-col items-stretch gap-1.5 sm:items-end">
            <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                <label className="relative">
                    <span className="sr-only">Period</span>
                    <select
                        value={showDates ? 'custom' : filters.period}
                        onChange={(event) => {
                            const value = event.target.value as SalesPeriod;

                            if (value === 'custom') {
                                setChoosingDates(true);

                                return;
                            }

                            setChoosingDates(false);
                            onChange({ period: value });
                        }}
                        className={`${box} w-48 cursor-pointer appearance-none pr-9`}
                    >
                        {periods.map((period) => (
                            <option key={period.value} value={period.value}>
                                {period.label}
                            </option>
                        ))}
                    </select>
                    <ChevronDown
                        size={16}
                        className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-slate-500"
                    />
                </label>
                {showDates && (
                    <>
                        <input
                            type="date"
                            onClick={openCalendar}
                            value={pickedDates ? filters.date_from : ''}
                            max={pickedDates ? filters.date_to : today}
                            onChange={(event) =>
                                event.target.value !== '' &&
                                onChange({
                                    period: 'custom',
                                    date_from: event.target.value,
                                    // Picked alone: up to today.
                                    date_to:
                                        pickedDates &&
                                        filters.date_to >= event.target.value
                                            ? filters.date_to
                                            : today,
                                })
                            }
                            aria-label="From this day"
                            className={`${box} cursor-pointer`}
                        />
                        <span className="text-sm font-bold text-slate-500">
                            to
                        </span>
                        <input
                            type="date"
                            onClick={openCalendar}
                            value={pickedDates ? filters.date_to : ''}
                            min={pickedDates ? filters.date_from : undefined}
                            max={today}
                            onChange={(event) =>
                                event.target.value !== '' &&
                                onChange({
                                    period: 'custom',
                                    // Picked first: From is one month before, to change if needed.
                                    date_from:
                                        pickedDates &&
                                        filters.date_from <= event.target.value
                                            ? filters.date_from
                                            : monthBefore(event.target.value),
                                    date_to: event.target.value,
                                })
                            }
                            aria-label="To this day"
                            className={`${box} cursor-pointer`}
                        />
                    </>
                )}
            </div>
            <p className="text-sm font-semibold text-slate-500">
                {choosingDates && !pickedDates
                    ? 'Choose the From and To days.'
                    : periodText}
            </p>
            <InputError message={error} />
        </div>
    );
}
