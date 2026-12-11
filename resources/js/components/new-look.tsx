import { Link } from '@inertiajs/react';
import { Download, LoaderCircle, Search, X } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useRef } from 'react';
import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/utils';

/*
 * The parts of the staff pages in the new look (11 Dec 2026, from the online
 * templates and the pictures the user approved; the cashier's pages first):
 * white boxes with round corners and a thin line, cards of one size, dark
 * buttons and grey tabs, in PROWARE's navy and yellow.
 */

/** A white box with round corners and a thin line around it. */
export const BOX =
    'rounded-[22px] border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.05)]';

/** The navy of a chosen card and of an amount due. */
export const NAVY =
    'bg-[linear-gradient(115deg,#0b1f4d_0%,#16397f_60%,#2160c9_100%)] text-white';

const BUTTON =
    'inline-flex items-center justify-center gap-2 rounded-[9px] border font-medium whitespace-nowrap transition outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-1 active:scale-[0.98]';

/** The main button: dark. */
export const SOLID_BUTTON = cn(
    BUTTON,
    'border-slate-900 bg-slate-900 text-slate-50 hover:border-slate-700 hover:bg-slate-700',
);

/** The other buttons: white with a thin line. */
export const LINE_BUTTON = cn(
    BUTTON,
    'border-slate-200 bg-white text-slate-950 hover:border-slate-300 hover:bg-slate-100',
);

/** The name of the page, with its buttons on the right. */
export function PageTop({
    title,
    viewOnly = false,
    children,
}: {
    title: string;
    /** Says the page can only be viewed (the School Admin). */
    viewOnly?: boolean;
    children?: ReactNode;
}) {
    return (
        <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-4 gap-y-3">
            <h1 className="flex items-center gap-3 text-2xl font-bold tracking-tight text-[#0b1f4d]">
                {title}
                {viewOnly && (
                    <span className="rounded-lg border border-slate-200 px-2 py-0.5 text-xs font-medium tracking-normal text-slate-500">
                        View only
                    </span>
                )}
            </h1>
            {children}
        </div>
    );
}

/** The boxed buttons of the navy top bar: the menu, the bell and the account. */
export const TOP_BAR_BUTTON =
    'h-10.5 shrink-0 items-center justify-center rounded-[11px] border border-white/20 bg-white/10 text-white transition outline-none hover:bg-white/20 focus-visible:ring-2 focus-visible:ring-white/70 active:scale-[0.98] data-[state=open]:bg-white/20';

/** The row of cards: four of one size on every page, or three. */
export function Cards({
    three = false,
    children,
}: {
    three?: boolean;
    children: ReactNode;
}) {
    return (
        <section
            className={cn(
                'grid gap-3.5',
                three ? 'sm:grid-cols-3' : 'sm:grid-cols-2 xl:grid-cols-4',
            )}
        >
            {children}
        </section>
    );
}

/**
 * One card: its name, its figure and a line about it. It chooses the list
 * (the chosen one is navy), opens a window, or goes to a page.
 */
