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
};

type CardFilter = Pick<PaymentFilters, 'method' | 'status'>;

/**
 * The four cards, in Payment History's colours. Each opens Payment History
 * with the same period and the matching card chosen.
 */
const cards: {
    key: string;
    label: string;
    icon: LucideIcon;
    tone: string;
    iconBox: string;
    filter: CardFilter;
    amount: (totals: PaymentTotals) => number;
    detail: (totals: PaymentTotals) => string;
}[] = [
    {
        key: 'total',
        label: 'Total Collected',
        icon: ReceiptText,
        tone: 'text-slate-700',
        iconBox: 'bg-slate-100',
        filter: { method: '', status: '' },
        amount: (totals) => totals.total_centavos,
        detail: (totals) => receiptCount(totals.count),
    },
    {
        key: 'cash',
        label: 'Cash',
        icon: Banknote,
        tone: 'text-emerald-700',
        iconBox: 'bg-emerald-100',
        filter: { method: 'cash', status: 'paid' },
        amount: (totals) => totals.cash_centavos,
        detail: (totals) => receiptCount(totals.cash_count),
    },
    {
        key: 'gcash',
        label: 'GCash',
        icon: Smartphone,
        tone: 'text-blue-700',
        iconBox: 'bg-blue-100',
        filter: { method: 'gcash', status: 'paid' },
        amount: (totals) => totals.gcash_centavos,
        detail: (totals) => receiptCount(totals.gcash_count),
    },
    {
        key: 'void',
        label: 'Voided',
        icon: Ban,
        tone: 'text-red-700',
        iconBox: 'bg-red-100',
        filter: { method: '', status: 'void' },
        amount: (totals) => totals.void_centavos,
        detail: (totals) => `${receiptCount(totals.void_count)}, not counted`,
    },
];

/**
 * Collection Report (renamed from Collections and new look 6 Dec 2026, from
 * the approved picture): the money collected for PROWARE, All Time by
 * default. Four cards (Total Collected, Cash, GCash, Voided) open Payment
 * History for the same period; below them the period bar with Export to
 * Excel; then the totals By Day or By Month, the latest first, with a Total
 * row. View opens that day's or month's payments in Payment History; Print
 * opens that day's collection report for paper. The School Admin views it
 * read-only (no Export, no Print).
 */
export default function CollectionReport({
    totals,
    rows,
    filters,
    readOnly,
}: {
    totals: PaymentTotals;
    rows: CollectionRow[];
    filters: PaymentFilters;
    readOnly: boolean;
}) {
    const { errors } = usePage<{ errors: Record<string, string> }>().props;
    const byMonth = filters.group === 'month';

    const show = (next: Partial<PaymentFilters>) => {
        router.get(
            CashierRecordsController.collections().url,
            paymentQuery({ ...filters, ...next }, 'all'),
            { preserveState: true, preserveScroll: true, replace: true },
        );
    };

    /** Payment History with these filters on top of this report's period. */
    const historyUrl = (next: Partial<PaymentFilters>) =>
        CashierRecordsController.history({
            query: paymentQuery(
                {
                    ...filters,
                    method: '',
                    status: '',
                    type: '',
                    search: '',
                    group: 'day',
                    ...next,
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
                    {cards.map((card) => {
                        const Icon = card.icon;

                        return (
                            <Link
                                key={card.key}
                                href={historyUrl(card.filter)}
                                data-test={`card-${card.key}`}
                                className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-left shadow-sm transition hover:bg-slate-50"
                            >
                                <span className="flex min-w-0 flex-col">
                                    <span
                                        className={cn(
                                            'text-xs font-black tracking-wide uppercase',
                                            card.tone,
                                        )}
                                    >
                                        {card.label}
                                    </span>
                                    <span className="mt-0.5 text-xl font-black tracking-tight whitespace-nowrap text-slate-900">
                                        {formatPeso(card.amount(totals))}
                                    </span>
                                    <span className="text-xs font-bold text-slate-500">
                                        {card.detail(totals)}
                                    </span>
                                </span>
                                <span
                                    className={cn(
                                        'flex size-10 shrink-0 items-center justify-center rounded-xl',
                                        card.iconBox,
                                        card.tone,
                                    )}
                                >
                                    <Icon size={19} />
                                </span>
                            </Link>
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
                            No payments were recorded in this period.
                        </p>
                    ) : (
                        <TableScroll stickyActions>
                            <table className="w-full">
                                <thead className="bg-slate-50">
                                    <tr>
                                        <TableHeading>
                                            {byMonth ? 'Month' : 'Day'}
                                        </TableHeading>
                                        <TableHeading align="right">
                                            Payments
                                        </TableHeading>
                                        <TableHeading align="right">
                                            Cash
                                        </TableHeading>
                                        <TableHeading align="right">
                                            GCash
                                        </TableHeading>
                                        <TableHeading align="right">
                                            Total Collected
                                        </TableHeading>
                                        <TableHeading align="right">
                                            Voided
                                        </TableHeading>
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
                                            <td className="px-5 py-2.5 text-sm font-black whitespace-nowrap text-slate-800">
                                                {row.label}
                                            </td>
                                            <td className="px-5 py-2.5 text-right text-sm text-slate-700">
                                                {row.count}
                                            </td>
                                            <td className="px-5 py-2.5 text-right text-sm font-bold whitespace-nowrap text-emerald-700">
                                                {formatPeso(row.cash_centavos)}
                                            </td>
                                            <td className="px-5 py-2.5 text-right text-sm font-bold whitespace-nowrap text-blue-700">
                                                {formatPeso(row.gcash_centavos)}
                                            </td>
                                            <td className="px-5 py-2.5 text-right text-sm font-black whitespace-nowrap text-slate-900">
                                                {formatPeso(row.total_centavos)}
                                            </td>
                                            <td className="px-5 py-2.5 text-right text-sm">
                                                {row.void_count > 0 ? (
                                                    <span className="font-black text-red-700">
                                                        {row.void_count}
                                                    </span>
                                                ) : (
                                                    <span className="text-slate-300">
                                                        —
                                                    </span>
                                                )}
                                            </td>
                                            <td className="px-5 py-2.5 text-right">
                                                <span className="inline-flex gap-2">
                                                    <Link
                                                        href={historyUrl(
                                                            rowDays(row),
                                                        )}
                                                        data-test="view-row"
                                                        className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-sm font-black text-slate-700 transition hover:bg-slate-50"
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
                                                            className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-sm font-black text-slate-700 transition hover:bg-slate-50"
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
                                        <td className="px-5 py-3 text-right">
                                            {totals.count}
                                        </td>
                                        <td className="px-5 py-3 text-right whitespace-nowrap">
                                            {formatPeso(totals.cash_centavos)}
                                        </td>
                                        <td className="px-5 py-3 text-right whitespace-nowrap">
                                            {formatPeso(totals.gcash_centavos)}
                                        </td>
                                        <td className="px-5 py-3 text-right whitespace-nowrap">
                                            {formatPeso(totals.total_centavos)}
                                        </td>
                                        <td className="px-5 py-3 text-right text-red-700">
                                            {totals.void_count > 0
                                                ? totals.void_count
                                                : ''}
                                        </td>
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
