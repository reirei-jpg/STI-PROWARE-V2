import { Link, router } from '@inertiajs/react';
import {
    ArrowRight,
    Check,
    ChevronDown,
    LoaderCircle,
    RotateCw,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import SalesReportController from '@/actions/App/Http/Controllers/SalesReportController';
import { BOX, LINE_BUTTON, TAB_ROW, tabClassName } from '@/components/new-look';
import { scale } from '@/components/sales-breakdown';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { formatPeso } from '@/lib/format';
import { cn } from '@/lib/utils';
import { dashboard } from '@/routes';

/** A named period, or an earlier month with sales such as "2026-11". */
export type SalesGraphPeriod =
    | 'last_7_days'
    | 'last_30_days'
    | 'this_month'
    | (string & {});

export type SalesGraphData = {
    period: SalesGraphPeriod;
    /** The earlier months with sales, newest first: "2026-11", "November 2026". */
    months: { value: string; label: string }[];
    from: string;
    to: string;
    days: {
        date: string;
        /** "Dec 3". */
        label: string;
        orders: number;
        sales_centavos: number;
        /** Null while none of the day's sales has a Cost. */
        profit_centavos: number | null;
    }[];
    totals: {
        orders: number;
        sales_centavos: number;
        profit_centavos: number | null;
    };
};

const periods: { value: SalesGraphPeriod; label: string }[] = [
    { value: 'last_7_days', label: 'Last 7 Days' },
    { value: 'last_30_days', label: 'Last 30 Days' },
];

const SALES = '#16397f';
const PROFIT = '#22c55e';

/** The space around the lines, for the amounts and the days. */
const edge = { left: 46, right: 18, top: 26, bottom: 28 };

/** "₱8k", "₱2.5k", "₱500". */
function shortPeso(pesos: number): string {
    return pesos >= 1000
        ? `₱${(pesos / 1000).toLocaleString('en-PH', { maximumFractionDigits: 1 })}k`
        : `₱${pesos.toLocaleString('en-PH')}`;
}

/**
 * The Specialist dashboard's Sales box (6 Dec 2026; the new look from the
 * approved picture, 11 Dec 2026): a line graph of the sales (navy, shaded)
 * and the gross profit (green) per day, the totals beside their colours, the
 * periods (This Month opens a list of earlier months with sales), and Sales
 * Report. Only released orders count, as in the Sales Report. It is drawn to
 * the size of its box, so its letters keep their size.
 */
export default function DashboardSalesGraph({
    data,
}: {
    data: SalesGraphData;
}) {
    const [loading, setLoading] = useState<SalesGraphPeriod | null>(null);
    const [problem, setProblem] = useState<{
        message: string;
        period: SalesGraphPeriod;
    } | null>(null);
    const [hovered, setHovered] = useState<number | null>(null);
    const box = useRef<HTMLDivElement>(null);
    const [size, setSize] = useState({ width: 816, height: 260 });

    useEffect(() => {
        if (box.current === null) {
            return;
        }

        const watcher = new ResizeObserver(([entry]) =>
            setSize({
                width: Math.max(240, Math.round(entry.contentRect.width)),
                height: Math.max(180, Math.round(entry.contentRect.height)),
            }),
        );
        watcher.observe(box.current);

        return () => watcher.disconnect();
    }, []);

    const choose = (period: SalesGraphPeriod) => {
        setProblem(null);
        setLoading(period);
        router.get(
            dashboard().url,
            period === 'this_month' ? {} : { sales: period },
            {
                only: ['salesGraph'],
                preserveState: true,
                preserveScroll: true,
                replace: true,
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
    const plotWidth = size.width - edge.left - edge.right;
    const plotHeight = size.height - edge.top - edge.bottom;
    const pesos = days.map((day) => day.sales_centavos / 100);
    const profits = days.map((day) =>
        Math.max(0, (day.profit_centavos ?? 0) / 100),
    );
    const ticks = scale(Math.max(...pesos, ...profits) || 3000);
    const top = ticks[ticks.length - 1];
    const xOf = (index: number) =>
        days.length === 1
            ? edge.left + plotWidth / 2
            : edge.left + (index / (days.length - 1)) * plotWidth;
    const yOf = (value: number) =>
        edge.top + plotHeight - (value / top) * plotHeight;
    const salesPoints = pesos
        .map((value, index) => `${xOf(index)},${yOf(value)}`)
        .join(' ');
    const profitPoints = profits
        .map((value, index) => `${xOf(index)},${yOf(value)}`)
        .join(' ');
    const bottom = edge.top + plotHeight;
    const area = `${xOf(0)},${bottom} ${salesPoints} ${xOf(days.length - 1)},${bottom}`;
    const last = days.length - 1;
    const best = pesos.reduce(
        (bestIndex, value, index) =>
            value > pesos[bestIndex] ? index : bestIndex,
        0,
    );
    const nothingSold = totals.sales_centavos === 0;
    const chosenMonth = data.months.find(
        (month) => month.value === data.period,
    );
    // An earlier month ends on its last day, not today.
    const lastLabel = chosenMonth ? null : 'Today';
    const monthButtonActive =
        chosenMonth !== undefined || data.period === 'this_month';
    const thisMonthName = new Intl.DateTimeFormat('en-PH', {
        month: 'long',
        year: 'numeric',
    }).format(new Date());
    // As many days as there is room for.
    const every = Math.max(
        1,
        Math.ceil(days.length / Math.max(2, Math.floor(plotWidth / 62))),
    );
    // The amount of the last day too, when it is not on top of the best one.
    const amountsOn =
        last !== best && pesos[last] > 0 && xOf(last) - xOf(best) > 80
            ? [best, last]
            : [best];
    const dot = days.length > 15 ? 3 : 4.5;
    const hoveredDay = hovered === null ? null : days[hovered];

    return (
        <section
            data-test="sales-graph"
            className={cn(BOX, 'flex min-w-0 flex-col px-5.5 pt-3.25 pb-2.5')}
        >
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                <h2 className="text-base leading-5.5 font-semibold">Sales</h2>
                <div className="flex flex-wrap items-center gap-2.5">
                    <div
                        className={TAB_ROW}
                        role="group"
                        aria-label="Sales graph period"
                    >
                        {periods.map((period) => (
                            <button
                                key={period.value}
                                type="button"
                                aria-pressed={data.period === period.value}
                                disabled={loading !== null}
                                onClick={() => choose(period.value)}
                                data-test={`sales-${period.value}`}
                                className={tabClassName(
                                    data.period === period.value,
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
                        {data.months.length === 0 ? (
                            <button
                                type="button"
                                aria-pressed={data.period === 'this_month'}
                                disabled={loading !== null}
                                onClick={() => choose('this_month')}
                                className={tabClassName(
                                    data.period === 'this_month',
                                )}
                            >
                                {loading === 'this_month' && (
                                    <LoaderCircle
                                        size={14}
                                        className="animate-spin"
                                    />
                                )}
                                This Month
                            </button>
                        ) : (
                            <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                    <button
                                        type="button"
                                        aria-pressed={monthButtonActive}
                                        disabled={loading !== null}
                                        data-test="sales-month"
                                        className={tabClassName(
                                            monthButtonActive,
                                        )}
                                    >
                                        {loading !== null &&
                                            !periods.some(
                                                (period) =>
                                                    period.value === loading,
                                            ) && (
                                                <LoaderCircle
                                                    size={14}
                                                    className="animate-spin"
                                                />
                                            )}
                                        {chosenMonth?.label ?? 'This Month'}
                                        <ChevronDown size={14} />
                                    </button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent
                                    align="end"
                                    className="w-60 rounded-xl p-1.5"
                                >
                                    {[
                                        {
                                            value: 'this_month',
                                            label: 'This Month',
                                            note: thisMonthName,
                                        },
                                        ...data.months.map((month) => ({
                                            ...month,
                                            note: '',
                                        })),
                                    ].map((month) => (
                                        <DropdownMenuItem
                                            key={month.value}
                                            onSelect={() => choose(month.value)}
                                            className={cn(
                                                'flex cursor-pointer items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm text-slate-950 focus:bg-slate-100',
                                                data.period === month.value &&
                                                    'bg-slate-100 font-semibold',
                                            )}
                                        >
                                            {month.label}
                                            <span className="flex items-center gap-1 text-xs font-normal text-slate-500">
                                                {month.note}
                                                {data.period ===
                                                    month.value && (
                                                    <Check
                                                        size={14}
                                                        className="text-slate-950"
                                                    />
                                                )}
                                            </span>
                                        </DropdownMenuItem>
                                    ))}
                                </DropdownMenuContent>
                            </DropdownMenu>
                        )}
                    </div>
                    <Link
                        href={SalesReportController.index()}
                        data-test="open-sales-report"
                        className={cn(LINE_BUTTON, 'h-8 px-3 text-[13.5px]')}
                    >
                        Sales Report
                        <ArrowRight size={14} />
                    </Link>
                </div>
            </div>
            <p className="mt-1 flex flex-wrap gap-x-3.25 text-[13px] leading-4.5 whitespace-nowrap text-slate-500 tabular-nums">
                <Total
                    colour={SALES}
                    label="Sales"
                    amount={formatPeso(totals.sales_centavos)}
                />
                <Total
                    colour={PROFIT}
                    label="Gross profit"
                    amount={formatPeso(totals.profit_centavos)}
                    loss={
                        totals.profit_centavos !== null &&
                        totals.profit_centavos < 0
                    }
                />
                <span>
                    {totals.orders.toLocaleString('en-PH')}{' '}
                    {totals.orders === 1 ? 'order' : 'orders'}
                </span>
            </p>

            {problem && (
                <div
                    role="alert"
                    className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-red-50 px-3.5 py-2 text-sm font-medium text-red-700"
                >
                    {problem.message}
                    <button
                        type="button"
                        onClick={() => choose(problem.period)}
                        className={cn(LINE_BUTTON, 'h-8 px-3 text-[13px]')}
                    >
                        <RotateCw size={14} />
                        Try again
                    </button>
                </div>
            )}

            <div
                ref={box}
                aria-busy={loading !== null}
                className={cn(
                    'relative mt-1.5 min-h-50 flex-1 transition-opacity xl:min-h-56 min-[93.75rem]:min-h-66',
                    loading !== null && 'opacity-50',
                )}
            >
                <svg
                    viewBox={`0 0 ${size.width} ${size.height}`}
                    className="absolute inset-0 size-full"
                    role="img"
                    aria-label={`Sales and profit per day, ${days[0]?.label} to ${lastLabel ? 'today' : days[last]?.label}`}
                    onMouseLeave={() => setHovered(null)}
                >
                    <defs>
                        <linearGradient
                            id="dashboard-sales-fill"
                            x1="0"
                            y1="0"
                            x2="0"
                            y2="1"
                        >
                            <stop
                                offset="0"
                                stopColor={SALES}
                                stopOpacity="0.2"
                            />
                            <stop
                                offset="1"
                                stopColor={SALES}
                                stopOpacity="0"
                            />
                        </linearGradient>
                    </defs>

                    {ticks.map((tick) => (
                        <g key={tick}>
                            <line
                                x1={edge.left}
                                x2={size.width - edge.right}
                                y1={yOf(tick)}
                                y2={yOf(tick)}
                                className="stroke-slate-100"
                            />
                            <text
                                x={edge.left - 9}
                                y={yOf(tick) + 4}
                                textAnchor="end"
                                className="fill-slate-500 text-xs tabular-nums"
                            >
                                {shortPeso(tick)}
                            </text>
                        </g>
                    ))}

                    {days.map((day, index) =>
                        index === last ||
                        (index % every === 0 && last - index >= every) ? (
                            <text
                                key={day.date}
                                x={xOf(index)}
                                y={size.height - 6}
                                textAnchor={
                                    index === last && days.length > 1
                                        ? 'end'
                                        : 'middle'
                                }
                                className="fill-slate-500 text-xs"
                            >
                                {index === last && lastLabel
                                    ? lastLabel
                                    : day.label}
                            </text>
                        ) : null,
                    )}

                    {hovered !== null && (
                        <line
                            x1={xOf(hovered)}
                            x2={xOf(hovered)}
                            y1={edge.top}
                            y2={bottom}
                            className="stroke-slate-300"
                            strokeDasharray="3 3"
                        />
                    )}

                    {days.length > 1 && (
                        <polygon
                            points={area}
                            fill="url(#dashboard-sales-fill)"
                        />
                    )}
                    <polyline
                        points={profitPoints}
                        fill="none"
                        stroke={PROFIT}
                        strokeWidth={2.5}
                        strokeLinejoin="round"
                    />
                    <polyline
                        points={salesPoints}
                        fill="none"
                        stroke={SALES}
                        strokeWidth={3}
                        strokeLinejoin="round"
                    />

                    {profits.map((value, index) => (
                        <circle
                            key={`profit-${days[index].date}`}
                            cx={xOf(index)}
                            cy={yOf(value)}
                            r={dot - 1}
                            fill={PROFIT}
                        />
                    ))}
                    {pesos.map((value, index) => (
                        <circle
                            key={`sales-${days[index].date}`}
                            cx={xOf(index)}
                            cy={yOf(value)}
                            r={index === hovered ? dot + 1 : dot}
                            fill="#fff"
                            stroke={SALES}
                            strokeWidth={2.5}
                        />
                    ))}

                    {!nothingSold &&
                        hovered === null &&
                        amountsOn.map((index) => (
                            <text
                                key={`label-${index}`}
                                x={xOf(index)}
                                y={yOf(pesos[index]) - 10}
                                textAnchor={
                                    index === last && days.length > 1
                                        ? 'end'
                                        : 'middle'
                                }
                                className="fill-slate-950 text-[13px] font-semibold tabular-nums"
                            >
                                {formatPeso(days[index].sales_centavos).replace(
                                    '.00',
                                    '',
                                )}
                            </text>
                        ))}

                    {days.map((day, index) => (
                        <rect
                            key={`hover-${day.date}`}
                            x={
                                xOf(index) -
                                plotWidth / Math.max(1, days.length - 1) / 2
                            }
                            y={edge.top}
                            width={plotWidth / Math.max(1, days.length - 1)}
                            height={plotHeight}
                            fill="transparent"
                            onMouseEnter={() => setHovered(index)}
                        />
                    ))}
                </svg>

                {nothingSold && (
                    <p className="pointer-events-none absolute inset-x-0 top-[38%] text-center text-sm font-medium text-slate-500">
                        No sales for this period.
                    </p>
                )}

                {hoveredDay && (
                    <div
                        data-test="sales-note"
                        className={cn(
                            'pointer-events-none absolute top-6 z-10 rounded-[10px] border border-slate-200 bg-white px-3 py-2 text-[13px] whitespace-nowrap text-slate-500 shadow-[0_10px_24px_-8px_rgba(15,23,42,0.3)]',
                            // Beside the day, on the side with more room.
                            xOf(hovered ?? 0) > size.width / 2 &&
                                '-translate-x-full',
                        )}
                        style={{
                            left:
                                xOf(hovered ?? 0) +
                                (xOf(hovered ?? 0) > size.width / 2 ? -14 : 14),
                        }}
                    >
                        <p>
                            {hovered === last && lastLabel
                                ? `${lastLabel}, ${hoveredDay.label}`
                                : hoveredDay.label}
                            , {hoveredDay.orders}{' '}
                            {hoveredDay.orders === 1 ? 'order' : 'orders'}
                        </p>
                        <p>
                            <Total
                                colour={SALES}
                                label="Sales"
                                amount={formatPeso(hoveredDay.sales_centavos)}
                            />
                        </p>
                        <p>
                            <Total
                                colour={PROFIT}
                                label="Gross profit"
                                amount={formatPeso(hoveredDay.profit_centavos)}
                                loss={(hoveredDay.profit_centavos ?? 0) < 0}
                            />
                        </p>
                    </div>
                )}
            </div>
        </section>
    );
}

/** An amount beside the colour of its line. */
function Total({
    colour,
    label,
    amount,
    loss = false,
}: {
    colour: string;
    label: string;
    amount: string;
    /** Less than nothing: shown in red. */
    loss?: boolean;
}) {
    return (
        <span className="inline-flex items-center gap-1.5">
            <span
                className="size-2.25 rounded-full"
                style={{ backgroundColor: colour }}
            />
            {label}
            <b
                className={cn(
                    'font-semibold tabular-nums',
                    loss ? 'text-red-700' : 'text-slate-950',
                )}
            >
                {amount}
            </b>
        </span>
    );
}
