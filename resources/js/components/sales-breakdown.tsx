import { router } from '@inertiajs/react';
import { Download, Eye, LoaderCircle } from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { TableHeading, TableScroll } from '@/components/panel';
import {
    Dialog,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { formatDateTime, formatPeso } from '@/lib/format';
import { formatUnits } from '@/lib/units';
import { cn } from '@/lib/utils';
import type {
    SalesTrend,
    SalesTrendBy,
    SalesTrendRow,
    OptionGroup,
    OptionSales,
    SalesByOption,
    StockTrend,
    TrendRow,
} from '@/types';

const groupTitle: Record<OptionGroup, string> = {
    size: 'Size',
    color: 'Color',
    grade: 'Grade Level',
};

/**
 * Sales Reports, By Size / By Color / By Grade (panel revision D1): one row
 * per size, color or grade level, like the Sales table: the products sold in
 * it, pieces, sales, cost and gross profit, and its share of the pieces.
 * View Details lists every sale in it. Export to Excel downloads the table.
 */
export function OptionTable({
    data,
    details,
    exportUrl,
}: {
    data: SalesByOption;
    /** The row opened with View Details; undefined while it loads. */
    details: OptionSales | null | undefined;
    exportUrl: string;
}) {
    const [viewing, setViewing] = useState<string | null>(null);
    const title = groupTitle[data.group];

    const view = (label: string) => {
        setViewing(label);
        router.reload({ data: { option: label }, only: ['option_details'] });
    };

    return (
        <>
            <OptionSalesDialog
                title={title}
                label={viewing}
                details={
                    details && details.label === viewing ? details : undefined
                }
                onClose={() => setViewing(null)}
            />
            <div className="border-b border-slate-100 px-6 py-4">
                <Toolbar exportUrl={exportUrl}>
                    <p className="text-xs text-slate-500">
                        {data.group === 'grade'
                            ? "Grade 11 and 12 come from a product's Program option; College and Senior High from its category. "
                            : ''}
                        Adds up to the Sales tab&apos;s total.
                    </p>
                </Toolbar>
            </div>
            {data.pieces === 0 ? (
                <p className="px-6 py-14 text-center text-sm text-slate-500">
                    Nothing was released to buyers in this period.
                </p>
            ) : (
                <TableScroll stickyActions className="[&_th]:px-3">
                    <table className="w-full min-w-180">
                        <thead className="bg-slate-50">
                            <tr>
                                <TableHeading>{title}</TableHeading>
                                <TableHeading>Products</TableHeading>
                                <TableHeading align="right">
                                    Qty Sold
                                </TableHeading>
                                <TableHeading align="right">
                                    Total Sales
                                </TableHeading>
                                <TableHeading align="right">
                                    Total Cost
                                </TableHeading>
                                <TableHeading align="right">
                                    Gross Profit
                                </TableHeading>
                                <TableHeading align="right">Share</TableHeading>
                                <TableHeading align="right">
                                    Actions
                                </TableHeading>
                            </tr>
                        </thead>
                        <tbody>
                            {data.rows.map((row) => (
                                <tr
                                    key={row.label}
                                    onClick={() => view(row.label)}
                                    className="cursor-pointer border-t border-slate-100 text-sm transition hover:bg-slate-50"
                                >
                                    <td className="px-3 py-4 font-black whitespace-nowrap text-slate-900">
                                        {row.label}
                                    </td>
                                    <td className="max-w-80 px-5 py-4">
                                        <p className="font-bold text-slate-900">
                                            {row.products}{' '}
                                            {row.products === 1
                                                ? 'product'
                                                : 'products'}
                                        </p>
                                        <p className="mt-0.5 text-xs text-slate-500">
                                            {row.top}
                                        </p>
                                    </td>
                                    <td className="px-3 py-4 text-right text-base font-black whitespace-nowrap text-slate-900">
                                        {formatUnits(row.pieces, 'Piece')}
                                    </td>
                                    <td className="px-3 py-4 text-right font-black whitespace-nowrap text-slate-900">
                                        {formatPeso(row.price_total_centavos)}
                                    </td>
                                    <td className="px-3 py-4 text-right whitespace-nowrap text-slate-700">
                                        {money(row.cost_total_centavos)}
                                    </td>
                                    <Profit value={row.profit_centavos} />
                                    <td className="px-3 py-4 text-right whitespace-nowrap text-slate-700">
                                        {row.share}%
                                    </td>
                                    <td className="px-3 py-4 text-right">
                                        <button
                                            type="button"
                                            onClick={(event) => {
                                                event.stopPropagation();
                                                view(row.label);
                                            }}
                                            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 text-sm font-black whitespace-nowrap text-blue-700 transition hover:bg-blue-100"
                                        >
                                            <Eye size={15} />
                                            View Details
                                        </button>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                        <tfoot className="border-t-2 border-slate-200 bg-slate-50 text-sm font-black text-slate-900">
                            <tr>
                                <td className="px-3 py-4">Total</td>
                                <td />
                                <td className="px-3 py-4 text-right whitespace-nowrap">
                                    {formatUnits(data.pieces, 'Piece')}
                                </td>
                                <td className="px-3 py-4 text-right whitespace-nowrap">
                                    {formatPeso(data.price_total_centavos)}
                                </td>
                                <td className="px-3 py-4 text-right whitespace-nowrap">
                                    {money(data.cost_total_centavos)}
                                </td>
                                <Profit value={data.profit_centavos} />
                                <td className="px-3 py-4 text-right">100%</td>
                                <td />
                            </tr>
                        </tfoot>
                    </table>
                </TableScroll>
            )}
        </>
    );
}

/** Every sale in one size, color or grade level, the oldest first. */
function OptionSalesDialog({
    title,
    label,
    details,
    onClose,
}: {
    title: string;
    label: string | null;
    details: OptionSales | undefined;
    onClose: () => void;
}) {
    const pieces = details?.sales.reduce((sum, sale) => sum + sale.pieces, 0);
    const total = details?.sales.reduce(
        (sum, sale) => sum + sale.price_total_centavos,
        0,
    );

    return (
        <Dialog
            open={label !== null}
            onOpenChange={(isOpen) => !isOpen && onClose()}
        >
            <DialogContent className="flex max-h-[92vh] flex-col gap-0 overflow-hidden rounded-3xl border-slate-200 p-0 sm:max-w-6xl">
                <div className="border-b border-slate-100 px-6 py-5">
                    <DialogTitle className="text-lg font-black text-slate-900">
                        {title}: {label}
                    </DialogTitle>
                    <DialogDescription className="text-sm text-slate-500">
                        {details
                            ? `${details.sales.length} ${details.sales.length === 1 ? 'sale' : 'sales'} · ${formatUnits(pieces ?? 0, 'Piece')} sold · ${formatPeso(total ?? 0)}`
                            : 'Loading'}
                    </DialogDescription>
                </div>
                <div className="overflow-y-auto px-6 py-5">
                    {!details ? (
                        <div className="flex flex-col items-center gap-3 py-12 text-sm font-bold text-slate-500">
                            <LoaderCircle
                                size={28}
                                className="animate-spin text-blue-600"
                            />
                            Loading…
                        </div>
                    ) : details.sales.length === 0 ? (
                        <p className="py-12 text-center text-sm text-slate-500">
                            Nothing was sold in this {title.toLowerCase()} in
                            this period.
                        </p>
                    ) : (
                        <TableScroll>
                            <table className="w-full min-w-220">
                                <thead className="bg-slate-50">
                                    <tr>
                                        <TableHeading>Date Sold</TableHeading>
                                        <TableHeading>Order #</TableHeading>
                                        <TableHeading>Buyer</TableHeading>
                                        <TableHeading>Item</TableHeading>
                                        <TableHeading align="right">
                                            Qty
                                        </TableHeading>
                                        <TableHeading align="right">
                                            Price Each
                                        </TableHeading>
                                        <TableHeading align="right">
                                            Total
                                        </TableHeading>
                                        <TableHeading align="right">
                                            Cost
                                        </TableHeading>
                                        <TableHeading align="right">
                                            Profit
                                        </TableHeading>
                                    </tr>
                                </thead>
                                <tbody>
                                    {details.sales.map((sale, index) => (
                                        <tr
                                            key={`${sale.order_number}-${index}`}
                                            className="border-t border-slate-100 text-sm"
                                        >
                                            <td className="px-5 py-3 whitespace-nowrap text-slate-700">
                                                {formatDateTime(sale.sold_at)}
                                            </td>
                                            <td className="px-5 py-3 font-bold whitespace-nowrap text-slate-900">
                                                {sale.order_number ?? '—'}
                                            </td>
                                            <td className="px-5 py-3 text-slate-700">
                                                {sale.buyer}
                                            </td>
                                            <td className="px-5 py-3">
                                                <p className="font-bold text-slate-900">
                                                    {sale.product_name}
                                                </p>
                                                {sale.variant_label && (
                                                    <p className="text-xs text-slate-500">
                                                        {sale.variant_label}
                                                    </p>
                                                )}
                                            </td>
                                            <td className="px-5 py-3 text-right font-bold whitespace-nowrap text-slate-900">
                                                {formatUnits(
                                                    sale.quantity,
                                                    sale.unit_name,
                                                )}
                                            </td>
                                            <td className="px-5 py-3 text-right whitespace-nowrap text-slate-700">
                                                {formatPeso(
                                                    sale.price_each_centavos,
                                                )}
                                            </td>
                                            <td className="px-5 py-3 text-right font-bold whitespace-nowrap text-slate-900">
                                                {formatPeso(
                                                    sale.price_total_centavos,
                                                )}
                                            </td>
                                            <td className="px-5 py-3 text-right whitespace-nowrap text-slate-700">
                                                {money(
                                                    sale.cost_total_centavos,
                                                )}
                                            </td>
                                            <Profit
                                                value={sale.profit_centavos}
                                                compact
                                            />
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </TableScroll>
                    )}
                </div>
                <footer className="flex justify-end border-t border-slate-200 bg-slate-50/60 px-6 py-3">
                    <DialogClose className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-black text-slate-700 shadow-sm transition hover:bg-slate-50">
                        Close
                    </DialogClose>
                </footer>
            </DialogContent>
        </Dialog>
    );
}

/** "₱1,200.00", or a dash while none of its sales has a Cost. */
function money(centavos: number | null): string {
    return centavos === null ? '—' : formatPeso(centavos);
}

function Profit({
    value,
    compact = false,
}: {
    value: number | null;
    compact?: boolean;
}) {
    return (
        <td
            className={cn(
                'px-3 text-right font-black whitespace-nowrap',
                compact ? 'py-3' : 'py-4',
                value === null
                    ? 'text-slate-400'
                    : value < 0
                      ? 'text-red-600'
                      : 'text-emerald-700',
            )}
        >
            {money(value)}
        </td>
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
    rows: { label: string; from: string }[];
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
                index === rows.length - 1 ||
                (index % every === 0 &&
                    // Not so close to the last date that the two overlap.
                    rows.length - 1 - index > every / 2) ? (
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

const trendBy: { value: SalesTrendBy; label: string }[] = [
    { value: 'day', label: 'Day' },
    { value: 'week', label: 'Week' },
    { value: 'month', label: 'Month' },
];

/**
 * Sales Report, Sales Trend (27 Nov 2026): per day, week or month of the
 * period, a graph of the sales (bars) and the gross profit (line), then the
 * table with the orders, pieces, sales, cost and profit, and the TOTAL.
 * One product or all; Export to Excel downloads the table.
 */
export function SalesTrendView({
    trend,
    products,
    product,
    onProduct,
    onBy,
    exportUrl,
}: {
    trend: SalesTrend;
    products: { id: number; name: string }[];
    product: number | null;
    onProduct: (product: number | null) => void;
    onBy: (by: SalesTrendBy) => void;
    exportUrl: string;
}) {
    const unit = { day: 'Day', week: 'Week', month: 'Month' }[trend.by];
    // The table lists only the days (weeks, months) with sales; the graph shows them all.
    const soldRows = trend.rows.filter((row) => row.orders > 0);
    const unitWords = { day: 'days', week: 'weeks', month: 'months' }[trend.by];

    return (
        <div className="space-y-5 p-6">
            <Toolbar exportUrl={exportUrl}>
                <div className="flex flex-wrap items-center gap-3">
                    <label className="flex items-center gap-2 text-sm font-bold text-slate-700">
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
                            className="h-11 w-64 rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-slate-900 shadow-sm"
                        >
                            <option value="">All products</option>
                            {products.map((option) => (
                                <option key={option.id} value={option.id}>
                                    {option.name}
                                </option>
                            ))}
                        </select>
                    </label>
                    <div className="flex items-center gap-2 text-sm font-bold text-slate-700">
                        Show by
                        <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1">
                            {trendBy.map((option) => (
                                <button
                                    key={option.value}
                                    type="button"
                                    onClick={() => onBy(option.value)}
                                    aria-pressed={trend.by === option.value}
                                    className={cn(
                                        'rounded-lg px-3.5 py-1.5 text-sm font-black transition',
                                        trend.by === option.value
                                            ? 'bg-[#0D6EFD] text-white shadow-sm'
                                            : 'text-slate-600 hover:bg-white',
                                    )}
                                >
                                    {option.label}
                                </button>
                            ))}
                        </div>
                    </div>
                </div>
            </Toolbar>

            <ChartCard
                title={`Sales per ${unit.toLowerCase()}`}
                note="What buyers paid for the items released to them, and the gross profit."
                legend={[
                    ['bg-[#0D6EFD]', 'Total Sales'],
                    ['bg-emerald-500', 'Gross Profit'],
                ]}
            >
                <SalesBars rows={trend.rows} />
            </ChartCard>

            <TableScroll>
                <table className="w-full min-w-160 text-sm">
                    <thead className="bg-slate-50">
                        <tr>
                            <TableHeading>{unit}</TableHeading>
                            <TableHeading align="right">Orders</TableHeading>
                            <TableHeading align="right">
                                Pieces Sold
                            </TableHeading>
                            <TableHeading align="right">
                                Total Sales
                            </TableHeading>
                            <TableHeading align="right">
                                Total Cost
                            </TableHeading>
                            <TableHeading align="right">
                                Gross Profit
                            </TableHeading>
                        </tr>
                    </thead>
                    <tbody>
                        {soldRows.length === 0 && (
                            <tr>
                                <td
                                    colSpan={6}
                                    className="px-5 py-10 text-center text-sm text-slate-500"
                                >
                                    Nothing was released to buyers in this
                                    period.
                                </td>
                            </tr>
                        )}
                        {soldRows.map((row) => (
                            <tr
                                key={row.from}
                                className="border-t border-slate-100"
                            >
                                <td className="px-5 py-2.5 font-bold whitespace-nowrap text-slate-900">
                                    {row.label}
                                </td>
                                <Count value={row.orders} />
                                <Count value={row.pieces} />
                                <td
                                    className={cn(
                                        'px-5 py-2.5 text-right font-black whitespace-nowrap',
                                        row.price_total_centavos === 0
                                            ? 'text-slate-300'
                                            : 'text-slate-900',
                                    )}
                                >
                                    {row.price_total_centavos === 0
                                        ? '—'
                                        : formatPeso(row.price_total_centavos)}
                                </td>
                                <td className="px-5 py-2.5 text-right whitespace-nowrap text-slate-700">
                                    {row.price_total_centavos === 0
                                        ? ''
                                        : money(row.cost_total_centavos)}
                                </td>
                                {row.price_total_centavos === 0 ? (
                                    <td />
                                ) : (
                                    <Profit
                                        value={row.profit_centavos}
                                        compact
                                    />
                                )}
                            </tr>
                        ))}
                    </tbody>
                    <tfoot className="border-t-2 border-slate-200 bg-slate-50 text-sm font-black text-slate-900">
                        <tr>
                            <td className="px-5 py-3">Total</td>
                            <td className="px-5 py-3 text-right">
                                {trend.totals.orders.toLocaleString('en-PH')}
                            </td>
                            <td className="px-5 py-3 text-right whitespace-nowrap">
                                {formatUnits(trend.totals.pieces, 'Piece')}
                            </td>
                            <td className="px-5 py-3 text-right whitespace-nowrap">
                                {formatPeso(trend.totals.price_total_centavos)}
                            </td>
                            <td className="px-5 py-3 text-right whitespace-nowrap">
                                {money(trend.totals.cost_total_centavos)}
                            </td>
                            <Profit
                                value={trend.totals.profit_centavos}
                                compact
                            />
                        </tr>
                    </tfoot>
                </table>
            </TableScroll>
            {soldRows.length > 0 && soldRows.length < trend.rows.length && (
                <p className="text-xs text-slate-500">
                    {unit === 'Day'
                        ? 'Days'
                        : unit === 'Week'
                          ? 'Weeks'
                          : 'Months'}{' '}
                    with no sales are not listed; the graph shows all{' '}
                    {unitWords}.
                </p>
            )}
        </div>
    );
}

/** Sales as bars and the gross profit as a line, on one scale. */
function SalesBars({ rows }: { rows: SalesTrendRow[] }) {
    const ticks = scale(
        Math.max(...rows.map((row) => row.price_total_centavos / 100)),
    );
    const top = ticks[ticks.length - 1];
    const slot = plotWidth / rows.length;
    const bar = Math.max(2, Math.min(28, slot * 0.6));
    const xOf = (index: number) => chart.left + slot * index + slot / 2;
    const yOf = (pesos: number) =>
        chart.top + plotHeight - (Math.max(0, pesos) / top) * plotHeight;
    const bottom = chart.top + plotHeight;
    const profitPoints = rows
        .map((row, index) =>
            row.profit_centavos === null
                ? null
                : `${xOf(index)},${yOf(row.profit_centavos / 100)}`,
        )
        .filter((point): point is string => point !== null);

    return (
        <svg
            viewBox={`0 0 ${chart.width} ${chart.height}`}
            className="h-auto w-full"
            role="img"
            aria-label="Sales and gross profit per day, week or month"
        >
            <Axes ticks={ticks} rows={rows} xOf={xOf} />
            {rows.map((row, index) => (
                <rect
                    key={row.from}
                    x={xOf(index) - bar / 2}
                    y={yOf(row.price_total_centavos / 100)}
                    width={bar}
                    height={bottom - yOf(row.price_total_centavos / 100)}
                    rx={2}
                    className="fill-[#0D6EFD]"
                >
                    <title>{`${row.label}: sales ${formatPeso(row.price_total_centavos)}${row.profit_centavos === null ? '' : `, profit ${formatPeso(row.profit_centavos)}`}`}</title>
                </rect>
            ))}
            {profitPoints.length > 1 && (
                <polyline
                    points={profitPoints.join(' ')}
                    fill="none"
                    className="stroke-emerald-500"
                    strokeWidth={2.5}
                    strokeLinejoin="round"
                />
            )}
        </svg>
    );
}