export function FigureCard({
    label,
    value,
    detail,
    icon: Icon,
    active,
    title,
    testId,
    onClick,
    href,
}: {
    label: string;
    value: ReactNode;
    detail: string;
    icon: LucideIcon;
    /** Only for cards that choose the list: whether this one is chosen. */
    active?: boolean;
    /** What a click does, when the card's name does not say it. */
    title?: string;
    testId: string;
    onClick?: () => void;
    /** Where it goes; without it and onClick the card is only read. */
    href?: ComponentProps<typeof Link>['href'];
}) {
    const pressable = onClick !== undefined || href !== undefined;
    const look = cn(
        BOX,
        'flex h-28 w-full min-w-0 flex-col justify-center px-5.5 text-left',
        pressable &&
            'transition outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2 active:scale-[0.99]',
        active
            ? cn(
                  NAVY,
                  'border-transparent bg-origin-border shadow-[0_10px_22px_-12px_rgba(11,31,77,0.65)]',
              )
            : pressable &&
                  'hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-[0_10px_22px_-14px_rgba(15,23,42,0.35)]',
    );
    const soft = active ? 'text-white/80' : 'text-slate-500';
    const inside = (
        <>
            <span
                className={cn(
                    'flex items-center justify-between gap-2 text-sm font-medium',
                    !active && 'text-slate-500',
                )}
            >
                <span className="truncate">{label}</span>
                <Icon size={16} className={cn('shrink-0', soft)} />
            </span>
            <span
                data-test="card-value"
                className={cn(
                    'mt-1 block truncate text-2xl font-bold tracking-tight tabular-nums',
                    active && 'text-[#FFD400]',
                )}
            >
                {value}
            </span>
            <span className={cn('mt-0.5 block truncate text-[13px]', soft)}>
                {detail}
            </span>
        </>
    );

    if (href !== undefined) {
        return (
            <Link href={href} title={title} data-test={testId} className={look}>
                {inside}
            </Link>
        );
    }

    if (onClick === undefined) {
        return (
            <div data-test={testId} className={look}>
                {inside}
            </div>
        );
    }

    return (
        <button
            type="button"
            title={title}
            data-test={testId}
            aria-pressed={active}
            onClick={onClick}
            className={look}
        >
            {inside}
        </button>
    );
}

/** The grey row of Tabs, and one choice in it. */
export const TAB_ROW =
    'inline-flex max-w-full flex-wrap rounded-[10px] bg-slate-100 p-0.75';

export const tabClassName = (active: boolean) =>
    cn(
        'inline-flex h-7.5 items-center gap-1.5 rounded-lg px-2.75 text-sm font-medium whitespace-nowrap transition outline-none focus-visible:ring-2 focus-visible:ring-slate-400 disabled:cursor-wait',
        active
            ? 'bg-white text-slate-950 shadow-[0_1px_2px_rgba(15,23,42,0.14)]'
            : 'text-slate-500 hover:text-slate-950',
    );

/** A few choices in one grey row; the chosen one is white. */
export function Tabs<Value extends string>({
    label,
    options,
    value,
    testId,
    busy = null,
    onChange,
}: {
    /** What is chosen here, read out by screen readers. */
    label: string;
    /** The count, when given, is how many there are; extra is shown as it is. */
    options: {
        value: Value;
        label: string;
        count?: number;
        extra?: ReactNode;
    }[];
    /** None is chosen when null, e.g. when days were picked. */
    value: Value | null;
    /** Each button is found as "{testId}-{value}" ("all" when empty). */
    testId: string;
    /** The one being loaded: its icon turns, and the others wait. */
    busy?: Value | null;
    onChange: (value: Value) => void;
}) {
    return (
        <div role="group" aria-label={label} className={TAB_ROW}>
            {options.map((option) => {
                const active = option.value === value;

                return (
                    <button
                        key={option.value}
                        type="button"
                        data-test={`${testId}-${option.value || 'all'}`}
                        aria-pressed={active}
                        disabled={busy !== null}
                        onClick={() => !active && onChange(option.value)}
                        className={tabClassName(active)}
                    >
                        {busy === option.value && (
                            <LoaderCircle size={14} className="animate-spin" />
                        )}
                        {option.label}
                        {option.count !== undefined && (
                            <span className="tabular-nums">
                                {option.count.toLocaleString('en-PH')}
                            </span>
                        )}
                        {option.extra}
                    </button>
                );
            })}
        </div>
    );
}

/**
 * The search bar of a list: a round bar with its icon in a navy circle. While
 * something is typed it says how many were found and has an X to clear it;
 * the icon turns while the list is being loaded.
 */
