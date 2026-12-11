import { LoaderCircle, Search } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/*
 * The parts shared by the cashier's lists (Pending Payment, Payment History;
 * 11 Dec 2026, the user's approved pictures): the navy top with its figures,
 * the round buttons that choose the list, the round search box, and what is
 * shown in place of an empty list.
 */

/** The navy top of a list's box: its name, one line about it, and its figures. */
export function ListTop({
    title,
    detail,
    children,
}: {
    title: string;
    detail: ReactNode;
    /** The figures on the right (ListFigure). */
    children: ReactNode;
}) {
    return (
        <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-2 rounded-t-[22px] bg-[linear-gradient(115deg,#0b1f4d_0%,#16397f_55%,#2160c9_100%)] px-5 py-3.5 text-white sm:px-7">
            <div>
                <h1 className="text-[21px] leading-snug font-black">{title}</h1>
                <p
                    data-test="list-summary"
                    className="text-[13.5px] font-semibold text-white/80"
                >
                    {detail}
                </p>
            </div>
            <div className="flex flex-wrap items-end gap-x-8 gap-y-2">
                {children}
            </div>
        </header>
    );
}

/** One figure on the navy top; the main one is bigger and yellow. */
export function ListFigure({
    label,
    main = false,
    children,
}: {
    label: string;
    main?: boolean;
    children: ReactNode;
}) {
    return (
        <div className="sm:text-right">
            <p className="text-[13px] font-bold text-white/80">{label}</p>
            <p
                data-test={`figure-${label.toLowerCase()}`}
                className={cn(
                    'font-black whitespace-nowrap',
                    main
                        ? 'text-[26px] leading-tight text-[#FFD400]'
                        : 'text-[19px] leading-[1.7]',
                )}
            >
                {children}
            </p>
        </div>
    );
}

/** The look of a round button in a group; the chosen one is navy. */
export function pillClass(active: boolean): string {
    return cn(
        'inline-flex h-9.5 items-center gap-1.5 rounded-full px-2.5 text-[13px] font-black whitespace-nowrap transition outline-none focus-visible:ring-4 focus-visible:ring-blue-200 active:scale-[0.98] sm:gap-2 sm:px-4 sm:text-sm',
        active
            ? 'bg-[#16397f] text-white shadow-[0_6px_14px_-6px_rgba(15,42,99,0.6)]'
            : 'text-slate-600 hover:bg-white hover:text-slate-900',
    );
}

/** A row of round buttons, one of them chosen, with how many each has. */
export function PillGroup<Value extends string>({
    label,
    options,
    value,
    testId,
    onChange,
    children,
}: {
    /** What is chosen here, read out by screen readers. */
    label: string;
    options: { value: Value; label: string; count?: number }[];
    value: Value | null;
    /** Each button is found as "{testId}-{value}" ("all" when empty). */
    testId: string;
    onChange: (value: Value) => void;
    /** More at the end of the row, e.g. Choose dates. */
    children?: ReactNode;
}) {
    return (
        <div
            role="group"
            aria-label={label}
            className="inline-flex max-w-full flex-wrap rounded-3xl bg-slate-200/70 p-1"
        >
            {options.map((option) => {
                const active = option.value === value;

                return (
                    <button
                        key={option.value}
                        type="button"
                        data-test={`${testId}-${option.value || 'all'}`}
                        aria-pressed={active}
                        onClick={() => !active && onChange(option.value)}
                        className={pillClass(active)}
                    >
                        {option.label}
                        {option.count !== undefined && (
                            <span
                                className={cn(
                                    'rounded-full px-2 py-px text-[12.5px]',
                                    active
                                        ? 'bg-white/20'
                                        : 'bg-white text-slate-700',
                                )}
                            >
                                {option.count.toLocaleString('en-PH')}
                            </span>
                        )}
                    </button>
                );
            })}
            {children}
        </div>
    );
}

/** The round search box; its icon turns while the list is being loaded. */
export function RoundSearch({
    value,
    onChange,
    loading,
    placeholder,
    label,
    autoFocus = false,
    className,
}: {
    value: string;
    onChange: (value: string) => void;
    loading: boolean;
    placeholder: string;
    label: string;
    autoFocus?: boolean;
    className?: string;
}) {
    return (
        <label
            className={cn(
                'flex h-11 items-center gap-2.5 rounded-full bg-slate-100 px-4.5 text-slate-500 transition focus-within:bg-white focus-within:ring-2 focus-within:ring-blue-400 hover:bg-slate-200/60 focus-within:hover:bg-white',
                className,
            )}
        >
            {loading ? (
                <LoaderCircle size={18} className="shrink-0 animate-spin" />
            ) : (
                <Search size={18} className="shrink-0" />
            )}
            <input
                value={value}
                onChange={(event) => onChange(event.target.value)}
                maxLength={100}
                autoFocus={autoFocus}
                placeholder={placeholder}
                className="w-full min-w-0 bg-transparent text-sm font-semibold text-slate-800 outline-none placeholder:font-normal placeholder:text-slate-500"
                aria-label={label}
            />
        </label>
    );
}

/** What is shown in place of an empty list. */
export function NothingHere({
    icon: Icon,
    title,
    detail,
    children,
}: {
    icon: LucideIcon;
    title: string;
    detail: string;
    children?: ReactNode;
}) {
    return (
        <div
            data-test="nothing-here"
            className="flex flex-col items-center px-6 pt-10 pb-14 text-center"
        >
            <span className="flex size-18 items-center justify-center rounded-full bg-blue-50 text-[#16397f]">
                <Icon size={32} />
            </span>
            <p className="mt-3.5 max-w-full text-lg font-black break-words text-slate-900">
                {title}
            </p>
            <p className="mt-1 text-[14.5px] text-slate-500">{detail}</p>
            {children}
        </div>
    );
}
