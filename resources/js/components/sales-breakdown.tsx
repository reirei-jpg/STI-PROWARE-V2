import { Download } from 'lucide-react';
import type { ReactNode } from 'react';
import { formatPeso } from '@/lib/format';
import { formatUnits } from '@/lib/units';
import type {
    OptionRow,
    SalesByOption,
    SalesReportFilters,
    StockTrend,
    TrendRow,
} from '@/types';

type Speed = SalesReportFilters['speed'];

const speeds: { value: Speed; label: string }[] = [
    { value: 'all', label: 'All products' },
    { value: 'fast', label: 'Fast-moving (10 or more pieces sold)' },
    { value: 'slow', label: 'Slow-moving (1 to 9 pieces sold)' },
];

const emptyText: Record<Speed, string> = {
    all: 'Nothing was released to buyers in this period.',
    fast: 'No product sold 10 or more pieces in this period.',
    slow: 'No product sold 1 to 9 pieces in this period.',
};

/**
 * Sales Reports, By Size, Color, Grade (panel revision D1): the pieces
 * released to buyers in the period and what they paid, in three tables (by
 * size, color and grade level) with the products that sold most in each.
 * "Show" keeps every product, only the Fast-moving (10 or more pieces sold in
 * the period) or only the Slow-moving (1 to 9). Each table adds up to the
 * total of the products shown; Export to Excel downloads the three tables.
 */
export function OptionTables({
    data,
    speed,
    onSpeed,
    exportUrl,
}: {
    data: SalesByOption;
    speed: Speed;
    onSpeed: (speed: Speed) => void;
    exportUrl: string;
}) {
    return (
        <div className="space-y-5 p-6">
            <Toolbar exportUrl={exportUrl}>
                <label className="flex items-center gap-2 text-sm font-bold text-slate-700">
                    Show
                    <select
                        value={speed}
                        onChange={(event) =>
                            onSpeed(event.target.value as Speed)
                        }
                        className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-slate-900 shadow-sm"
                    >
                        {speeds.map((option) => (
                            <option key={option.value} value={option.value}>
                                {option.label}
                            </option>
                        ))}
                    </select>
                </label>
            </Toolbar>

            {data.pieces === 0 ? (
                <p className="py-10 text-center text-sm text-slate-500">
                    {emptyText[speed]}
                </p>
            ) : (
                <>
                    <OptionTable title="Size" rows={data.size} data={data} />
                    <OptionTable title="Color" rows={data.color} data={data} />
                    <OptionTable
                        title="Grade Level"
                        rows={data.grade}
                        data={data}
                    />
                    <p className="text-xs text-slate-500">
                        {data.products}{' '}
                        {data.products === 1 ? 'product' : 'products'} ·{' '}
                        {formatUnits(data.pieces, 'Piece')} released ·{' '}
                        {formatPeso(data.price_total_centavos)} in sales.
                        {speed === 'all' && ' The same as the Sales tab.'} Grade
                        11 and 12 come from a product&apos;s Program option;
                        College and Senior High from its category.
                    </p>
                </>
            )}
        </div>
    );
}

function OptionTable({
    title,
    rows,
    data,
}: {
    title: string;
    rows: OptionRow[];
    data: SalesByOption;
}) {
    return (
        <div className="overflow-x-auto rounded-2xl border border-slate-200">
            <table className="w-full min-w-180 text-sm">
                <thead className="bg-slate-50 text-xs font-black tracking-wide text-slate-500 uppercase">
                    <tr>
                        <th className="w-40 px-4 py-2.5 text-left">{title}</th>
                        <th className="px-4 py-2.5 text-right">Pieces Sold</th>
                        <th className="px-4 py-2.5 text-right">Sales</th>
                        <th className="px-4 py-2.5 text-right">Share</th>
                        <th className="px-4 py-2.5 text-left">Top Products</th>
                    </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                    {rows.map((row) => (
                        <tr key={row.label}>
                            <td className="px-4 py-2.5 font-black text-slate-900">
                                {row.label}
                            </td>
                            <td className="px-4 py-2.5 text-right font-bold whitespace-nowrap text-slate-900">
                                {formatUnits(row.pieces, 'Piece')}
                            </td>
                            <td className="px-4 py-2.5 text-right whitespace-nowrap text-slate-700">
                                {formatPeso(row.price_total_centavos)}
                            </td>
                            <td className="px-4 py-2.5 text-right whitespace-nowrap text-slate-700">
                                {row.share}%
                            </td>
                            <td className="px-4 py-2.5 text-slate-500">
                                {row.top}
                            </td>
                        </tr>
                    ))}
                </tbody>
                <tfoot className="border-t border-slate-200 bg-slate-50 font-black text-slate-900">
                    <tr>
                        <td className="px-4 py-2.5">Total</td>
                        <td className="px-4 py-2.5 text-right whitespace-nowrap">
                            {formatUnits(data.pieces, 'Piece')}
                        </td>
                        <td className="px-4 py-2.5 text-right whitespace-nowrap">
                            {formatPeso(data.price_total_centavos)}
                        </td>
                        <td className="px-4 py-2.5 text-right">100%</td>
                        <td />
                    </tr>
                </tfoot>
            </table>
        </div>
    );
}

