import { Head, router, usePage } from '@inertiajs/react';
import type { LucideIcon } from 'lucide-react';
import {
    Ban,
    Banknote,
    Download,
    Eye,
    ReceiptText,
    Search,
    Smartphone,
    X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import CashierRecordsController from '@/actions/App/Http/Controllers/CashierRecordsController';
import PageHeader from '@/components/page-header';
import Pagination from '@/components/pagination';
import Panel, { TableHeading, TableScroll } from '@/components/panel';
import PaymentPeriodFilter, {
    paymentQuery,
} from '@/components/payment-period-filter';
import StaffTag from '@/components/staff-tag';
import {
    Dialog,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import {
    formatDateTime,
    formatPeso,
    paymentReference,
    receiptCount,
} from '@/lib/format';
import { cn, isSameSearch } from '@/lib/utils';
import type {
    Paginated,
    PaymentFilters,
    PaymentRow,
    PaymentTotals,
} from '@/types';

type Card = 'all' | 'cash' | 'gcash' | 'void';

/** What each card shows in the list: a payment method and Paid or Void. */
const cardFilters: Record<Card, Pick<PaymentFilters, 'method' | 'status'>> = {
    all: { method: '', status: '' },
    cash: { method: 'cash', status: 'paid' },
    gcash: { method: 'gcash', status: 'paid' },
    void: { method: '', status: 'void' },
};

const cardLooks: Record<
    Card,
    {
        label: string;
        icon: LucideIcon;
        tone: string;
        iconBox: string;
        chosen: string;
    }
> = {
    all: {
        label: 'All Payments',
        icon: ReceiptText,
        tone: 'text-slate-700',
        iconBox: 'bg-slate-100',
        chosen: 'border-slate-400 bg-slate-50 ring-2 ring-slate-200 hover:bg-slate-50',
    },
    cash: {
        label: 'Cash',
        icon: Banknote,
        tone: 'text-emerald-700',
        iconBox: 'bg-emerald-100',
        chosen: 'border-emerald-500 bg-emerald-50 ring-2 ring-emerald-100 hover:bg-emerald-50',
    },
    gcash: {
        label: 'GCash',
        icon: Smartphone,
        tone: 'text-blue-700',
        iconBox: 'bg-blue-100',
        chosen: 'border-blue-500 bg-blue-50 ring-2 ring-blue-100 hover:bg-blue-50',
    },
    void: {
        label: 'Voided',
        icon: Ban,
        tone: 'text-red-700',
        iconBox: 'bg-red-100',
        chosen: 'border-red-500 bg-red-50 ring-2 ring-red-100 hover:bg-red-50',
    },
};

const types: {
    value: PaymentFilters['type'];
    label: string;
    key: keyof Types;
}[] = [
    { value: '', label: 'All', key: 'all' },
    { value: 'order', label: 'Orders', key: 'order' },
    { value: 'preorder', label: 'Preorders', key: 'preorder' },
];

type Types = { all: number; order: number; preorder: number };

/**
 * Payment History (new look 6 Dec 2026, from the approved picture): every
 * payment with its OR#, All Time by default. Four cards choose the list (All
 * Payments, Cash, GCash, Voided), each with its amount for the period;
 * below them the period (Today, This Week, This Month, All Time, or From /
 * To days)
 * with Export to Excel on the right; on the table, All / Orders /
 * Preorders and the search (OR#, slip number, buyer name or ID, GCash
 * reference). View opens the details. The School Admin views it read-only.
 */
export default function PaymentHistory({
    payments,
    cards,
    types: typeCounts,
    filters,
    readOnly,
}: {
    payments: Paginated<PaymentRow>;
    cards: PaymentTotals;
    types: Types;
    filters: PaymentFilters;
    readOnly: boolean;
}) {
    const { errors } = usePage<{ errors: Record<string, string> }>().props;
    const [search, setSearch] = useState(filters.search);
    const [viewing, setViewing] = useState<PaymentRow | null>(null);
    const firstRender = useRef(true);

    const show = (next: Partial<PaymentFilters>) => {
        router.get(
            CashierRecordsController.history().url,
            paymentQuery({ ...filters, ...next }, 'all'),
            { preserveState: true, preserveScroll: true, replace: true },
        );
    };

    // Search as the cashier types, after a short pause.
    useEffect(() => {
        if (firstRender.current) {
            firstRender.current = false;

            return;
        }

        if (isSameSearch(search, filters.search)) {
            return;
        }

        const timer = window.setTimeout(
            () => show({ search: search.trim() }),
            400,
        );

        return () => window.clearTimeout(timer);
        // Only the typed search starts a new search.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [search]);

    const chosenCard = (Object.keys(cardFilters) as Card[]).find(
        (card) =>
            cardFilters[card].method === filters.method &&
            cardFilters[card].status === filters.status,
    );
    const cardValues: Record<Card, { amount: number; detail: string }> = {
        all: {
            amount: cards.total_centavos,
            detail: `${cards.count} paid · ${cards.void_count} voided`,
        },
        cash: {
            amount: cards.cash_centavos,
            detail: receiptCount(cards.cash_count),
        },
        gcash: {
            amount: cards.gcash_centavos,
            detail: receiptCount(cards.gcash_count),
        },
        void: {
            amount: cards.void_centavos,
            detail: `${receiptCount(cards.void_count)}, not counted`,
        },
    };

    const exportUrl = CashierRecordsController.historyCsv({
        query: paymentQuery(filters, 'all'),
    }).url;

    return (
        <>
            <Head title="Payment History" />

            <div className="space-y-4">
                <PageHeader
                    title="Payment History"
                    description={
                        readOnly
                            ? 'Every payment the cashier recorded, with its OR#, method and amount. View only.'
                            : 'Every payment recorded, with its OR#, method and amount.'
                    }
                />

                <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                    {(Object.keys(cardLooks) as Card[]).map((card) => {
                        const look = cardLooks[card];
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
                                        cardFilters[
                                            active && card !== 'all'
                                                ? 'all'
                                                : card
                                        ],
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
                                        {formatPeso(cardValues[card].amount)}
                                    </span>
                                    <span className="text-xs font-bold text-slate-500">
                                        {cardValues[card].detail}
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
                    look="bar"
                    withAllTime
                    filters={filters}
                    clearTo="all"
                    error={errors.date_from ?? errors.date_to}
                    onChange={show}
                    actions={
                        !readOnly && (
                            <a
                                href={exportUrl}
                                data-test="download-csv"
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
                            {types.map((type) => (
                                <button
                                    key={type.key}
                                    type="button"
                                    onClick={() => show({ type: type.value })}
                                    aria-pressed={filters.type === type.value}
                                    data-test={`type-${type.key}`}
                                    className={cn(
                                        'rounded-full px-4 py-1.5 text-sm font-black transition',
                                        filters.type === type.value
                                            ? 'bg-slate-900 text-white'
                                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200',
                                    )}
                                >
                                    {type.label} {typeCounts[type.key]}
                                </button>
                            ))}
                        </div>
                        <label className="flex h-10 w-full items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-slate-400 focus-within:border-blue-400 focus-within:ring-2 focus-within:ring-blue-100 md:ml-auto md:w-[26rem]">
                            <Search size={17} className="shrink-0" />
                            <input
                                value={search}
                                onChange={(event) =>
                                    setSearch(event.target.value)
                                }
                                maxLength={100}
                                placeholder="Search an OR#, slip, buyer name or ID, or GCash reference"
                                className="w-full min-w-0 bg-transparent text-sm font-semibold text-slate-800 outline-none placeholder:font-normal placeholder:text-slate-400"
                                aria-label="Search payments"
                            />
                        </label>
                    </div>

                    {payments.data.length === 0 ? (
                        <p className="px-6 py-12 text-center text-sm text-slate-500">
                            {filters.search !== ''
                                ? `No payment in this period matches "${filters.search}".`
                                : filters.method !== '' ||
                                    filters.type !== '' ||
                                    filters.status !== ''
                                  ? 'No payments in this period match the chosen card or list.'
                                  : 'No payments were recorded in this period.'}
                        </p>
                    ) : (
                        <TableScroll stickyActions>
                            <table className="w-full">
                                <thead className="bg-slate-50">
                                    <tr>
                                        <TableHeading>OR#</TableHeading>
                                        <TableHeading>
                                            Date and Time
                                        </TableHeading>
                                        <TableHeading>Slip</TableHeading>
                                        <TableHeading>Buyer</TableHeading>
                                        <TableHeading>Method</TableHeading>
                                        <TableHeading align="right">
                                            Amount
                                        </TableHeading>
                                        <TableHeading>Status</TableHeading>
                                        <TableHeading align="right">
                                            <span className="sr-only">
                                                View
                                            </span>
                                        </TableHeading>
                                    </tr>
                                </thead>
                                <tbody>
                                    {payments.data.map((row) => (
                                        <PaymentLine
                                            key={row.id}
                                            row={row}
                                            onView={() => setViewing(row)}
                                        />
                                    ))}
                                </tbody>
                            </table>
                        </TableScroll>
                    )}

                    <Pagination pagination={payments} itemName="payments" />
                </Panel>
            </div>

            <PaymentDetails row={viewing} onClose={() => setViewing(null)} />
        </>
    );
}

/** One payment: OR#, when, the slip, the buyer (or why it was voided), how, how much, its status and View. */
function PaymentLine({ row, onView }: { row: PaymentRow; onView: () => void }) {
    return (
        <tr
            className={cn(
                'border-t border-slate-100 text-sm transition',
                row.void ? 'bg-red-50/60' : 'hover:bg-slate-50/70',
            )}
        >
            <td className="px-5 py-2.5 font-mono font-black whitespace-nowrap text-slate-900">
                {row.or_number ?? row.receipt_number ?? '—'}
            </td>
            <td className="px-5 py-2.5 whitespace-nowrap text-slate-700">
                {formatDateTime(row.paid_at)}
            </td>
            <td className="px-5 py-2.5 whitespace-nowrap">
                <span className="font-mono font-black text-blue-700">
                    {row.number}
                </span>
                <span
                    className={cn(
                        'ml-2 rounded-full px-2 py-0.5 text-xs font-black',
                        row.kind === 'order'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-blue-100 text-blue-700',
                    )}
                >
                    {row.kind === 'order' ? 'Order' : 'Preorder'}
                </span>
            </td>
            <td className="px-5 py-2.5">
                <span className="flex flex-wrap items-center gap-1.5 font-bold text-slate-800">
                    {row.buyer_name}
                    {row.is_staff && <StaffTag />}
                </span>
                {row.void
                    ? row.void_reason && (
                          <span className="block text-xs font-semibold text-red-700">
                              Voided: {row.void_reason}
                          </span>
                      )
                    : row.buyer_id && (
                          <span className="block text-xs text-slate-500">
                              {row.buyer_id}
                          </span>
                      )}
            </td>
            <td
                className={cn(
                    'px-5 py-2.5 font-black whitespace-nowrap',
                    row.method === 'cash'
                        ? 'text-emerald-700'
                        : 'text-blue-700',
                )}
            >
                {row.method_label}
            </td>
            <td
                className={cn(
                    'px-5 py-2.5 text-right font-black whitespace-nowrap',
                    row.void ? 'text-slate-400 line-through' : 'text-slate-900',
                )}
            >
                {formatPeso(row.amount_centavos)}
            </td>
            <td className="px-5 py-2.5 whitespace-nowrap">
                <StatusPill row={row} />
            </td>
            <td className="px-5 py-2.5 text-right whitespace-nowrap">
                <button
                    type="button"
                    onClick={onView}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm font-black text-blue-700 shadow-sm hover:bg-blue-50"
                >
                    <Eye size={15} />
                    View
                </button>
            </td>
        </tr>
    );
}

function StatusPill({ row }: { row: PaymentRow }) {
    const [label, classes] = row.void
        ? ['Voided', 'bg-red-100 text-red-700']
        : row.released
          ? ['Released', 'bg-emerald-100 text-emerald-700']
          : ['Paid', 'bg-blue-100 text-blue-700'];

    return (
        <span
            className={cn(
                'rounded-full px-2.5 py-1 text-xs font-black',
                classes,
            )}
        >
            {label}
        </span>
    );
}

/** One payment in full: what was paid, how, by whom and when, and whether it is VOID. */
function PaymentDetails({
    row,
    onClose,
}: {
    row: PaymentRow | null;
    onClose: () => void;
}) {
    return (
        <Dialog open={row !== null} onOpenChange={(open) => !open && onClose()}>
            <DialogContent className="max-w-lg rounded-3xl border-slate-200 p-0 [&>button:last-child]:hidden">
                {row && (
                    <>
                        <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-6 py-5">
                            <div>
                                <DialogTitle className="text-lg font-black text-slate-900">
                                    {paymentReference(row)}
                                </DialogTitle>
                                <DialogDescription className="text-sm text-slate-500">
                                    {row.kind === 'order'
                                        ? 'Order'
                                        : 'Preorder slip'}{' '}
                                    {row.number} · {row.buyer_name}
                                </DialogDescription>
                            </div>
                            <DialogClose className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-400 transition hover:bg-slate-100 hover:text-slate-700">
                                <X size={20} />
                                <span className="sr-only">Close</span>
                            </DialogClose>
                        </div>

                        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2.5 px-6 py-5 text-sm">
                            <Detail label="Status">
                                <StatusPill row={row} />
                            </Detail>
                            <Detail label="Date and time">
                                {formatDateTime(row.paid_at)}
                            </Detail>
                            <Detail label="Amount">
                                <span className="font-black">
                                    {formatPeso(row.amount_centavos)}
                                </span>
                            </Detail>
                            <Detail label="Payment method">
                                {row.method_label}
                            </Detail>
                            {row.method === 'cash' ? (
                                <>
                                    <Detail label="Amount received">
                                        {formatPeso(
                                            row.amount_received_centavos,
                                        )}
                                    </Detail>
                                    <Detail label="Change">
                                        {formatPeso(row.change_centavos)}
                                    </Detail>
                                </>
                            ) : (
                                <Detail label="GCash reference">
                                    <span className="font-mono">
                                        {row.gcash_reference}
                                    </span>
                                </Detail>
                            )}
                            <Detail label="Buyer ID">
                                {row.buyer_id ?? 'Not given'}
                            </Detail>
                            <Detail label="Received by">
                                {row.cashier ?? 'Unknown'}
                            </Detail>
                            {row.void && (
                                <>
                                    <Detail label="Voided">
                                        {formatDateTime(row.voided_at)}
                                        {row.voided_by
                                            ? ` by ${row.voided_by}`
                                            : ''}
                                    </Detail>
                                    <Detail label="Reason">
                                        <span className="text-red-700">
                                            {row.void_reason}
                                        </span>
                                    </Detail>
                                </>
                            )}
                        </dl>
                    </>
                )}
            </DialogContent>
        </Dialog>
    );
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
    return (
        <>
            <dt className="font-bold text-slate-500">{label}</dt>
            <dd className="text-slate-900">{children}</dd>
        </>
    );
}
