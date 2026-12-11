import { Head, Link, router, usePage } from '@inertiajs/react';
import { Banknote, Eye, Printer, ReceiptText, Smartphone } from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';
import CashierRecordsController from '@/actions/App/Http/Controllers/CashierRecordsController';
import ChooseDates, { periods } from '@/components/choose-dates';
import CollectedBars from '@/components/collected-bars';
import InputError from '@/components/input-error';
import {
    BOX,
    ExportButton,
    LINE_BUTTON,
    NothingHere,
    PageTop,
    SOLID_BUTTON,
    Tabs,
} from '@/components/new-look';
import { TableScroll } from '@/components/panel';
import PaymentCards, {
    chosenPaymentCard,
    paymentCards,
} from '@/components/payment-cards';
import type { PaymentCard } from '@/components/payment-cards';
import { paymentQuery } from '@/components/payment-period-filter';
import { formatPeso, receiptCount } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { PaymentFilters, PaymentTotals } from '@/types';

type CollectionRow = {
    /** "2026-11-25", or "2026-11" by month. */
    period: string;
    label: string;
    count: number;
    total_centavos: number;
    cash_centavos: number;
    gcash_centavos: number;
    void_count: number;
    void_centavos: number;
};

/** One column of the table: its heading, a row's value, the Total row's value. */
type Column = {
    heading: string;
    cell: (row: CollectionRow) => ReactNode;
    total: (totals: PaymentTotals) => ReactNode;
};

/** The words of the graph and of an empty table, for each card. */
const words: Record<
    PaymentCard,
    {
        /** The graph's name, before "each day" or "each month". */
        graph: string;
        /** The payments the graph's days have. */
        kept: string;
        empty: string;
    }
> = {
    total: {
        graph: 'Collected',
        kept: 'payments',
        empty: 'No payments were recorded in this period.',
    },
    cash: {
        graph: 'Cash collected',
        kept: 'cash payments',
        empty: 'No cash payments were recorded in this period.',
    },
    gcash: {
        graph: 'GCash collected',
        kept: 'GCash payments',
        empty: 'No GCash payments were recorded in this period.',
    },
    void: {
        graph: 'Voided',
        kept: 'voided payments',
        empty: 'No payments were voided in this period.',
    },
};

const none = <span className="text-slate-400">–</span>;
const amount = (centavos: number) => (
    <span className="font-medium">
        {centavos > 0 ? formatPeso(centavos) : none}
    </span>
);

const paymentsColumn: Column = {
    heading: 'Payments',
    cell: (row) => row.count,
    total: (totals) => totals.count,
};

/** The table's columns after the day, for each of the four totals. */
const columns: Record<PaymentCard, Column[]> = {
    total: [
        paymentsColumn,
        {
            heading: 'Cash',
            cell: (row) => amount(row.cash_centavos),
            total: (totals) => formatPeso(totals.cash_centavos),
        },
        {
            heading: 'GCash',
            cell: (row) => amount(row.gcash_centavos),
            total: (totals) => formatPeso(totals.gcash_centavos),
        },
        {
            heading: 'Total collected',
            cell: (row) => (
                <span className="font-semibold">
                    {formatPeso(row.total_centavos)}
                </span>
            ),
            total: (totals) => formatPeso(totals.total_centavos),
        },
        {
            heading: 'Voided',
            cell: (row) =>
                row.void_count > 0 ? (
                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2 py-0.5 text-xs font-medium">
                        <span className="size-1.5 rounded-full bg-red-500" />
                        {row.void_count} voided
                    </span>
                ) : (
                    none
                ),
            total: (totals) =>
                totals.void_count > 0 ? totals.void_count : none,
        },
    ],
    cash: [
        paymentsColumn,
        {
            heading: 'Cash collected',
            cell: (row) => amount(row.cash_centavos),
            total: (totals) => formatPeso(totals.cash_centavos),
        },
    ],
    gcash: [
        paymentsColumn,
        {
            heading: 'GCash collected',
            cell: (row) => amount(row.gcash_centavos),
            total: (totals) => formatPeso(totals.gcash_centavos),
        },
    ],
    void: [
        {
            heading: 'Voided payments',
            cell: (row) => row.void_count,
            total: (totals) => totals.void_count,
        },
        {
            heading: 'Amount voided',
            cell: (row) => amount(row.void_centavos),
            total: (totals) => formatPeso(totals.void_centavos),
        },
    ],
};

