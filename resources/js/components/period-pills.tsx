import { CalendarDays } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { PillGroup, pillClass } from '@/components/cashier-list';
import { NAVY_BUTTON } from '@/lib/cashier-look';
import { todayIso } from '@/lib/dates';
import { openCalendar } from '@/lib/open-calendar';
import { cn } from '@/lib/utils';
import type { PaymentFilters, PaymentPeriod } from '@/types';

/** The periods as buttons; the chosen dates are the last one, "custom". */
export const periods: {
    value: Exclude<PaymentPeriod, 'custom'>;
    label: string;
}[] = [
    { value: 'today', label: 'Today' },
    { value: 'week', label: 'This Week' },
    { value: 'month', label: 'This Month' },
    { value: 'all', label: 'All Time' },
];

/** The longest period the server accepts, in days. */
const MAX_DAYS = 366;

/**
 * The period of a cashier's list as round buttons (11 Dec 2026): Today, This
 * Week, This Month, All Time, and Choose dates.
 */
export default function PeriodPills({
    filters,
    onChange,
}: {
    filters: PaymentFilters;
    onChange: (next: Partial<PaymentFilters>) => void;
}) {
    return (
        <div className="relative max-w-full">
            <PillGroup
                label="Period"
                options={periods}
                value={filters.period === 'custom' ? null : filters.period}
                testId="period"
                onChange={(period) => onChange({ period })}
            >
                <ChooseDates
                    filters={filters}
                    onChange={onChange}
                    buttonClass={(picked, open) =>
                        cn(
                            pillClass(picked),
                            open && !picked && 'bg-white text-slate-900',
                        )
                    }
                    windowClass="rounded-[20px] sm:right-0 sm:left-auto"
                    submitClass={NAVY_BUTTON}
                />
            </PillGroup>
        </div>
    );
}

/**
 * Choose dates: a button that opens a small window with From and To. Once
 * chosen, the button says the days. Wrong days are refused there with the
 * reason; the server checks them again. The window hangs under the nearest
 * "relative" box around the button.
 */
export function ChooseDates({
    filters,
    onChange,
    buttonClass,
    windowClass,
    submitClass,
}: {
    filters: PaymentFilters;
    onChange: (next: Partial<PaymentFilters>) => void;
    buttonClass: (picked: boolean, open: boolean) => string;
    windowClass: string;
    submitClass: string;
}) {
    const [open, setOpen] = useState(false);
    const [from, setFrom] = useState('');
    const [to, setTo] = useState('');
    const box = useRef<HTMLFormElement>(null);
    const button = useRef<HTMLButtonElement>(null);
    const picked = filters.period === 'custom';
    const today = todayIso();
    const problem = datesProblem(from, to, today);

    const toggle = () => {
        setFrom(picked ? filters.date_from : '');
        setTo(picked ? filters.date_to : '');
        setOpen(!open);
    };

    // Closed by a click anywhere else, or by Esc.
    useEffect(() => {
        if (!open) {
            return;
        }

        const onPress = (event: PointerEvent) => {
            if (
                !box.current?.contains(event.target as Node) &&
                !button.current?.contains(event.target as Node)
            ) {
                setOpen(false);
            }
        };
        const onKey = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                setOpen(false);
                button.current?.focus();
            }
        };

        document.addEventListener('pointerdown', onPress);
        document.addEventListener('keydown', onKey);

        return () => {
            document.removeEventListener('pointerdown', onPress);
            document.removeEventListener('keydown', onKey);
        };
    }, [open]);

    return (
        <>
            <button
                ref={button}
                type="button"
                data-test="choose-dates"
                aria-pressed={picked}
                aria-expanded={open}
                onClick={toggle}
                className={buttonClass(picked, open)}
            >
                <CalendarDays size={16} />
                {picked
                    ? `${shortDay(filters.date_from, today)} to ${shortDay(filters.date_to, today)}`
                    : 'Choose dates'}
            </button>

            {open && (
                <form
                    ref={box}
                    data-test="dates-window"
                    aria-label="Choose dates"
                    onSubmit={(event) => {
                        event.preventDefault();

                        if (problem === null) {
                            setOpen(false);
                            onChange({
                                period: 'custom',
                                date_from: from,
                                date_to: to,
                            });
                        }
                    }}
                    className={cn(
                        'absolute top-full left-0 z-20 mt-2.5 w-full animate-in bg-white p-5 shadow-[0_2px_6px_rgba(15,42,99,0.08),0_24px_48px_-12px_rgba(15,42,99,0.35)] duration-150 zoom-in-95 fade-in sm:w-97',
                        windowClass,
                    )}
                >
                    <div className="flex flex-col gap-3 sm:flex-row">
                        <DayBox
                            label="From"
                            value={from}
                            max={to !== '' && to < today ? to : today}
                            onChange={setFrom}
                        />
                        <DayBox
                            label="To"
                            value={to}
                            min={from || undefined}
                            max={today}
                            onChange={setTo}
                        />
                    </div>
                    <button
                        type="submit"
                        data-test="show-dates"
                        disabled={problem !== null}
                        className={cn(
                            submitClass,
                            'mt-3.5 h-10.5 w-full text-sm disabled:cursor-not-allowed disabled:opacity-50',
                        )}
                    >
                        Show these dates
                    </button>
                    {problem !== null && (
                        <p
                            data-test="dates-problem"
                            className={cn(
                                'mt-2 text-center text-[13px]',
                                from !== '' && to !== ''
                                    ? 'font-bold text-red-700'
                                    : 'text-slate-500',
                            )}
                        >
                            {problem}
                        </p>
                    )}
                </form>
            )}
        </>
    );
}

function DayBox({
    label,
    value,
    min,
    max,
    onChange,
}: {
    label: string;
    value: string;
    min?: string;
    max: string;
    onChange: (value: string) => void;
}) {
    return (
        <label className="flex-1 text-[13px] font-extrabold text-slate-700">
            {label}
            <input
                type="date"
                value={value}
                min={min}
                max={max}
                onClick={openCalendar}
                onChange={(event) => onChange(event.target.value)}
                aria-label={label === 'From' ? 'From this day' : 'To this day'}
                className="mt-1.5 block h-11 w-full cursor-pointer rounded-[14px] border border-slate-200 bg-white px-3.5 text-sm font-black text-slate-900 transition outline-none hover:border-slate-300 focus:border-blue-400 focus:ring-4 focus:ring-blue-100"
            />
        </label>
    );
}

/** Why these days cannot be shown, or null when they can. */
function datesProblem(from: string, to: string, today: string): string | null {
    if (from === '' || to === '') {
        return from === ''
            ? 'Choose the "From" date.'
            : 'Choose the "To" date.';
    }

    if (from > today) {
        return 'The "From" date cannot be after today.';
    }

    if (to > today) {
        return 'The "To" date cannot be after today.';
    }

    if (to < from) {
        return 'The "To" date cannot be before the "From" date.';
    }

    const days = Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

    return days + 1 > MAX_DAYS ? 'Choose a period of at most one year.' : null;
}

/** "Nov 22", with the year only when it is not this year. */
function shortDay(day: string, today: string): string {
    return new Intl.DateTimeFormat('en-PH', {
        month: 'short',
        day: 'numeric',
        ...(day.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }),
    }).format(new Date(`${day}T00:00:00`));
}
