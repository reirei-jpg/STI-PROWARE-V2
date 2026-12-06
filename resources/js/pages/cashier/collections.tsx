import { Head, Link, router, usePage } from '@inertiajs/react';
import type { LucideIcon } from 'lucide-react';
import {
    Ban,
    Banknote,
    Download,
    Eye,
    Printer,
    ReceiptText,
    Smartphone,
} from 'lucide-react';
import type { ReactNode } from 'react';
import CashierRecordsController from '@/actions/App/Http/Controllers/CashierRecordsController';
import PageHeader from '@/components/page-header';
import Panel, { TableHeading, TableScroll } from '@/components/panel';
import PaymentPeriodFilter, {
    paymentQuery,
} from '@/components/payment-period-filter';
import { formatPeso, receiptCount } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { PaymentFilters, PaymentTotals } from '@/types';

type CollectionRow = {
    period: string;
    label: string;
    count: number;
    total_centavos: number;
    cash_centavos: number;
    gcash_centavos: number;
    void_count: number;
    void_centavos: number;
};

type Card = 'total' | 'cash' | 'gcash' | 'void';

/** One column of the table: its heading, a row's value, the Total row's value. */
type Column = {
    heading: string;
    cell: (row: CollectionRow) => ReactNode;
    total: (totals: PaymentTotals) => ReactNode;
};

/**
 * The four cards, in Payment History's colours, each with the payments it
 * keeps (a method, and Paid or Voided). Clicking one changes the table on
 * this page; clicking the chosen one again shows them all.
 */
const cards: Record<
    Card,
    {
        label: string;
        icon: LucideIcon;
        tone: string;
        iconBox: string;
        chosen: string;
        filter: Pick<PaymentFilters, 'method' | 'status'>;
        amount: (totals: PaymentTotals) => number;
        detail: (totals: PaymentTotals) => string;
        empty: string;
    }
> = {
    total: {
        label: 'Total Collected',
        icon: ReceiptText,
        tone: 'text-slate-700',
        iconBox: 'bg-slate-100',
        chosen: 'border-slate-400 bg-slate-50 ring-2 ring-slate-200 hover:bg-slate-50',
        filter: { method: '', status: '' },
        amount: (totals) => totals.total_centavos,
        detail: (totals) => receiptCount(totals.count),
        empty: 'No payments were recorded in this period.',
    },
    cash: {
        label: 'Cash',
        icon: Banknote,
        tone: 'text-emerald-700',
        iconBox: 'bg-emerald-100',
        chosen: 'border-emerald-500 bg-emerald-50 ring-2 ring-emerald-100 hover:bg-emerald-50',
        filter: { method: 'cash', status: 'paid' },
        amount: (totals) => totals.cash_centavos,
        detail: (totals) => receiptCount(totals.cash_count),
        empty: 'No cash payments were recorded in this period.',
    },
    gcash: {
        label: 'GCash',
        icon: Smartphone,
        tone: 'text-blue-700',
        iconBox: 'bg-blue-100',
        chosen: 'border-blue-500 bg-blue-50 ring-2 ring-blue-100 hover:bg-blue-50',
        filter: { method: 'gcash', status: 'paid' },
        amount: (totals) => totals.gcash_centavos,
        detail: (totals) => receiptCount(totals.gcash_count),
        empty: 'No GCash payments were recorded in this period.',
    },
    void: {
        label: 'Voided',
        icon: Ban,
        tone: 'text-red-700',
        iconBox: 'bg-red-100',
        chosen: 'border-red-500 bg-red-50 ring-2 ring-red-100 hover:bg-red-50',
        filter: { method: '', status: 'void' },
        amount: (totals) => totals.void_centavos,
        detail: (totals) => `${receiptCount(totals.void_count)}, not counted`,
        empty: 'No payments were voided in this period.',
    },
};

const cash = (centavos: number) => (
    <span className="font-bold text-emerald-700">{formatPeso(centavos)}</span>
);
const gcash = (centavos: number) => (
    <span className="font-bold text-blue-700">{formatPeso(centavos)}</span>
);
const total = (centavos: number) => (
    <span className="font-black text-slate-900">{formatPeso(centavos)}</span>
);
const voidCount = (count: number) =>
    count > 0 ? (
        <span className="font-black text-red-700">{count}</span>
    ) : (
        <span className="text-slate-300">—</span>
    );