/**
 * Collection Report (the new look, 11 Dec 2026, from the approved pictures):
 * the money collected for PROWARE, All Time by default. Four cards
 * (Total collected, Cash, GCash, Voided) shows the whole period and
 * chooses the table and the graph on this page. Under it the periods, By Day
 * or By Month and the table, the latest first, with a Total row; then the
 * graph and how much was cash and GCash. View opens that day's or month's
 * payments in Payment History; Print opens that day's collection report for
 * paper. The School Admin views it read-only (no Export, no Print).
 */
export default function CollectionReport({
    cards: cardTotals,
    totals,
    rows,
    filters,
    readOnly,
}: {
    cards: PaymentTotals;
    totals: PaymentTotals;
    rows: CollectionRow[];
    filters: PaymentFilters;
    readOnly: boolean;
}) {
    const { errors } = usePage<{ errors: Record<string, string> }>().props;
    const [loading, setLoading] = useState(false);
    const byMonth = filters.group === 'month';
    const chosenCard = chosenPaymentCard(filters) ?? 'total';

    const show = (next: Partial<PaymentFilters>) => {
        router.get(
            CashierRecordsController.collections().url,
            paymentQuery({ ...filters, ...next }, 'all'),
            {
                preserveState: true,
                preserveScroll: true,
                replace: true,
                onStart: () => setLoading(true),
                onFinish: () => setLoading(false),
            },
        );
    };

    /** Payment History for a row's days, with the chosen total. */
    const historyUrl = (row: CollectionRow) =>
        CashierRecordsController.history({
            query: paymentQuery(
                {
                    ...filters,
                    ...rowDays(row),
                    type: '',
                    search: '',
                    group: 'day',
                },
                'all',
            ),
        }).url;

    /** A row's days, kept inside the report's period (a month may be cut). */
    const rowDays = (row: CollectionRow): Partial<PaymentFilters> => {
        if (!byMonth) {
            return {
                period: 'custom',
                date_from: row.period,
                date_to: row.period,
            };
        }

        const [year, month] = row.period.split('-').map(Number);
        const lastDay = new Date(year, month, 0).getDate();
        const first = `${row.period}-01`;
        const last = `${row.period}-${String(lastDay).padStart(2, '0')}`;

        return {
            period: 'custom',
            date_from: first > filters.date_from ? first : filters.date_from,
            date_to: last < filters.date_to ? last : filters.date_to,
        };
    };

    return (
        <>
            <Head title="Collection Report" />

            <div className="space-y-3.5">
                <PageTop title="Collection Report" viewOnly={readOnly}>
                    {!readOnly && (
                        <ExportButton
                            href={
                                CashierRecordsController.collectionsCsv({
                                    query: paymentQuery(filters, 'all'),
                                }).url
                            }
                            nothing={
                                rows.length === 0
                                    ? 'Nothing to export in this period.'
                                    : null
                            }
                            testId="download-collections"
                        />
                    )}
                </PageTop>

                <PaymentCards
                    totals={cardTotals}
                    chosen={chosenCard}
                    onChoose={show}
                />

                <section className={BOX}>
                    <div className="flex flex-wrap items-center justify-between gap-2 px-4.5 py-3">
                        <div className="relative flex max-w-full flex-wrap items-center gap-2">
                            <Tabs
                                label="Period"
                                options={periods}
                                value={
                                    filters.period === 'custom'
                                        ? null
                                        : filters.period
                                }
                                testId="period"
                                onChange={(period) => show({ period })}
                            />
                            <ChooseDates filters={filters} onChange={show} />
                        </div>
                        <Tabs
                            label="Rows"
                            options={[
                                { value: 'day', label: 'By Day' },
                                { value: 'month', label: 'By Month' },
                            ]}
                            value={filters.group}
                            testId="group"
                            onChange={(group) => show({ group })}
                        />
                        <InputError
                            className="w-full"
                            message={errors.date_from ?? errors.date_to}
                        />
                    </div>

                    <div
                        aria-busy={loading}
                        className={cn(
                            'overflow-hidden rounded-b-[21px] border-t border-slate-200 transition-opacity',
                            loading && 'pointer-events-none opacity-50',
                        )}
                    >
                        {rows.length === 0 ? (
                            <NothingHere
                                icon={ReceiptText}
                                title="Nothing to show"
                                detail={words[chosenCard].empty}
                            />
                        ) : (
                            <TableScroll
                                stickyActions
                                className="[&_tbody_td:last-child]:shadow-none [&_tbody_tr:hover_td:last-child]:bg-slate-50 [&_thead_th]:shadow-none"
                            >
                                <table className="w-full text-sm tabular-nums">
                                    <thead>
                                        <tr className="text-[13px] text-slate-500 [&>th]:px-4.5 [&>th]:py-2.25 [&>th]:font-medium [&>th]:whitespace-nowrap">
                                            <th className="text-left">
                                                {byMonth ? 'Month' : 'Day'}
                                            </th>
                                            {columns[chosenCard].map(
                                                (column) => (
                                                    <th
                                                        key={column.heading}
                                                        className="text-right"
                                                    >
                                                        {column.heading}
                                                    </th>
                                                ),
                                            )}
                                            <th>
                                                <span className="sr-only">
                                                    View
                                                </span>
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {rows.map((row) => (
                                            <tr
                                                key={row.period}
                                                data-test="collection-row"
                                                className="border-t border-slate-200 transition hover:bg-slate-50 [&>td]:px-4.5 [&>td]:py-2.5 [&>td]:whitespace-nowrap"
                                            >
                                                <td>
                                                    <RowName
                                                        period={row.period}
                                                    />
                                                </td>
                                                {columns[chosenCard].map(
                                                    (column) => (
                                                        <td
                                                            key={column.heading}
                                                            className="text-right"
                                                        >
                                                            {column.cell(row)}
                                                        </td>
                                                    ),
                                                )}
                                                <td className="text-right">
                                                    <span className="inline-flex gap-2">
                                                        <Link
                                                            href={historyUrl(
                                                                row,
                                                            )}
                                                            data-test="view-row"
                                                            className={cn(
                                                                SOLID_BUTTON,
                                                                'h-8 px-3 text-[13px]',
                                                            )}
                                                        >
                                                            <Eye size={14} />
                                                            View
                                                        </Link>
                                                        {!byMonth &&
                                                            !readOnly && (
                                                                <a
                                                                    href={
                                                                        CashierRecordsController.daily(
                                                                            {
                                                                                query: {
                                                                                    date: row.period,
                                                                                },
                                                                            },
                                                                        ).url
                                                                    }
                                                                    target="_blank"
                                                                    rel="noopener"
                                                                    data-test="print-row"
                                                                    className={cn(
                                                                        LINE_BUTTON,
                                                                        'h-8 px-3 text-[13px]',
                                                                    )}
                                                                >
                                                                    <Printer
                                                                        size={
                                                                            14
                                                                        }
                                                                    />
                                                                    Print
                                                                </a>
                                                            )}
                                                    </span>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                    <tfoot>
                                        <tr className="border-t border-slate-200 bg-slate-50 font-bold [&>td]:bg-slate-50 [&>td]:px-4.5 [&>td]:py-3.5 [&>td]:whitespace-nowrap">
                                            <td>Total</td>
                                            {columns[chosenCard].map(
                                                (column) => (
                                                    <td
                                                        key={column.heading}
                                                        className="text-right"
                                                    >
                                                        {column.total(totals)}
                                                    </td>
                                                ),
                                            )}
                                            <td />
                                        </tr>
                                    </tfoot>
                                </table>
                            </TableScroll>
                        )}
                    </div>
                </section>

                {rows.length > 0 && (
                    <div
                        className={cn(
                            'grid gap-3.5 transition-opacity xl:grid-cols-[minmax(0,1fr)_26.25rem]',
                            loading && 'pointer-events-none opacity-50',
                        )}
                    >
                        <CollectedBars
                            title={`${words[chosenCard].graph} each ${byMonth ? 'month' : 'day'}`}
                            unit={byMonth ? 'months' : 'days'}
                            kept={words[chosenCard].kept}
                            bars={rows.toReversed().map((row) => ({
                                key: row.period,
                                label: formatDay(
                                    row.period,
                                    byMonth
                                        ? { month: 'short', year: 'numeric' }
                                        : { month: 'short', day: 'numeric' },
                                ),
                                title: rowTitle(row.period),
                                detail: receiptCount(
                                    chosenCard === 'void'
                                        ? row.void_count
                                        : row.count,
                                ),
                                centavos: paymentCards[chosenCard].amount(row),
                            }))}
                        />
                        <CashAndGcash totals={cardTotals} />
                    </div>
                )}
            </div>
        </>
    );
}

/** How much of the period's money was cash and how much was GCash. */
function CashAndGcash({ totals }: { totals: PaymentTotals }) {
    const shares = [
        {
            label: 'Cash',
            icon: Banknote,
            count: totals.cash_count,
            centavos: totals.cash_centavos,
        },
        {
            label: 'GCash',
            icon: Smartphone,
            count: totals.gcash_count,
            centavos: totals.gcash_centavos,
        },
    ];

    return (
        <section className={cn(BOX, 'px-5.5 py-5')} data-test="cash-and-gcash">
            <h2 className="text-base font-semibold">Cash and GCash</h2>
            <p className="text-sm text-slate-500">
                {receiptCount(totals.count)} collected
            </p>

            <div className="mt-5 space-y-5">
                {shares.map(({ label, icon: Icon, count, centavos }) => (
                    <div key={label} className="flex gap-3.5">
                        <span className="flex size-9.5 shrink-0 items-center justify-center rounded-full bg-slate-100">
                            <Icon size={17} />
                        </span>
                        <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-3">
                                <div className="text-sm leading-snug">
                                    <p className="font-medium">{label}</p>
                                    <p className="text-slate-500">
                                        {receiptCount(count)}
                                    </p>
                                </div>
                                <p className="text-base font-semibold tabular-nums">
                                    {formatPeso(centavos)}
                                </p>
                            </div>
                            <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
                                <div
                                    className="h-full rounded-full bg-[#16397f] transition-[width] duration-300"
                                    style={{
                                        width: `${totals.total_centavos > 0 ? (centavos / totals.total_centavos) * 100 : 0}%`,
                                    }}
                                />
                            </div>
                        </div>
                    </div>
                ))}
            </div>

            <div className="mt-5 flex items-center justify-between gap-3 border-t border-slate-200 pt-4">
                <p className="text-sm font-semibold">Total collected</p>
                <p className="text-xl font-bold tabular-nums">
                    {formatPeso(totals.total_centavos)}
                </p>
            </div>
        </section>
    );
}

/** "Nov 25, 2026" with its weekday in grey, or "November 2026". */
function RowName({ period }: { period: string }) {
    return (
        <>
            <span className="font-medium">{rowTitle(period)}</span>
            {period.length > 7 && (
                <span className="ml-2 hidden text-slate-500 sm:inline">
                    {formatDay(period, { weekday: 'long' })}
                </span>
            )}
        </>
    );
}

function rowTitle(period: string): string {
    return formatDay(
        period,
        period.length > 7
            ? { month: 'short', day: 'numeric', year: 'numeric' }
            : { month: 'long', year: 'numeric' },
    );
}

/** A day ("2026-11-25") or month ("2026-11") of the report, in words. */
function formatDay(period: string, parts: Intl.DateTimeFormatOptions): string {
    const [year, month, day = 1] = period.split('-').map(Number);

    return new Intl.DateTimeFormat('en-PH', parts).format(
        new Date(year, month - 1, day),
    );
}

CollectionReport.layout = { newLook: true };
