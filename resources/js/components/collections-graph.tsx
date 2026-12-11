import { router } from '@inertiajs/react';
import { LoaderCircle, RotateCw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import CashierController from '@/actions/App/Http/Controllers/CashierController';
import { scale } from '@/components/sales-breakdown';
import { formatPeso, receiptCount } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { PaymentTotals } from '@/types';

export type CollectionsPeriod = 'last_7_days' | 'last_30_days' | 'this_month';

export type CollectionsGraphData = {
    period: CollectionsPeriod;
    days: {
        date: string;
        /** "Dec 3". */
        label: string;
        count: number;
        total_centavos: number;
    }[];
    totals: PaymentTotals;
};

const periods: { value: CollectionsPeriod; label: string }[] = [
    { value: 'last_7_days', label: 'Last 7 Days' },
    { value: 'last_30_days', label: 'Last 30 Days' },
    { value: 'this_month', label: 'This Month' },
];

const edge = { left: 52, right: 20, top: 30, bottom: 26 };
/** The navy box beside a day. */
const note = { width: 128, height: 46 };

/** "₱8k", "₱2.5k", "₱500". */
function shortPeso(pesos: number): string {
    return pesos >= 1000
        ? `₱${(pesos / 1000).toLocaleString('en-PH', { maximumFractionDigits: 1 })}k`
        : `₱${pesos.toLocaleString('en-PH')}`;
}

/**
 * The cashier Dashboard's Collections card (11 Dec 2026, the user's approved
 * picture): the money collected per day as one smooth curve, the cash and
 * GCash totals, and three periods. The navy box is on the best day, or on
 * the day under the pointer. Void payments are not counted. It is drawn at
 * the size of the card, so it fills the card beside a longer list.
 */
export default function CollectionsGraph({
    data,
    className,
}: {
    data: CollectionsGraphData;
    className?: string;
}) {
    const [loading, setLoading] = useState<CollectionsPeriod | null>(null);
    const [problem, setProblem] = useState<{
        message: string;
        period: CollectionsPeriod;
    } | null>(null);
    const [hovered, setHovered] = useState<number | null>(null);
    const box = useRef<HTMLDivElement | null>(null);
    const [size, setSize] = useState({ width: 740, height: 176 });

    useEffect(() => {
        if (box.current === null) {
            return;
        }

        const observer = new ResizeObserver(([entry]) =>
            setSize({
                width: Math.max(260, entry.contentRect.width),
                height: Math.max(150, entry.contentRect.height),
            }),
        );
        observer.observe(box.current);

        return () => observer.disconnect();
    }, []);

    const choose = (period: CollectionsPeriod) => {
        setProblem(null);
        setLoading(period);
        router.get(
            CashierController.index().url,
            period === 'this_month' ? {} : { collections: period },
            {
                only: ['collectionsGraph'],
                preserveState: true,
                preserveScroll: true,
                replace: true,
                onSuccess: () => setHovered(null),
                onHttpException: () => {
                    setProblem({
                        message: 'Unable to load the graph. Try again.',
                        period,
                    });

                    return false;
                },
                onNetworkError: () => {
                    setProblem({
                        message:
                            'Unable to load the graph. Check the connection and try again.',
                        period,
                    });

                    return false;
                },
                onFinish: () => setLoading(null),
            },
        );
    };

    const { days, totals } = data;
    const pesos = days.map((day) => day.total_centavos / 100);
    const ticks = scale(Math.max(...pesos) || 750);
    const top = ticks[ticks.length - 1];
    const last = days.length - 1;
    const bottom = size.height - edge.bottom;
    const plotWidth = size.width - edge.left - edge.right;
    const step = plotWidth / Math.max(1, last);
    const xOf = (index: number) =>
        last === 0 ? edge.left + plotWidth / 2 : edge.left + index * step;
    const yOf = (value: number) => bottom - (value / top) * (bottom - edge.top);
    const curve = pesos
        .map((value, index) => {
            if (index === 0) {
                return `M${xOf(0)},${yOf(value)}`;
            }

            const middle = (xOf(index - 1) + xOf(index)) / 2;

            return `C${middle},${yOf(pesos[index - 1])} ${middle},${yOf(value)} ${xOf(index)},${yOf(value)}`;
        })
        .join(' ');
    const nothingCollected = totals.count === 0;
    const best = pesos.indexOf(Math.max(...pesos));
    const shown = hovered ?? (nothingCollected ? null : best);
    const day = shown === null ? null : days[shown];
    const every = Math.max(1, Math.ceil(days.length / (size.width / 100)));

    return (
        <section
            className={cn('flex flex-col px-5.5 pt-4 pb-3', className)}
            data-test="collections-graph"
        >
            <div className="flex min-h-10 flex-wrap items-center justify-between gap-x-3 gap-y-2">
                <div className="flex flex-wrap items-baseline gap-x-3">
                    <h2 className="text-[17px] font-black tracking-tight text-slate-900">
                        Collections
                    </h2>
                    <p className="text-[13px] text-slate-500">
                        Cash{' '}
                        <b className="font-black text-slate-900">
                            {formatPeso(totals.cash_centavos)}
                        </b>{' '}
                        · GCash{' '}
                        <b className="font-black text-slate-900">
                            {formatPeso(totals.gcash_centavos)}
                        </b>
                    </p>
                </div>
                <div
                    className="flex rounded-full bg-slate-100 p-1"
                    role="group"
                    aria-label="Collections period"
                >
                    {periods.map((period) => (
                        <button
                            key={period.value}
                            type="button"
                            aria-pressed={data.period === period.value}
                            disabled={loading !== null}
                            onClick={() => choose(period.value)}
                            className={cn(
                                'inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-bold whitespace-nowrap transition disabled:cursor-wait',
                                data.period === period.value
                                    ? 'bg-white text-[#0f2a63] shadow-[0_2px_6px_rgba(15,42,99,0.14)]'
                                    : 'text-slate-500 hover:text-slate-900',
                            )}
                        >
                            {loading === period.value && (
                                <LoaderCircle
                                    size={14}
                                    className="animate-spin"
                                />
                            )}
                            {period.label}
                        </button>
                    ))}
                </div>
            </div>

            {problem && (
                <div
                    role="alert"
                    className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-red-50 px-3.5 py-2 text-sm font-bold text-red-700"
                >
                    {problem.message}
                    <button
                        type="button"
                        onClick={() => choose(problem.period)}
                        className="inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-white px-3.5 py-1.5 text-sm font-black text-red-700 transition hover:bg-red-100"
                    >
                        <RotateCw size={14} />
                        Try again
                    </button>
                </div>
            )}

            <div
                ref={box}
                className={cn(
                    'relative mt-1 min-h-44 flex-1 transition-opacity',
                    loading !== null && 'opacity-60',
                )}
            >
                <svg
                    viewBox={`0 0 ${size.width} ${size.height}`}
                    className="absolute inset-0 size-full"
                    role="img"
                    aria-label={`Collections per day, ${days[0]?.label} to today: ${formatPeso(totals.total_centavos)}`}
                    onMouseLeave={() => setHovered(null)}
                >
                    <defs>
                        <linearGradient
                            id="collections-fill"
                            x1="0"
                            y1="0"
                            x2="0"
                            y2="1"
                        >
                            <stop
                                offset="0"
                                stopColor="#0D6EFD"
                                stopOpacity="0.32"
                            />
                            <stop
                                offset="1"
                                stopColor="#0D6EFD"
                                stopOpacity="0"
                            />
                        </linearGradient>
                        {/* In the card's own units: a flat line has no height for a gradient to follow. */}
                        <linearGradient
                            id="collections-line"
                            gradientUnits="userSpaceOnUse"
                            x1={edge.left}
                            y1="0"
                            x2={size.width - edge.right}
                            y2="0"
                        >
                            <stop offset="0" stopColor="#60a5fa" />
                            <stop offset="1" stopColor="#16397f" />
                        </linearGradient>
                    </defs>

                    {ticks.map((tick) => (
                        <g key={tick}>
                            <line
                                x1={edge.left}
                                x2={size.width - edge.right}
                                y1={yOf(tick)}
                                y2={yOf(tick)}
                                className="stroke-slate-200"
                                strokeDasharray={tick === 0 ? undefined : '3 6'}
                            />
                            <text
                                x={edge.left - 10}
                                y={yOf(tick) + 4}
                                textAnchor="end"
                                className="fill-slate-400 text-[11.5px]"
                            >
                                {shortPeso(tick)}
                            </text>
                        </g>
                    ))}

                    {days.map((each, index) =>
                        index === last ||
                        (index % every === 0 && last - index > every / 2) ? (
                            <text
                                key={each.date}
                                x={xOf(index)}
                                y={size.height - 6}
                                textAnchor={
                                    index === last && last > 0
                                        ? 'end'
                                        : 'middle'
                                }
                                className="fill-slate-400 text-[11.5px]"
                            >
                                {index === last ? 'Today' : each.label}
                            </text>
                        ) : null,
                    )}

                    {last > 0 && (
                        <>
                            <path
                                d={`${curve} L${xOf(last)},${bottom} L${xOf(0)},${bottom} Z`}
                                fill="url(#collections-fill)"
                            />
                            <path
                                d={curve}
                                fill="none"
                                stroke="url(#collections-line)"
                                strokeWidth={3.5}
                                strokeLinecap="round"
                            />
                        </>
                    )}

                    {day !== null && shown !== null && (
                        <DayNote
                            x={xOf(shown)}
                            y={yOf(pesos[shown])}
                            bottom={bottom}
                            toTheLeft={xOf(shown) > size.width / 2}
                            title={`${day.label} · ${receiptCount(day.count)}`}
                            amount={formatPeso(day.total_centavos)}
                        />
                    )}

                    {days.map((each, index) => (
                        <rect
                            key={`hover-${each.date}`}
                            x={last === 0 ? edge.left : xOf(index) - step / 2}
                            y={0}
                            width={last === 0 ? plotWidth : step}
                            height={bottom}
                            fill="transparent"
                            onMouseEnter={() => setHovered(index)}
                        />
                    ))}
                </svg>

                {nothingCollected && hovered === null && (
                    <p className="pointer-events-none absolute inset-x-0 top-[38%] text-center text-sm font-bold text-slate-400">
                        No payments for this period.
                    </p>
                )}
            </div>
        </section>
    );
}

/** One day on the curve: its dot and the navy box with its payments and amount. */
function DayNote({
    x,
    y,
    bottom,
    toTheLeft,
    title,
    amount,
}: {
    x: number;
    y: number;
    bottom: number;
    toTheLeft: boolean;
    title: string;
    amount: string;
}) {
    const noteX = toTheLeft ? x - note.width - 18 : x + 18;
    const noteY = Math.min(Math.max(2, y - 22), bottom - note.height - 4);

    return (
        <g className="pointer-events-none">
            <line
                x1={x}
                x2={x}
                y1={y}
                y2={bottom}
                stroke="#0D6EFD"
                strokeOpacity={0.35}
                strokeDasharray="3 4"
            />
            <circle cx={x} cy={y} r={10} fill="#0D6EFD" fillOpacity={0.18} />
            <circle
                cx={x}
                cy={y}
                r={5.5}
                fill="#fff"
                stroke="#0D6EFD"
                strokeWidth={3}
            />
            <g transform={`translate(${noteX},${noteY})`}>
                <rect
                    width={note.width}
                    height={note.height}
                    rx={12}
                    fill="#0f2a63"
                />
                <text x={14} y={19} fill="#b6c6ea" className="text-[11px]">
                    {title}
                </text>
                <text
                    x={14}
                    y={36}
                    fill="#FFD400"
                    className="text-[14.5px] font-extrabold"
                >
                    {amount}
                </text>
            </g>
        </g>
    );
}