/** The table's columns after the day, for each card. */
const columns: Record<Card, Column[]> = {
    total: [
        {
            heading: 'Payments',
            cell: (row) => row.count,
            total: (totals) => totals.count,
        },
        {
            heading: 'Cash',
            cell: (row) => cash(row.cash_centavos),
            total: (totals) => formatPeso(totals.cash_centavos),
        },
        {
            heading: 'GCash',
            cell: (row) => gcash(row.gcash_centavos),
            total: (totals) => formatPeso(totals.gcash_centavos),
        },
        {
            heading: 'Total Collected',
            cell: (row) => total(row.total_centavos),
            total: (totals) => formatPeso(totals.total_centavos),
        },
        {
            heading: 'Voided',
            cell: (row) => voidCount(row.void_count),
            total: (totals) => (
                <span className="text-red-700">
                    {totals.void_count > 0 ? totals.void_count : ''}
                </span>
            ),
        },
    ],
    cash: [
        {
            heading: 'Cash Payments',
            cell: (row) => row.count,
            total: (totals) => totals.cash_count,
        },
        {
            heading: 'Cash Collected',
            cell: (row) => cash(row.cash_centavos),
            total: (totals) => formatPeso(totals.cash_centavos),
        },
    ],
    gcash: [
        {
            heading: 'GCash Payments',
            cell: (row) => row.count,
            total: (totals) => totals.gcash_count,
        },
        {
            heading: 'GCash Collected',
            cell: (row) => gcash(row.gcash_centavos),
            total: (totals) => formatPeso(totals.gcash_centavos),
        },
    ],
    void: [
        {
            heading: 'Voided Payments',
            cell: (row) => voidCount(row.void_count),
            total: (totals) => (
                <span className="text-red-700">{totals.void_count}</span>
            ),
        },
        {
            heading: 'Amount Voided',
            cell: (row) => (
                <span className="font-bold text-red-700">
                    {formatPeso(row.void_centavos)}
                </span>
            ),
            total: (totals) => (
                <span className="text-red-700">
                    {formatPeso(totals.void_centavos)}
                </span>
            ),
        },
    ],
};

