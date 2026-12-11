import { CalendarDays, X } from 'lucide-react';
import InputError from '@/components/input-error';
import { monthBefore, todayIso } from '@/lib/dates';
import { formatDateOrdered } from '@/lib/format';
import { openCalendar } from '@/lib/open-calendar';
import { cn } from '@/lib/utils';
import type { SalesPeriod } from '@/types';

/** The periods of the reports and the stock pages; chosen dates are "custom". */
export const reportPeriods: { value: SalesPeriod; label: string }[] = [
    { value: 'today', label: 'Today' },
    { value: 'week', label: 'This Week' },
    { value: 'month', label: 'This Month' },
    { value: 'semester', label: 'This Semester' },
    { value: 'school_year', label: 'This School Year' },
    { value: 'all', label: 'All Time' },
];

export type ReportPeriod = {
    period: SalesPeriod;
    date_from: string;
    date_to: string;
};

/**
 * The period of a report (Sales Reports, Cancelled): Today … All Time, or
 * From / To days up to today (either day can be picked first), and the
 * period in words on the right. All Time is the default (1 Dec 2026).
 */
export default function ReportPeriodBar({
    filters,
    error,
    onChange,
}: {
    filters: ReportPeriod;
    /** A wrong From or To day, from the server. */
    error?: string;
    onChange: (next: Partial<ReportPeriod>) => void;
}) {
    const pickedDates = filters.period === 'custom';
    const today = todayIso();
    const periodText =
        filters.date_from === filters.date_to
            ? formatDateOrdered(filters.date_from)
            : `${formatDateOrdered(filters.date_from)} to ${formatDateOrdered(filters.date_to)}`;

    return (
        <>
            <div className="flex flex-col gap-4 border-b border-slate-100 px-6 py-4 lg:flex-row lg:items-center lg:justify-between">
                <div className="flex flex-wrap items-center gap-2">
                    {reportPeriods.map((period) => (
                        <button
                            key={period.value}
                            type="button"
                            onClick={() => onChange({ period: period.value })}
                            aria-pressed={filters.period === period.value}
                            className={cn(
                                'rounded-xl px-4 py-2.5 text-sm font-black transition',
                                filters.period === period.value
                                    ? 'bg-blue-600 text-white'
                                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200',
                            )}
                        >
                            {period.label}
                        </button>
                    ))}
                    {/* From / To, as on Products > Slow-moving: either day can be picked first. */}
                    <span
                        className={cn(
                            'inline-flex flex-wrap items-center gap-2 rounded-xl px-3 py-1.5 text-sm font-black',
                            pickedDates
                                ? 'bg-blue-600 text-white'
                                : 'bg-slate-100 text-slate-600',
                        )}
                    >
                        <CalendarDays size={16} />
                        {/* Clicking the word or the box opens the calendar. */}
                        <label className="inline-flex cursor-pointer items-center gap-2">
                            From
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
                                            filters.date_to >=
                                                event.target.value
                                                ? filters.date_to
                                                : today,
                                    })
                                }
                                aria-label="From this day"
                                className="cursor-pointer rounded-lg border border-slate-200 bg-white px-2 py-1 text-sm font-bold text-slate-800 outline-none"
                            />
                        </label>
                        <label className="inline-flex cursor-pointer items-center gap-2">
                            To
                            <input
                                type="date"
                                onClick={openCalendar}
                                value={pickedDates ? filters.date_to : ''}
                                min={
                                    pickedDates ? filters.date_from : undefined
                                }
                                max={today}
                                onChange={(event) =>
                                    event.target.value !== '' &&
                                    onChange({
                                        period: 'custom',
                                        // Picked first: From is one month before, to change if needed.
                                        date_from:
                                            pickedDates &&
                                            filters.date_from <=
                                                event.target.value
                                                ? filters.date_from
                                                : monthBefore(
                                                      event.target.value,
                                                  ),
                                        date_to: event.target.value,
                                    })
                                }
                                aria-label="To this day"
                                className="cursor-pointer rounded-lg border border-slate-200 bg-white px-2 py-1 text-sm font-bold text-slate-800 outline-none"
                            />
                        </label>
                        {pickedDates && (
                            <button
                                type="button"
                                onClick={() => onChange({ period: 'all' })}
                                className="inline-flex size-7 items-center justify-center rounded-lg bg-white/20 transition hover:bg-white/30"
                                aria-label="Clear the dates"
                                title="Clear the dates (All Time)"
                            >
                                <X size={15} />
                            </button>
                        )}
                    </span>
                </div>
                <p className="text-base font-black text-slate-900">
                    {periodText}
                </p>
            </div>
            <InputError
                className="border-b border-slate-100 px-6 py-2"
                message={error}
            />
        </>
    );
}
