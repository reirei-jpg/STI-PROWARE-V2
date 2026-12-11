import { useState } from 'react';
import { BOX } from '@/components/new-look';
import { scale } from '@/components/sales-breakdown';
import { formatPeso } from '@/lib/format';
import { cn } from '@/lib/utils';

export type CollectedBar = {
    /** "2026-11-25" or "2026-11". */
    key: string;
    /** Under the bar, e.g. "Nov 25". */
    label: string;
    /** On the bar, e.g. "Nov 25, 2026" and "3 payments". */
    title: string;
    detail: string;
    centavos: number;
};

/** More bars than this would be too thin to read: the latest ones are kept. */
const MOST_BARS = 31;
const STEPS = [1, 1.5, 2, 2.5, 3, 4, 5, 7.5, 10];

/**
 * One navy bar a day (or month) with payments, the oldest first; the highest
 * is yellow. Pointing at a
 * bar, or going to it with Tab, shows its amount; every amount is also in the
 * table above it.
 */
export default function CollectedBars({
    title,
    unit,
    kept,
    bars: all,
    className,
}: {
    title: string;
    /** "days" or "months". */
    unit: string;
    /** What those days have, e.g. "cash payments". */
    kept: string;
    bars: CollectedBar[];
    className?: string;
}) {
    const [shown, setShown] = useState<string | null>(null);
    const bars = all.slice(-MOST_BARS);
    const ticks = scale(
        Math.max(0, ...bars.map((bar) => bar.centavos / 100)) || 750,
        STEPS,
    );
    const top = ticks[ticks.length - 1];
    const highest = Math.max(...bars.map((bar) => bar.centavos));
    const every = Math.ceil(bars.length / 10);

    return (
        <section
            className={cn(BOX, 'flex flex-col px-5.5 py-5', className)}
            data-test="collected-bars"
        >
            <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                <h2 className="text-base font-semibold">{title}</h2>
                <p className="text-[13px] text-slate-500">
                    {`${
                        all.length > MOST_BARS
                            ? `The latest ${MOST_BARS} of ${all.length.toLocaleString('en-PH')} ${unit} with ${kept}`
                            : `Only ${unit} with ${kept}`
                    }.${bars.length > 1 ? ` Highest ${unit === 'days' ? 'day' : 'month'} in yellow.` : ''}`}
                </p>
            </div>

            <div className="relative mt-5 ml-14 h-57">
                {ticks.map((tick) => (
                    <div
                        key={tick}
                        className="absolute inset-x-0 border-t border-slate-100"
                        style={{ bottom: `${(tick / top) * 100}%` }}
                    >
                        <span className="absolute right-full mr-2.5 -translate-y-1/2 text-xs whitespace-nowrap text-slate-500 tabular-nums">
                            ₱{tick.toLocaleString('en-PH')}
                        </span>
                    </div>
                ))}

                <ul className="absolute inset-0 flex">
                    {bars.map((bar, index) => {
                        const height = (bar.centavos / 100 / top) * 100;
                        const open = shown === bar.key;

                        return (
                            <li
                                key={bar.key}
                                className="group relative flex h-full min-w-0 flex-1 justify-center"
                                onMouseEnter={() => setShown(bar.key)}
                                onMouseLeave={() => setShown(null)}
                            >
                                <button
                                    type="button"
                                    aria-label={`${bar.title}: ${formatPeso(bar.centavos)}, ${bar.detail}`}
                                    onFocus={() => setShown(bar.key)}
                                    onBlur={() => setShown(null)}
                                    className="flex h-full w-full cursor-default items-end justify-center outline-none"
                                >
                                    <span
                                        className={cn(
                                            'w-[54%] max-w-16 min-w-1 rounded-t transition-colors',
                                            bars.length > 1 &&
                                                bar.centavos === highest
                                                ? open
                                                    ? 'bg-[#e6bf00]'
                                                    : 'bg-[#FFD400]'
                                                : open
                                                  ? 'bg-[#2160c9]'
                                                  : 'bg-[#16397f]',
                                        )}
                                        style={{ height: `${height}%` }}
                                    />
                                </button>
                                {open && (
                                    <span
                                        className={cn(
                                            'pointer-events-none absolute z-10 rounded-[10px] border border-slate-200 bg-white px-3 py-2 text-left text-[13px] whitespace-nowrap shadow-[0_10px_24px_-8px_rgba(15,23,42,0.3)]',
                                            index < bars.length / 4
                                                ? 'left-0'
                                                : index >= bars.length * 0.75
                                                  ? 'right-0'
                                                  : 'left-1/2 -translate-x-1/2',
                                        )}
                                        style={{
                                            bottom: `min(calc(${height}% + 8px), calc(100% - 58px))`,
                                        }}
                                        data-test="bar-note"
                                    >
                                        <span className="block text-slate-500">
                                            {bar.title}, {bar.detail}
                                        </span>
                                        <span className="block text-[15px] font-semibold tabular-nums">
                                            {formatPeso(bar.centavos)}
                                        </span>
                                    </span>
                                )}
                                {(bars.length - 1 - index) % every === 0 && (
                                    <span className="absolute top-full mt-2 text-xs whitespace-nowrap text-slate-500">
                                        {bar.label}
                                    </span>
                                )}
                            </li>
                        );
                    })}
                </ul>
            </div>
            <div className="h-7" />
        </section>
    );
}
