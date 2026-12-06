import { Link, router } from '@inertiajs/react';
import {
    ArrowRight,
    Check,
    ChevronDown,
    LoaderCircle,
    RotateCw,
} from 'lucide-react';
import { useState } from 'react';
import SalesReportController from '@/actions/App/Http/Controllers/SalesReportController';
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

const chart = {
    width: 640,
    height: 205,
    left: 52,
    right: 24,
    top: 28,
    bottom: 30,
};
const plotWidth = chart.width - chart.left - chart.right;
const plotHeight = chart.height - chart.top - chart.bottom;

/** "₱8k", "₱2.5k", "₱500". */
function shortPeso(pesos: number): string {
    return pesos >= 1000
        ? `₱${(pesos / 1000).toLocaleString('en-PH', { maximumFractionDigits: 1 })}k`
        : `₱${pesos.toLocaleString('en-PH')}`;
}

/**
 * The Specialist dashboard's Sales card (6 Dec 2026, the user's approved
 * picture): a line graph of the sales (blue, shaded) and the gross profit
 * (green) per day, labels on the best day and on the last day, period
 * buttons (This Month opens a list of earlier months with sales), and the
 * totals with Open Sales Report. Only released orders count, as in the
 * Sales Report.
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
    const pesos = days.map((day) => day.sales_centavos / 100);
    const profits = days.map((day) =>
        Math.max(0, (day.profit_centavos ?? 0) / 100),
    );
    const ticks = scale(Math.max(...pesos, ...profits) || 3000);
    const top = ticks[ticks.length - 1];
    const xOf = (index: number) =>
        days.length === 1
            ? chart.left + plotWidth / 2
            : chart.left + (index / (days.length - 1)) * plotWidth;
    const yOf = (value: number) =>
        chart.top + plotHeight - (value / top) * plotHeight;
    const salesPoints = pesos
        .map((value, index) => `${xOf(index)},${yOf(value)}`)
        .join(' ');
    const profitPoints = profits
        .map((value, index) => `${xOf(index)},${yOf(value)}`)
        .join(' ');
    const bottom = chart.top + plotHeight;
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
    const monthButtonClass = (active: boolean) =>
        cn(
            'inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[13px] font-black whitespace-nowrap transition disabled:cursor-wait',
            active
                ? 'bg-[#0D6EFD] text-white shadow-sm'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200',
        );
    const every = Math.max(1, Math.ceil(days.length / 7));
    const dot = days.length > 15 ? 3 : 4.5;
    const hoveredDay = hovered === null ? null : days[hovered];

    return (
        <section className="flex flex-col rounded-3xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                    <h2 className="text-sm font-black tracking-wide text-slate-700 uppercase">
                        Sales
                    </h2>
                    <div className="flex gap-2 text-[11px] font-bold whitespace-nowrap text-slate-600">
                        <span className="flex items-center gap-1.5">
                            <span className="h-0.75 w-3 rounded-full bg-[#0D6EFD]" />
                            Sales
                        </span>
                        <span className="flex items-center gap-1.5">
                            <span className="h-0.75 w-3 rounded-full bg-emerald-500" />
                            Gross Profit
                        </span>
                    </div>
                </div>
                <div
                    className="flex gap-1"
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
                            className={cn(
                                'inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[13px] font-black whitespace-nowrap transition disabled:cursor-wait',
                                data.period === period.value
                                    ? 'bg-[#0D6EFD] text-white shadow-sm'
                                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200',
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
                            className={monthButtonClass(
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
                                    className={monthButtonClass(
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
                                            'flex cursor-pointer items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm font-bold text-slate-700',
                                            data.period === month.value &&
                                                'bg-blue-50 font-black text-blue-700',
                                        )}
                                    >
                                        {month.label}
                                        <span className="flex items-center gap-1 text-xs font-semibold text-slate-400">
                                            {month.note}
                                            {data.period === month.value && (
                                                <Check
                                                    size={14}
                                                    className="text-blue-700"
                                                />
                                            )}
                                        </span>
                                    </DropdownMenuItem>
                                ))}
                            </DropdownMenuContent>
                        </DropdownMenu>
                    )}
                </div>
            </div>

            {problem && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-sm font-bold text-red-700">
                    {problem.message}
                    <button
                        type="button"
                        onClick={() => choose(problem.period)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-sm font-black text-red-700 transition hover:bg-red-100"
                    >
                        <RotateCw size={14} />
                        Try again
                    </button>
                </div>
            )}

            <div
                className={cn(
                    'relative mt-2',
                    loading !== null && 'opacity-60',
                )}
            >
                <svg
                    viewBox={`0 0 ${chart.width} ${chart.height}`}
                    className="block h-auto w-full"
                    role="img"
                    aria-label={`Sales and profit per day, ${days[0]?.label} to today`}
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
                                stopColor="#0D6EFD"
                                stopOpacity="0.2"
                            />
                            <stop
                                offset="1"
                                stopColor="#0D6EFD"
                                stopOpacity="0"
                            />
                        </linearGradient>
                    </defs>

                    {ticks.map((tick) => (
                        <g key={tick}>
                            <line
                                x1={chart.left}
                                x2={chart.width - chart.right}
                                y1={yOf(tick)}
                                y2={yOf(tick)}
                                className={
                                    tick === 0
                                        ? 'stroke-slate-300'
                                        : 'stroke-slate-200'
                                }
                            />
                            <text
                                x={chart.left - 8}
                                y={yOf(tick) + 4}
                                textAnchor="end"
                                className="fill-slate-400 text-[11px] font-semibold"
                            >
                                {shortPeso(tick)}
                            </text>
                        </g>
                    ))}

                    {days.map((day, index) =>
                        index === last ||
                        (index % every === 0 && last - index > every / 2) ? (
                            <text
                                key={day.date}
                                x={xOf(index)}
                                y={chart.height - 8}
                                textAnchor={
                                    index === last && days.length > 1
                                        ? 'end'
                                        : 'middle'
                                }
                                className="fill-slate-500 text-[11.5px] font-bold"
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
                            y1={chart.top}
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
                        stroke="#10b981"
                        strokeWidth={2.5}
                        strokeLinejoin="round"
                    />
                    <polyline
                        points={salesPoints}
                        fill="none"
                        stroke="#0D6EFD"
                        strokeWidth={3}
                        strokeLinejoin="round"
                    />

                    {profits.map((value, index) => (
                        <circle
                            key={`profit-${days[index].date}`}
                            cx={xOf(index)}
                            cy={yOf(value)}
                            r={dot - 1}
                            fill="#10b981"
                        />
                    ))}
                    {pesos.map((value, index) => (
                        <circle
                            key={`sales-${days[index].date}`}
                            cx={xOf(index)}
                            cy={yOf(value)}
                            r={
                                index === last || index === hovered
                                    ? dot + 1
                                    : dot
                            }
                            fill="#fff"
                            stroke="#0D6EFD"
                            strokeWidth={2.5}
                        />
                    ))}

                    {!nothingSold &&
                        [...new Set([best, last])].map((index) => (
                            <text
                                key={`label-${index}`}
                                x={xOf(index)}
                                y={yOf(pesos[index]) - 10}
                                textAnchor={
                                    index === last && days.length > 1
                                        ? 'end'
                                        : 'middle'
                                }
                                className="fill-blue-800 text-[11.5px] font-extrabold"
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
                            y={chart.top}
                            width={plotWidth / Math.max(1, days.length - 1)}
                            height={plotHeight}
                            fill="transparent"
                            onMouseEnter={() => setHovered(index)}
                        />
                    ))}
                </svg>

                {nothingSold && (
                    <p className="pointer-events-none absolute inset-x-0 top-[38%] text-center text-sm font-bold text-slate-400">
                        No sales for this period.
                    </p>
                )}

                {hoveredDay && (
                    <div
                        className="pointer-events-none absolute top-0 z-10 w-max -translate-x-1/2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs shadow-md"
                        style={{
                            left: `${Math.min(85, Math.max(15, (xOf(hovered ?? 0) / chart.width) * 100))}%`,
                        }}
                    >
                        <p className="font-black text-slate-900">
                            {hovered === last && lastLabel
                                ? `${lastLabel}, ${hoveredDay.label}`
                                : hoveredDay.label}
                        </p>
                        <p className="font-bold text-blue-700">
                            Sales {formatPeso(hoveredDay.sales_centavos)}
                        </p>
                        <p className="font-bold text-emerald-700">
                            Gross Profit{' '}
                            {formatPeso(hoveredDay.profit_centavos)}
                        </p>
                        <p className="text-slate-500">
                            {hoveredDay.orders}{' '}
                            {hoveredDay.orders === 1 ? 'Order' : 'Orders'}
                        </p>
                    </div>
                )}
            </div>

            <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-sm text-slate-700">
                <span>
                    Sales{' '}
                    <b className="font-black text-slate-900">
                        {formatPeso(totals.sales_centavos)}
                    </b>{' '}
                    · Gross Profit{' '}
                    <b
                        className={cn(
                            'font-black',
                            totals.profit_centavos !== null &&
                                totals.profit_centavos < 0
                                ? 'text-red-600'
                                : 'text-emerald-700',
                        )}
                    >
                        {formatPeso(totals.profit_centavos)}
                    </b>{' '}
                    · {totals.orders.toLocaleString('en-PH')}{' '}
                    {totals.orders === 1 ? 'Order' : 'Orders'}
                </span>
                <Link
                    href={SalesReportController.index()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-sm font-black text-blue-700 transition hover:bg-blue-100"
                >
                    Open Sales Report
                    <ArrowRight size={15} />
                </Link>
            </div>
        </section>
    );
}
