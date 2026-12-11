import { Head, router, usePage } from '@inertiajs/react';
import { Download, Eye, ReceiptText, SearchX, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import CashierRecordsController from '@/actions/App/Http/Controllers/CashierRecordsController';
import BuyerCircle from '@/components/buyer-circle';
import {
    ListFigure,
    ListTop,
    NothingHere,
    PillGroup,
    RoundSearch,
} from '@/components/cashier-list';
import InputError from '@/components/input-error';
import Pagination from '@/components/pagination';
import { paymentQuery } from '@/components/payment-period-filter';
import PeriodPills from '@/components/period-pills';
import StaffTag from '@/components/staff-tag';
import {
    Dialog,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { NAVY_BUTTON, SOFT_BOX } from '@/lib/cashier-look';
import {
    formatDateOrdered,
    formatDateTime,
    formatPeso,
    receiptCount,
} from '@/lib/format';
import { cn, isSameSearch } from '@/lib/utils';
import type {
    Paginated,
    PaymentFilters,
    PaymentRow,
    PaymentTotals,
} from '@/types';

type List = 'all' | 'cash' | 'gcash' | 'void';

/** What each button shows in the list: a payment method and Paid or Void. */
const listFilters: Record<List, Pick<PaymentFilters, 'method' | 'status'>> = {
    all: { method: '', status: '' },
    cash: { method: 'cash', status: 'paid' },
    gcash: { method: 'gcash', status: 'paid' },
    void: { method: '', status: 'void' },
};

type Types = { all: number; order: number; preorder: number };

/**
 * Payment History (the look of the slips since 11 Dec 2026, from the approved
 * pictures): every payment with its OR#, All Time by default, in one wide
 * box. The navy top has the period's Cash, GCash and Total (void payments
 * are not counted); under it the buttons All / Cash / GCash / Voided and
 * All slips / Orders / Preorders, the search (OR#, slip number, buyer name
 * or ID, GCash reference), the period (or chosen dates) and Export to Excel.
 * View opens the payment as a receipt. The School Admin views it read-only.
 */
export default function PaymentHistory({
    payments,
    cards,
    types,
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
    const [loading, setLoading] = useState(false);
    const firstRender = useRef(true);

    const show = (next: Partial<PaymentFilters>) => {
        router.get(
            CashierRecordsController.history().url,
            paymentQuery({ ...filters, search: search.trim(), ...next }, 'all'),
            {
                preserveState: true,
                preserveScroll: true,
                replace: true,
                onStart: () => setLoading(true),
                onFinish: () => setLoading(false),
            },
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

        const timer = window.setTimeout(() => show({}), 400);

        return () => window.clearTimeout(timer);
        // Only the typed search starts a new search.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [search]);

    const list =
        (Object.keys(listFilters) as List[]).find(
            (one) =>
                listFilters[one].method === filters.method &&
                listFilters[one].status === filters.status,
        ) ?? null;
    const narrowed =
        filters.method !== '' || filters.type !== '' || filters.status !== '';
    const error = errors.date_from ?? errors.date_to;

    return (
        <>
            <Head title="Payment History" />

            <section className={cn(SOFT_BOX, '-mt-3.5')}>
                <ListTop
                    title="Payment History"
                    detail={`${receiptCount(cards.count)}.${cards.void_count > 0 ? ` ${cards.void_count.toLocaleString('en-PH')} voided, not counted.` : ''}${readOnly ? ' View only.' : ''}`}
                >
                    <ListFigure label="Cash">
                        {formatPeso(cards.cash_centavos)}
                    </ListFigure>
                    <ListFigure label="GCash">
                        {formatPeso(cards.gcash_centavos)}
                    </ListFigure>
                    <ListFigure label="Total" main>
                        {formatPeso(cards.total_centavos)}
                    </ListFigure>
                </ListTop>

                <div className="space-y-3 px-5 pt-4 pb-2 sm:px-7">
                    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
                        <PillGroup
                            label="Payments shown"
                            testId="list"
                            value={list}
                            onChange={(one) => show(listFilters[one])}
                            options={[
                                {
                                    value: 'all',
                                    label: 'All',
                                    count: cards.count + cards.void_count,
                                },
                                {
                                    value: 'cash',
                                    label: 'Cash',
                                    count: cards.cash_count,
                                },
                                {
                                    value: 'gcash',
                                    label: 'GCash',
                                    count: cards.gcash_count,
                                },
                                {
                                    value: 'void',
                                    label: 'Voided',
                                    count: cards.void_count,
                                },
                            ]}
                        />
                        <PillGroup<PaymentFilters['type']>
                            label="Slips shown"
                            testId="type"
                            value={filters.type}
                            onChange={(type) => show({ type })}
                            options={[
                                { value: '', label: 'All slips' },
                                {
                                    value: 'order',
                                    label: 'Orders',
                                    count: types.order,
                                },
                                {
                                    value: 'preorder',
                                    label: 'Preorders',
                                    count: types.preorder,
                                },
                            ]}
                        />
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                        <RoundSearch
                            value={search}
                            onChange={setSearch}
                            loading={loading}
                            placeholder="Search an OR#, slip, buyer or GCash reference"
                            label="Search payments"
                            className="min-w-0 flex-[1_1_14rem]"
                        />
                        <PeriodPills filters={filters} onChange={show} />
                        {!readOnly && (
                            <a
                                href={
                                    CashierRecordsController.historyCsv({
                                        query: paymentQuery(filters, 'all'),
                                    }).url
                                }
                                data-test="download-csv"
                                className="inline-flex h-11 items-center gap-2 rounded-full bg-blue-100/70 px-5 text-sm font-black whitespace-nowrap text-[#16397f] transition outline-none hover:bg-[#16397f] hover:text-white focus-visible:ring-4 focus-visible:ring-blue-200 active:scale-[0.98]"
                            >
                                <Download size={17} />
                                Export to Excel
                            </a>
                        )}
                    </div>
                    <InputError message={error} />
                </div>

                <div
                    aria-busy={loading}
                    className={cn(
                        'transition-opacity',
                        loading && 'pointer-events-none opacity-50',
                    )}
                >
                    {payments.data.length > 0 ? (
                        <div className="overflow-x-auto pb-2">
                            <table className="w-full min-w-230 text-sm">
                                <thead>
                                    <tr className="text-left text-[13px] text-slate-500 [&>th]:px-2 [&>th]:py-2 [&>th]:font-bold">
                                        <th className="pl-5! sm:pl-7!">OR#</th>
                                        <th>Buyer</th>
                                        <th>Slip</th>
                                        <th>Date</th>
                                        <th>Method</th>
                                        <th className="text-right">Amount</th>
                                        <th className="pl-5!">Status</th>
                                        <th className="sticky right-0 bg-white pr-5! sm:pr-7!">
                                            <span className="sr-only">
                                                View
                                            </span>
                                        </th>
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
                        </div>
                    ) : filters.search !== '' ? (
                        <NothingHere
                            icon={SearchX}
                            title={`No payments match "${filters.search}"`}
                            detail={
                                narrowed || filters.period !== 'all'
                                    ? 'Check what was typed, or choose All, All slips and All Time.'
                                    : 'Check the OR#, slip number, buyer name or ID, or GCash reference.'
                            }
                        >
                            <button
                                type="button"
                                data-test="clear-search"
                                onClick={() => {
                                    setSearch('');
                                    show({ search: '' });
                                }}
                                className={cn(
                                    NAVY_BUTTON,
                                    'mt-4 h-10 px-5 text-sm',
                                )}
                            >
                                Clear search
                            </button>
                        </NothingHere>
                    ) : narrowed ? (
                        <NothingHere
                            icon={ReceiptText}
                            title="No payments to show"
                            detail="No payments in this period match the chosen buttons."
                        />
                    ) : (
                        <NothingHere
                            icon={ReceiptText}
                            title="No payments yet"
                            detail={
                                filters.period === 'all'
                                    ? 'Payments will appear here once they are recorded.'
                                    : 'No payments were recorded in this period.'
                            }
                        />
                    )}
                    <Pagination pagination={payments} itemName="payments" />
                </div>
            </section>

            <PaymentDetails row={viewing} onClose={() => setViewing(null)} />
        </>
    );
}

/** One payment: OR#, the buyer (or why it was voided), the slip, when, how, how much, its status and View. */
function PaymentLine({ row, onView }: { row: PaymentRow; onView: () => void }) {
    return (
        <tr
            data-test="payment-row"
            className="group border-t border-slate-100 transition hover:bg-[#f5f8fe] [&>td]:h-16 [&>td]:px-2 [&>td]:py-2"
        >
            <td className="pl-5! font-black whitespace-nowrap text-slate-900 sm:pl-7!">
                {row.or_number ?? row.receipt_number ?? '—'}
            </td>
            <td className="min-w-52">
                <div className="flex items-center gap-3">
                    <BuyerCircle name={row.buyer_name} />
                    <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-1.5 text-[15px] leading-snug font-black text-slate-900">
                            {row.buyer_name}
                            {row.is_staff && <StaffTag />}
                        </p>
                        {row.void && row.void_reason ? (
                            <p className="line-clamp-2 text-[13px] font-bold text-red-700">
                                Voided: {row.void_reason}
                            </p>
                        ) : (
                            row.buyer_id && (
                                <p className="text-[13px] text-slate-500">
                                    {row.buyer_id}
                                </p>
                            )
                        )}
                    </div>
                </div>
            </td>
            <td className="whitespace-nowrap">
                <span className="block text-[15px] font-black text-[#16397f]">
                    {row.number}
                </span>
                <span className="block text-[13px] text-slate-500">
                    {row.kind === 'order' ? 'Order' : 'Preorder'}
                </span>
            </td>
            <td className="whitespace-nowrap">
                <span className="block font-bold text-slate-800">
                    {formatDateOrdered(row.paid_at)}
                </span>
                <span className="block text-[13px] text-slate-500">
                    {timeOf(row.paid_at)}
                </span>
            </td>
            <td
                className={cn(
                    'font-black whitespace-nowrap',
                    row.method === 'cash' ? 'text-green-700' : 'text-blue-700',
                )}
            >
                {row.method_label}
            </td>
            <td
                className={cn(
                    'text-right text-[15px] font-black whitespace-nowrap',
                    row.void ? 'text-slate-400 line-through' : 'text-slate-900',
                )}
            >
                {formatPeso(row.amount_centavos)}
            </td>
            <td className="pl-5! whitespace-nowrap">
                <StatusPill row={row} />
            </td>
            <td className="sticky right-0 bg-white pr-5! text-right transition group-hover:bg-[#f5f8fe] sm:pr-7!">
                <button
                    type="button"
                    onClick={onView}
                    aria-label={`View ${row.or_number ?? row.receipt_number ?? row.number}`}
                    className="inline-flex h-9.5 items-center gap-1.5 rounded-full bg-blue-100/70 px-3 text-sm font-black text-[#16397f] transition outline-none hover:bg-[#16397f] hover:text-white focus-visible:ring-4 focus-visible:ring-blue-200 active:scale-[0.98] sm:px-4"
                >
                    <Eye size={16} />
                    <span className="hidden sm:inline">View</span>
                </button>
            </td>
        </tr>
    );
}

function StatusPill({ row }: { row: PaymentRow }) {
    const [label, classes] = row.void
        ? ['Voided', 'bg-red-100 text-red-700']
        : row.released
          ? ['Released', 'bg-green-100 text-green-700']
          : ['Paid', 'bg-blue-100 text-blue-700'];

    return (
        <span
            className={cn(
                'rounded-full px-3 py-1 text-[12.5px] font-black whitespace-nowrap',
                classes,
            )}
        >
            {label}
        </span>
    );
}

/** One payment as a receipt: what was paid, how, by whom and when, and whether it is void. */
function PaymentDetails({
    row,
    onClose,
}: {
    row: PaymentRow | null;
    onClose: () => void;
}) {
    return (
        <Dialog open={row !== null} onOpenChange={(open) => !open && onClose()}>
            <DialogContent className="max-h-[calc(100vh-2rem)] gap-0 overflow-y-auto rounded-[22px] border-0 p-0 sm:max-w-118 [&>button:last-child]:hidden">
                {row && (
                    <>
                        <div className="flex items-center justify-between gap-4 bg-[linear-gradient(115deg,#0b1f4d_0%,#16397f_55%,#2160c9_100%)] px-6 py-4 text-white">
                            <div>
                                <p className="text-[11px] font-extrabold tracking-[0.14em] text-white/75">
                                    STI COLLEGE-ORMOC, INC.
                                </p>
                                <DialogTitle className="text-xl leading-snug font-black">
                                    PAYMENT RECEIPT
                                </DialogTitle>
                            </div>
                            <div className="flex items-center gap-3.5">
                                <span className="text-[21px] font-black whitespace-nowrap text-[#FFD400]">
                                    {row.number}
                                </span>
                                <DialogClose className="flex size-9 items-center justify-center rounded-full bg-white/15 transition outline-none hover:bg-white/30 focus-visible:ring-4 focus-visible:ring-white/40">
                                    <X size={18} />
                                    <span className="sr-only">Close</span>
                                </DialogClose>
                            </div>
                        </div>

                        <div className="px-6 pt-4 pb-5">
                            <div className="flex items-center gap-3">
                                <BuyerCircle name={row.buyer_name} />
                                <div className="min-w-0 flex-1">
                                    <p className="flex flex-wrap items-center gap-1.5 text-base leading-snug font-black text-slate-900">
                                        {row.buyer_name}
                                        {row.is_staff && <StaffTag />}
                                    </p>
                                    <DialogDescription className="text-[13px] text-slate-500">
                                        {[
                                            row.buyer_id,
                                            row.kind === 'order'
                                                ? 'Order'
                                                : 'Preorder',
                                        ]
                                            .filter(Boolean)
                                            .join(' · ')}
                                    </DialogDescription>
                                </div>
                                <StatusPill row={row} />
                            </div>

                            <div className="my-3.5 border-t border-dashed border-slate-300 pt-3.5 text-center">
                                <p className="text-[13px] font-bold text-slate-500">
                                    {row.void
                                        ? 'Voided, not counted'
                                        : 'Amount paid'}
                                </p>
                                <p
                                    className={cn(
                                        'text-[32px] leading-tight font-black tracking-tight',
                                        row.void
                                            ? 'text-slate-400 line-through'
                                            : 'text-slate-900',
                                    )}
                                >
                                    {formatPeso(row.amount_centavos)}
                                </p>
                            </div>

                            <dl className="text-sm">
                                {/* Payments from before OR#s were typed keep their old receipt number. */}
                                <Detail
                                    label={row.or_number ? 'OR#' : 'Receipt'}
                                >
                                    <span className="text-[17px]">
                                        {row.or_number ??
                                            row.receipt_number ??
                                            '—'}
                                    </span>
                                </Detail>
                                <Detail label="Method">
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
                                    <Detail label="GCash reference number">
                                        {row.gcash_reference ?? '—'}
                                    </Detail>
                                )}
                                <Detail label="Recorded by">
                                    {row.cashier ?? 'Unknown'}
                                </Detail>
                                <Detail label="Date">
                                    {formatDateTime(row.paid_at)}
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
                                            <span className="break-words text-red-700">
                                                {row.void_reason}
                                            </span>
                                        </Detail>
                                    </>
                                )}
                            </dl>
                        </div>
                    </>
                )}
            </DialogContent>
        </Dialog>
    );
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div className="flex min-h-10 items-center justify-between gap-5 border-t border-slate-200 py-1.5">
            <dt className="shrink-0 text-slate-500">{label}</dt>
            <dd className="min-w-0 text-right font-black text-slate-900">
                {children}
            </dd>
        </div>
    );
}

/** "1:08 PM" */
function timeOf(moment: string): string {
    return new Intl.DateTimeFormat('en-PH', { timeStyle: 'short' }).format(
        new Date(moment),
    );
}