/**
 * Collection Report (renamed from Collections and new look 6 Dec 2026, from
 * the approved pictures): the money collected for PROWARE, All Time by
 * default. Four cards (Total Collected, Cash, GCash, Voided) show the whole
 * period's totals and choose the table on this page, as on Payment History
 * (the user: no going to another page). Below them the period bar with
 * Export to Excel; then the chosen card's totals By Day or By Month, the
 * latest first, with a Total row. View (solid blue) opens that day's or
 * month's payments in Payment History; Print (blue outline) opens that
 * day's collection report for paper. The School Admin views it read-only
 * (no Export, no Print).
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
    const byMonth = filters.group === 'month';
    const chosenCard =
        (Object.keys(cards) as Card[]).find(
            (card) =>
                cards[card].filter.method === filters.method &&
                cards[card].filter.status === filters.status,
        ) ?? 'total';

    const show = (next: Partial<PaymentFilters>) => {
        router.get(
            CashierRecordsController.collections().url,
            paymentQuery({ ...filters, ...next }, 'all'),
            { preserveState: true, preserveScroll: true, replace: true },
        );
    };

    /** Payment History for a row's days, with the chosen card. */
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

    const exportUrl = CashierRecordsController.collectionsCsv({
        query: paymentQuery(filters, 'all'),
    }).url;

    return (
        <>
            <Head title="Collection Report" />

            <div className="space-y-4">
                <PageHeader
                    title="Collection Report"
                    description={
                        readOnly
                            ? 'The money collected at the cashier for PROWARE, by day or by month. Voided payments are not counted. View only.'
                            : 'The money collected for PROWARE, by day or by month. Voided payments are not counted.'
                    }
                />

                <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                    {(Object.keys(cards) as Card[]).map((card) => {
                        const look = cards[card];
                        const Icon = look.icon;
                        const active = chosenCard === card;

                        return (
                            <button
                                key={card}
                                type="button"
                                data-test={`card-${card}`}
                                // The chosen card clicked again shows them all.
                                onClick={() =>
                                    show(
                                        cards[
                                            active && card !== 'total'
                                                ? 'total'
                                                : card
                                        ].filter,
                                    )
                                }
                                aria-pressed={active}
                                className={cn(
                                    'flex items-center justify-between gap-3 rounded-2xl border bg-white px-4 py-2.5 text-left shadow-sm transition hover:bg-slate-50',
                                    active ? look.chosen : 'border-slate-200',
                                )}
                            >
                                <span className="flex min-w-0 flex-col">
                                    <span
                                        className={cn(
                                            'text-xs font-black tracking-wide uppercase',
                                            look.tone,
                                        )}
                                    >
                                        {look.label}
                                    </span>
                                    <span className="mt-0.5 text-xl font-black tracking-tight whitespace-nowrap text-slate-900">
                                        {formatPeso(look.amount(cardTotals))}
                                    </span>
                                    <span className="text-xs font-bold text-slate-500">
                                        {look.detail(cardTotals)}
                                    </span>
                                </span>
                                <span
                                    className={cn(
                                        'flex size-10 shrink-0 items-center justify-center rounded-xl',
                                        look.iconBox,
                                        look.tone,
                                    )}
                                >
                                    <Icon size={19} />
                                </span>
                            </button>
                        );
                    })}
                </section>

                <PaymentPeriodFilter
                    filters={filters}
                    clearTo="all"
                    error={errors.date_from ?? errors.date_to}
                    onChange={show}
                    actions={
                        !readOnly && (
                            <a
                                href={exportUrl}
                                data-test="download-collections"
                                className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-black text-slate-700 shadow-sm transition hover:bg-slate-50"
                            >
                                <Download size={16} />
                                Export to Excel
                            </a>
                        )
                    }
                />

                <Panel>
                    <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-5 py-3">
                        <div className="flex flex-wrap gap-2">
                            {(
                                [
                                    ['day', 'By Day'],
                                    ['month', 'By Month'],
                                ] as const
                            ).map(([value, label]) => (
                                <button
                                    key={value}
                                    type="button"
                                    onClick={() => show({ group: value })}
                                    aria-pressed={filters.group === value}
                                    data-test={`group-${value}`}
                                    className={cn(
                                        'rounded-full px-4 py-1.5 text-sm font-black transition',
                                        filters.group === value
                                            ? 'bg-slate-900 text-white'
                                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200',
                                    )}
                                >
                                    {label}
                                </button>
                            ))}
                        </div>
                        <span className="ml-auto text-sm font-semibold text-slate-500">
                            Newest first
                        </span>
                    </div>

                    {rows.length === 0 ? (
                        <p className="px-6 py-12 text-center text-sm text-slate-500">
                            {cards[chosenCard].empty}
                        </p>
                    ) : (
                        <TableScroll stickyActions>
                            <table className="w-full">
                                <thead className="bg-slate-50">
                                    <tr>
                                        <TableHeading>
                                            {byMonth ? 'Month' : 'Day'}
                                        </TableHeading>
                                        {columns[chosenCard].map((column) => (
                                            <TableHeading
                                                key={column.heading}
                                                align="right"
                                            >
                                                {column.heading}
                                            </TableHeading>
                                        ))}
                                        <TableHeading align="right">
                                            <span className="sr-only">
                                                View
                                            </span>
                                        </TableHeading>
                                    </tr>
                                </thead>
                                <tbody>
                                    {rows.map((row) => (
                                        <tr
                                            key={row.period}
                                            className="border-t border-slate-100 transition hover:bg-slate-50/70"
                                        >
                                            <td className="px-5 py-3 text-sm font-black whitespace-nowrap text-slate-900">
                                                {row.label}
                                            </td>
                                            {columns[chosenCard].map(
                                                (column) => (
                                                    <td
                                                        key={column.heading}
                                                        className="px-5 py-3 text-right text-sm whitespace-nowrap text-slate-700"
                                                    >
                                                        {column.cell(row)}
                                                    </td>
                                                ),
                                            )}
                                            <td className="px-5 py-3 text-right">
                                                <span className="inline-flex gap-2">
                                                    <Link
                                                        href={historyUrl(row)}
                                                        data-test="view-row"
                                                        className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#0D6EFD] px-3.5 text-sm font-black text-white transition hover:bg-blue-700"
                                                    >
                                                        <Eye size={15} />
                                                        View
                                                    </Link>
                                                    {!byMonth && !readOnly && (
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
                                                            className="inline-flex h-9 items-center gap-1.5 rounded-xl border-[1.5px] border-[#0D6EFD] bg-white px-3.5 text-sm font-black text-[#0D6EFD] transition hover:bg-blue-50"
                                                        >
                                                            <Printer
                                                                size={15}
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
                                    <tr className="border-t border-slate-200 bg-slate-50 text-sm font-black text-slate-900">
                                        <td className="px-5 py-3">Total</td>
                                        {columns[chosenCard].map((column) => (
                                            <td
                                                key={column.heading}
                                                className="px-5 py-3 text-right whitespace-nowrap"
                                            >
                                                {column.total(totals)}
                                            </td>
                                        ))}
                                        <td className="bg-slate-50 px-5 py-3" />
                                    </tr>
                                </tfoot>
                            </table>
                        </TableScroll>
                    )}
                </Panel>
            </div>
        </>
    );
}
