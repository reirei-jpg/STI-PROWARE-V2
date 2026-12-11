import { cn } from '@/lib/utils';

/*
 * The parts of the staff pages in the new look (11 Dec 2026, from the two
 * online templates the user picked; Collection Report first): white boxes
 * with a thin line, dark buttons and grey tabs, in PROWARE's navy and yellow.
 */

/** A white box with a thin line around it. */
export const BOX =
    'rounded-[14px] border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.05)]';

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

/** A few choices in one grey row; the chosen one is white. */
export function Tabs<Value extends string>({
    label,
    options,
    value,
    testId,
    onChange,
}: {
    /** What is chosen here, read out by screen readers. */
    label: string;
    options: { value: Value; label: string }[];
    /** None is chosen when null, e.g. when days were picked. */
    value: Value | null;
    /** Each button is found as "{testId}-{value}". */
    testId: string;
    onChange: (value: Value) => void;
}) {
    return (
        <div
            role="group"
            aria-label={label}
            className="inline-flex max-w-full flex-wrap rounded-[10px] bg-slate-100 p-0.75"
        >
            {options.map((option) => {
                const active = option.value === value;

                return (
                    <button
                        key={option.value}
                        type="button"
                        data-test={`${testId}-${option.value}`}
                        aria-pressed={active}
                        onClick={() => !active && onChange(option.value)}
                        className={cn(
                            'h-7.5 rounded-lg px-2.75 text-sm font-medium whitespace-nowrap transition outline-none focus-visible:ring-2 focus-visible:ring-slate-400',
                            active
                                ? 'bg-white text-slate-950 shadow-[0_1px_2px_rgba(15,23,42,0.14)]'
                                : 'text-slate-500 hover:text-slate-950',
                        )}
                    >
                        {option.label}
                    </button>
                );
            })}
        </div>
    );
}
