import { Head, router, usePage } from '@inertiajs/react';
import { Eye, ReceiptText, SearchX, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import CashierRecordsController from '@/actions/App/Http/Controllers/CashierRecordsController';
import BuyerCircle from '@/components/buyer-circle';
import ChooseDates, { periods } from '@/components/choose-dates';
import InputError from '@/components/input-error';
import {
    BOX,
    ExportButton,
    NAVY,
    NothingHere,
    PageTop,
    SearchBar,
    SOLID_BUTTON,
    StatusTag,
    Tabs,
} from '@/components/new-look';
import Pagination from '@/components/pagination';
import { TableScroll } from '@/components/panel';
import PaymentCards, { chosenPaymentCard } from '@/components/payment-cards';
import { paymentQuery } from '@/components/payment-period-filter';
import StaffTag from '@/components/staff-tag';
import {
    Dialog,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { formatDateOrdered, formatDateTime, formatPeso } from '@/lib/format';
import { cn, isSameSearch } from '@/lib/utils';
import type {
    Paginated,
    PaymentFilters,
    PaymentRow,
    PaymentTotals,
} from '@/types';

type Types = { all: number; order: number; preorder: number };

/**
 * Payment History (the new look, 11 Dec 2026, from the approved pictures):
 * every payment with its OR#, All Time by default. Four cards (Total
 * collected, Cash, GCash, Voided; void payments are not counted) choose the
 * list; under them the periods (or chosen dates), the search (OR#, slip
 * number, buyer name or ID, GCash reference) and All slips / Orders /
 * Preorders. View opens the payment as a receipt. The School Admin views it
 * read-only (no Export to Excel).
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

    const narrowed =
        filters.method !== '' || filters.type !== '' || filters.status !== '';

    return (
        <>
            <Head title="Payment History" />

            <div className="space-y-3.5">
                <PageTop title="Payment History" viewOnly={readOnly}>
                    {!readOnly && (
                        <ExportButton
                            href={
                                CashierRecordsController.historyCsv({
                                    query: paymentQuery(filters, 'all'),
                                }).url
                            }
                            nothing={
                                payments.total === 0
                                    ? 'Nothing to export.'
                                    : null
                            }
                            testId="download-csv"
                        />
                    )}
                </PageTop>

                <PaymentCards
                    totals={cards}
                    chosen={chosenPaymentCard(filters)}
                    onChoose={show}
                />

                <section className={BOX}>
                    <div className="space-y-3 px-4.5 py-3">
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
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <SearchBar
                                value={search}
                                onChange={setSearch}
                                loading={loading}
                                found={
                                    isSameSearch(search, filters.search)
                                        ? payments.total
                                        : null
                                }
                                placeholder="Search an OR#, slip, buyer or GCash reference"
                                label="Search payments"
                            />
                            <Tabs<PaymentFilters['type']>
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
                        <InputError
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
                        {payments.data.length > 0 ? (
                            <TableScroll
                                stickyActions
                                className="max-h-none [&_tbody_td:last-child]:shadow-none [&_tbody_tr:hover_td:last-child]:bg-slate-50 [&_thead_th]:shadow-none"
                            >
                                <table className="w-full min-w-230 text-sm tabular-nums">
                                    <thead>
                                        <tr className="text-left text-[13px] text-slate-500 [&>th]:px-4.5 [&>th]:py-2.25 [&>th]:font-medium [&>th]:whitespace-nowrap">
                                            <th>OR#</th>
                                            <th>Buyer</th>
                                            <th>Slip</th>
                                            <th>Date</th>
                                            <th>Method</th>
                                            <th className="text-right">
                                                Amount
                                            </th>
                                            <th>Status</th>
                                            <th>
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
                            </TableScroll>
                        ) : filters.search !== '' ? (
                            <NothingHere
                                icon={SearchX}
                                title={`No payments match "${filters.search}"`}
                                detail={
                                    narrowed || filters.period !== 'all'
                                        ? 'Check what was typed, or choose Total collected, All slips and All Time.'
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
                                        SOLID_BUTTON,
                                        'mt-4 h-9 px-3.75 text-sm',
                                    )}
                                >
                                    Clear search
                                </button>
                            </NothingHere>
                        ) : narrowed ? (
                            <NothingHere
                                icon={ReceiptText}
                                title="No payments to show"
                                detail="No payments in this period match what is chosen."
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
            </div>

            <PaymentDetails row={viewing} onClose={() => setViewing(null)} />
        </>
    );
}

/** One payment: OR#, the buyer (or why it was voided), the slip, when, how, how much, its status and View. */
function PaymentLine({ row, onView }: { row: PaymentRow; onView: () => void }) {
    return (
        <tr
            data-test="payment-row"
            className="border-t border-slate-200 transition hover:bg-slate-50 [&>td]:px-4.5 [&>td]:py-2.25"
        >
            <td className="font-semibold whitespace-nowrap">
                {row.or_number ?? row.receipt_number ?? '—'}
            </td>
            <td className="min-w-52">
                <div className="flex items-center gap-2.75">
                    <BuyerCircle name={row.buyer_name} />
                    <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-1.5 font-semibold">
                            {row.buyer_name}
                            {row.is_staff && <StaffTag />}
                        </p>
                        {row.void && row.void_reason ? (
                            <p
                                title={row.void_reason}
                                className="line-clamp-2 max-w-72 text-[13px] text-red-700"
                            >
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
                <span className="block font-semibold">{row.number}</span>
                <span className="block text-[13px] text-slate-500">
                    {row.kind === 'order' ? 'Order' : 'Preorder'}
                </span>
            </td>
            <td className="whitespace-nowrap">
                <span className="block">{formatDateOrdered(row.paid_at)}</span>
                <span className="block text-[13px] text-slate-500">
                    {timeOf(row.paid_at)}
                </span>
            </td>
            <td className="whitespace-nowrap">{row.method_label}</td>
            <td
                className={cn(
                    'text-right font-semibold whitespace-nowrap',
                    row.void && 'text-slate-400 line-through',
                )}
            >
                {formatPeso(row.amount_centavos)}
            </td>
            <td className="whitespace-nowrap">
                <PaymentStatus row={row} />
            </td>
            <td className="text-right">
                <button
                    type="button"
                    onClick={onView}
                    aria-label={`View ${row.or_number ?? row.receipt_number ?? row.number}`}
                    className={cn(SOLID_BUTTON, 'h-8 px-3 text-[13px]')}
                >
                    <Eye size={14} />
                    <span className="hidden sm:inline">View</span>
                </button>
            </td>
        </tr>
    );
}

function PaymentStatus({ row }: { row: PaymentRow }) {
    if (row.void) {
        return <StatusTag tone="red">Voided</StatusTag>;
    }

    return row.released ? (
        <StatusTag tone="green">Released</StatusTag>
    ) : (
        <StatusTag tone="blue">Paid</StatusTag>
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
            <DialogContent className="max-h-[calc(100vh-2rem)] gap-0 overflow-y-auto rounded-[22px] border-slate-200 p-0 sm:max-w-118 [&>button:last-child]:hidden">
                {row && (
                    <>
                        <div className="flex items-center justify-between gap-4 border-b border-slate-200 bg-slate-50 px-5.5 py-3.25">
                            <div>
                                <p className="text-[13px] text-slate-500">
                                    STI COLLEGE-ORMOC, INC.
                                </p>
                                <DialogTitle className="text-base leading-6 font-semibold">
                                    PAYMENT RECEIPT
                                </DialogTitle>
                            </div>
                            <div className="flex items-center gap-3">
                                <span className="text-[22px] font-bold tracking-tight whitespace-nowrap text-[#0b1f4d]">
                                    {row.number}
                                </span>
                                <DialogClose className="flex size-9 items-center justify-center rounded-[9px] text-slate-950 transition outline-none hover:bg-slate-200 focus-visible:ring-2 focus-visible:ring-slate-400">
                                    <X size={18} />
                                    <span className="sr-only">Close</span>
                                </DialogClose>
                            </div>
                        </div>

                        <div className="px-5.5 pt-4 pb-5">
                            <div className="flex items-center gap-2.75">
                                <BuyerCircle name={row.buyer_name} />
                                <div className="min-w-0 flex-1 text-sm">
                                    <p className="flex flex-wrap items-center gap-1.5 font-semibold">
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
                                <PaymentStatus row={row} />
                            </div>

                            <div
                                className={cn(
                                    'my-4 flex items-center justify-between gap-4 rounded-xl px-4 py-2.75',
                                    row.void
                                        ? 'bg-slate-100 text-slate-500'
                                        : NAVY,
                                )}
                            >
                                <p className="text-sm font-medium">
                                    {row.void
                                        ? 'Voided, not counted'
                                        : 'Amount paid'}
                                </p>
                                <p
                                    className={cn(
                                        'text-[26px] leading-8 font-bold tracking-tight tabular-nums',
                                        row.void
                                            ? 'line-through'
                                            : 'text-[#FFD400]',
                                    )}
                                >
                                    {formatPeso(row.amount_centavos)}
                                </p>
                            </div>

                            <dl className="text-sm [&>div:first-child]:border-t-0">
                                {/* Payments from before OR#s were typed keep their old receipt number. */}
                                <Detail
                                    label={row.or_number ? 'OR#' : 'Receipt'}
                                >
                                    <span className="text-base">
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
            <dd className="min-w-0 text-right font-semibold tabular-nums">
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

PaymentHistory.layout = { newLook: true };