/** The filter on the left, Export to Excel on the right. */
function Toolbar({
    exportUrl,
    children,
}: {
    exportUrl: string;
    children: ReactNode;
}) {
    return (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            {children}
            <a
                href={exportUrl}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-black text-slate-700 shadow-sm transition hover:bg-slate-50"
            >
                <Download size={16} />
                Export to Excel
            </a>
        </div>
    );
}

/**
 * Sales Reports, Stock Trend (panel revision D1): two graphs per day or week
 * (the stock on the shelf at the end, and the pieces received against the
 * pieces sold), then the table with the exact numbers, for every product or
 * the one chosen. Export to Excel downloads the table.
 */
export function StockTrendTable({
    trend,
    products,
    product,
    onProduct,
    exportUrl,
}: {
    trend: StockTrend;
    products: { id: number; name: string }[];
    product: number | null;
    onProduct: (product: number | null) => void;
    exportUrl: string;
}) {
    const unit = trend.by === 'day' ? 'day' : 'week';

    return (
        <div className="space-y-5 p-6">
            <Toolbar exportUrl={exportUrl}>
                <label className="flex w-full max-w-md items-center gap-2 text-sm font-bold text-slate-700">
                    Product
                    <select
                        value={product ?? ''}
                        onChange={(event) =>
                            onProduct(
                                event.target.value === ''
                                    ? null
                                    : Number(event.target.value),
                            )
                        }
                        className="h-11 min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-slate-900 shadow-sm"
                    >
                        <option value="">All products</option>
                        {products.map((option) => (
                            <option key={option.id} value={option.id}>
                                {option.name}
                            </option>
                        ))}
                    </select>
                </label>
            </Toolbar>

            <div className="grid gap-5 xl:grid-cols-2">
                <ChartCard
                    title="Stock on the shelf"
                    note={`Pieces left at the end of each ${unit}.`}
                    legend={[['bg-slate-700', 'Stock at the end']]}
                >
                    <StockLine rows={trend.rows} />
                </ChartCard>
                <ChartCard
                    title="Received vs sold"
                    note={`Pieces received from Head Office and pieces released to buyers each ${unit}.`}
                    legend={[
                        ['bg-emerald-500', 'Received'],
                        ['bg-[#0D6EFD]', 'Sold'],
                    ]}
                >
                    <InOutBars rows={trend.rows} />
                </ChartCard>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-slate-200">
                <table className="w-full min-w-160 text-sm">
                    <thead className="bg-slate-50 text-xs font-black tracking-wide text-slate-500 uppercase">
                        <tr>
                            <th className="px-4 py-2.5 text-left">
                                {trend.by === 'day' ? 'Day' : 'Week'}
                            </th>
                            <th className="px-4 py-2.5 text-right">Received</th>
                            <th className="px-4 py-2.5 text-right">Sold</th>
                            <th className="px-4 py-2.5 text-right">
                                Given free
                            </th>
                            <th className="px-4 py-2.5 text-right">
                                Corrections
                            </th>
                            <th className="px-4 py-2.5 text-right">
                                Stock at the end
                            </th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                        {trend.rows.map((row) => (
                            <tr key={row.from}>
                                <td className="px-4 py-2 font-bold whitespace-nowrap text-slate-900">
                                    {row.label}
                                </td>
                                <Count
                                    value={row.received}
                                    tone="text-emerald-700"
                                />
                                <Count value={row.sold} tone="text-blue-700" />
                                <Count value={row.free} />
                                <Count value={row.corrections} signed />
                                <td className="px-4 py-2 text-right font-black text-slate-900">
                                    {formatUnits(row.stock_at_end, 'Piece')}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
}

function ChartCard({
    title,
    note,
    legend,
    children,
}: {
    title: string;
    note: string;
    legend: [string, string][];
    children: ReactNode;
}) {
    return (
        <section className="rounded-2xl border border-slate-200 p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                    <h3 className="font-black text-slate-900">{title}</h3>
                    <p className="text-xs text-slate-500">{note}</p>
                </div>
                <div className="flex gap-3 text-xs font-bold text-slate-600">
                    {legend.map(([color, label]) => (
                        <span key={label} className="flex items-center gap-1.5">
                            <span className={`size-2.5 rounded-sm ${color}`} />
                            {label}
                        </span>
                    ))}
                </div>
            </div>
            <div className="mt-3">{children}</div>
        </section>
    );
}

const chart = {
    width: 640,
    height: 240,
    left: 48,
    right: 12,
    top: 12,
    bottom: 30,
};
const plotWidth = chart.width - chart.left - chart.right;
const plotHeight = chart.height - chart.top - chart.bottom;

/** Round numbers for the left side: 0 and 3 steps up to the highest value. */
function scale(highest: number): number[] {
    const raw = Math.max(1, highest) / 3;
    const magnitude = 10 ** Math.floor(Math.log10(raw));
    const step =
        [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => s >= raw) ??
        raw;

    return [0, step, step * 2, step * 3];
}

/** The grid lines, the numbers on the left and some days or weeks below. */
function Axes({
    ticks,
    rows,
    xOf,
}: {
    ticks: number[];
    rows: TrendRow[];
    xOf: (index: number) => number;
}) {
    const top = ticks[ticks.length - 1];
    const every = Math.max(1, Math.ceil(rows.length / 7));

    return (
        <>
            {ticks.map((tick) => {
                const y = chart.top + plotHeight - (tick / top) * plotHeight;

                return (
                    <g key={tick}>
                        <line
                            x1={chart.left}
                            x2={chart.width - chart.right}
                            y1={y}
                            y2={y}
                            className="stroke-slate-200"
                            strokeDasharray={tick === 0 ? undefined : '3 3'}
                        />
                        <text
                            x={chart.left - 8}
                            y={y + 4}
                            textAnchor="end"
                            className="fill-slate-500 text-[12px]"
                        >
                            {tick.toLocaleString('en-PH')}
                        </text>
                    </g>
                );
            })}
            {rows.map((row, index) =>
                index % every === 0 || index === rows.length - 1 ? (
                    <text
                        key={row.from}
                        x={xOf(index)}
                        y={chart.height - 8}
                        textAnchor={
                            xOf(index) > chart.width - chart.right - 24
                                ? 'end'
                                : 'middle'
                        }
                        className="fill-slate-500 text-[12px]"
                    >
                        {row.label.replace('Week of ', '')}
                    </text>
                ) : null,
            )}
        </>
    );
}

function StockLine({ rows }: { rows: TrendRow[] }) {
    const ticks = scale(Math.max(...rows.map((row) => row.stock_at_end)));
    const top = ticks[ticks.length - 1];
    const xOf = (index: number) =>
        chart.left +
        (rows.length === 1
            ? plotWidth / 2
            : (index / (rows.length - 1)) * plotWidth);
    const yOf = (value: number) =>
        chart.top + plotHeight - (Math.max(0, value) / top) * plotHeight;
    const points = rows.map(
        (row, index) => `${xOf(index)},${yOf(row.stock_at_end)}`,
    );
    const bottom = chart.top + plotHeight;

    return (
        <svg
            viewBox={`0 0 ${chart.width} ${chart.height}`}
            className="h-auto w-full"
            role="img"
            aria-label="Stock on the shelf at the end of each day or week"
        >
            <Axes ticks={ticks} rows={rows} xOf={xOf} />
            <polygon
                points={`${xOf(0)},${bottom} ${points.join(' ')} ${xOf(rows.length - 1)},${bottom}`}
                className="fill-slate-200/60"
            />
            <polyline
                points={points.join(' ')}
                fill="none"
                className="stroke-slate-700"
                strokeWidth={2.5}
                strokeLinejoin="round"
            />
            {rows.map((row, index) => (
                <circle
                    key={row.from}
                    cx={xOf(index)}
                    cy={yOf(row.stock_at_end)}
                    r={rows.length > 40 ? 0 : 3}
                    className="fill-white stroke-slate-700"
                    strokeWidth={2}
                >
                    <title>{`${row.label}: ${row.stock_at_end.toLocaleString('en-PH')} pcs`}</title>
                </circle>
            ))}
        </svg>
    );
}

function InOutBars({ rows }: { rows: TrendRow[] }) {
    const ticks = scale(
        Math.max(...rows.flatMap((row) => [row.received, row.sold])),
    );
    const top = ticks[ticks.length - 1];
    const slot = plotWidth / rows.length;
    const bar = Math.max(1, Math.min(14, slot / 2 - 1));
    const xOf = (index: number) => chart.left + slot * index + slot / 2;
    const heightOf = (value: number) => (value / top) * plotHeight;
    const bottom = chart.top + plotHeight;

    return (
        <svg
            viewBox={`0 0 ${chart.width} ${chart.height}`}
            className="h-auto w-full"
            role="img"
            aria-label="Pieces received and sold each day or week"
        >
            <Axes ticks={ticks} rows={rows} xOf={xOf} />
            {rows.map((row, index) => (
                <g key={row.from}>
                    <title>{`${row.label}: received ${row.received.toLocaleString('en-PH')}, sold ${row.sold.toLocaleString('en-PH')}`}</title>
                    <rect
                        x={xOf(index) - bar}
                        y={bottom - heightOf(row.received)}
                        width={bar}
                        height={heightOf(row.received)}
                        rx={1.5}
                        className="fill-emerald-500"
                    />
                    <rect
                        x={xOf(index)}
                        y={bottom - heightOf(row.sold)}
                        width={bar}
                        height={heightOf(row.sold)}
                        rx={1.5}
                        className="fill-[#0D6EFD]"
                    />
                </g>
            ))}
        </svg>
    );
}

function Count({
    value,
    tone = 'text-slate-700',
    signed = false,
}: {
    value: number;
    tone?: string;
    signed?: boolean;
}) {
    return (
        <td
            className={`px-4 py-2 text-right ${value === 0 ? 'text-slate-300' : tone}`}
        >
            {value === 0
                ? '—'
                : `${signed && value > 0 ? '+' : ''}${value.toLocaleString('en-PH')}`}
        </td>
    );
}