export function SearchBar({
    value,
    onChange,
    loading,
    found,
    placeholder,
    label,
    maxLength = 100,
    autoFocus = false,
}: {
    value: string;
    onChange: (value: string) => void;
    loading: boolean;
    /** How many match, once the list shown is the one for what is typed. */
    found: number | null;
    placeholder: string;
    label: string;
    /** The longest search the server takes. */
    maxLength?: number;
    autoFocus?: boolean;
}) {
    const input = useRef<HTMLInputElement>(null);
    const typed = value.trim() !== '';

    return (
        <div
            className={cn(
                'flex h-11.5 w-full max-w-125 items-center gap-3 rounded-full border pr-2 pl-1.25 transition focus-within:border-[#16397f] focus-within:bg-white focus-within:ring-4 focus-within:ring-blue-100',
                typed
                    ? 'border-[#16397f] bg-white'
                    : 'border-[#dbe4f3] bg-[#f1f5fb] hover:border-slate-300',
            )}
        >
            <label className="flex h-full min-w-0 flex-1 cursor-text items-center gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#0b1f4d] text-white">
                    {loading ? (
                        <LoaderCircle size={17} className="animate-spin" />
                    ) : (
                        <Search size={17} />
                    )}
                </span>
                <input
                    ref={input}
                    value={value}
                    onChange={(event) => onChange(event.target.value)}
                    maxLength={maxLength}
                    autoFocus={autoFocus}
                    placeholder={placeholder}
                    className="w-full min-w-0 bg-transparent text-[15px] font-medium text-ellipsis text-slate-950 outline-none placeholder:font-normal placeholder:text-slate-500"
                    aria-label={label}
                />
            </label>
            {typed && found !== null && !loading && (
                <span
                    role="status"
                    data-test="search-found"
                    className="shrink-0 rounded-full bg-[#FFD400] px-2.75 py-0.5 text-[13px] font-semibold whitespace-nowrap text-[#0b1f4d]"
                >
                    {found.toLocaleString('en-PH')} found
                </span>
            )}
            {typed && (
                <button
                    type="button"
                    title="Clear search"
                    aria-label="Clear search"
                    data-test="clear-typed"
                    onClick={() => {
                        onChange('');
                        input.current?.focus();
                    }}
                    className="flex size-7.5 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-950 transition outline-none hover:bg-slate-200 focus-visible:ring-2 focus-visible:ring-slate-400"
                >
                    <X size={15} />
                </button>
            )}
        </div>
    );
}

/** Export to Excel; when there is nothing to export it says so and cannot be clicked. */
export function ExportButton({
    href,
    nothing,
    testId,
}: {
    href: string;
    /** Why there is nothing to export, or null when there is something. */
    nothing: string | null;
    testId: string;
}) {
    const inside = (
        <>
            <Download size={16} />
            Export to Excel
        </>
    );

    if (nothing === null) {
        return (
            <a
                href={href}
                data-test={testId}
                className={cn(SOLID_BUTTON, 'h-9 px-3.75 text-sm')}
            >
                {inside}
            </a>
        );
    }

    return (
        <span className="flex items-center gap-3">
            <span className="text-[13px] text-slate-500">{nothing}</span>
            <button
                type="button"
                disabled
                data-test={testId}
                className={cn(
                    SOLID_BUTTON,
                    'pointer-events-none h-9 px-3.75 text-sm opacity-40',
                )}
            >
                {inside}
            </button>
        </span>
    );
}

const dots = {
    amber: 'bg-amber-500',
    blue: 'bg-blue-600',
    green: 'bg-green-500',
    red: 'bg-red-500',
    grey: 'bg-slate-400',
};

export type StatusTone = keyof typeof dots;

/** A status in a small white tag with a coloured dot. */
export function StatusTag({
    tone,
    testId,
    children,
}: {
    tone: StatusTone;
    testId?: string;
    children: ReactNode;
}) {
    return (
        <span
            data-test={testId}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.25 py-0.5 text-[13px] leading-4.5 font-medium whitespace-nowrap text-slate-950"
        >
            <span className={cn('size-1.5 rounded-full', dots[tone])} />
            {children}
        </span>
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
            className="flex flex-col items-center px-6 py-14 text-center"
        >
            <span className="flex size-12 items-center justify-center rounded-full bg-slate-100">
                <Icon size={20} />
            </span>
            <p className="mt-3 max-w-full text-base font-semibold break-words">
                {title}
            </p>
            <p className="mt-1 max-w-150 text-sm text-slate-500">{detail}</p>
            {children}
        </div>
    );
}
