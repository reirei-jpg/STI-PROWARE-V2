import { Head, useForm } from '@inertiajs/react';
import {
    Ban,
    Banknote,
    LoaderCircle,
    SearchX,
    Smartphone,
    Undo2,
    X,
} from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';
import CashierController from '@/actions/App/Http/Controllers/CashierController';
import BuyerCircle from '@/components/buyer-circle';
import ConfirmDialog from '@/components/confirm-dialog';
import InputError from '@/components/input-error';
import PaidCheck from '@/components/paid-check';
import SlipScanBox from '@/components/slip-scan-box';
import StaffTag from '@/components/staff-tag';
import {
    Dialog,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { useUnsavedChanges } from '@/hooks/use-unsaved-changes';
import { confirmLeave } from '@/lib/back-guard';
import { NAVY_BUTTON, SOFT_BOX } from '@/lib/cashier-look';
import { daysWaiting } from '@/lib/dates';
import { formatDateOrdered, formatDateTime, formatPeso } from '@/lib/format';
import { cn } from '@/lib/utils';
import type {
    IssuanceSlipData,
    PaymentRow,
    PreorderSlipData,
    ReceiptLink,
    SpecialistOrderRow,
} from '@/types';

type CashierResult =
    | {
          kind: 'order';
          order: SpecialistOrderRow;
          slip: IssuanceSlipData;
          /** Its Payment Receipt, once paid. */
          receipt: ReceiptLink | null;
          /** How it was paid, once paid. */
          payment: PaymentRow | null;
          can_mark_paid: boolean;
          refusal: string | null;
          /** What to collect now: only what is still left. */
          to_collect_centavos: number | null;
          /** What is no longer left, so not charged. */
          short: string[];
          /** Paid today and not released yet: the payment can be undone. */
          can_undo: boolean;
      }
    | {
          kind: 'preorder';
          slip: PreorderSlipData;
          receipt: ReceiptLink | null;
          payment: PaymentRow | null;
          can_mark_paid: boolean;
          refusal: string | null;
          to_collect_centavos: number | null;
          short: string[];
          /** Paid today and its items have not arrived: the payment can be undone. */
          can_undo: boolean;
      };

/** Up to ₱100,000.00, as the server allows. */
const MAX_RECEIVED_CENTAVOS = 10_000_000;

/** The slip's status, named like the cards on the dashboard and Orders, in V1's colours. */
const statusBadges: Record<string, { label: string; tone: string }> = {
    'order:placed': {
        label: 'Pending Payment',
        tone: 'bg-amber-100 text-amber-800',
    },
    'order:paid': {
        label: 'Ready to Release',
        tone: 'bg-blue-100 text-blue-700',
    },
    'order:picked_up': {
        label: 'Released',
        tone: 'bg-green-100 text-green-700',
    },
    'order:cancelled': {
        label: 'Cancelled',
        tone: 'bg-red-100 text-red-700',
    },
    'preorder:waiting_payment': {
        label: 'Pending Payment',
        tone: 'bg-amber-100 text-amber-800',
    },
    'preorder:paid': { label: 'Paid', tone: 'bg-blue-100 text-blue-700' },
    'preorder:released': {
        label: 'Released',
        tone: 'bg-green-100 text-green-700',
    },
    'preorder:not_paid': {
        label: 'Not Paid',
        tone: 'bg-red-100 text-red-700',
    },
    'preorder:closed': {
        label: 'Closed',
        tone: 'bg-slate-100 text-slate-700',
    },
};

/**
 * Record Payment (panel revision, 20 Nov 2026; the look of the slips and the
 * Payment Receipt since 11 Dec 2026, from the approved pictures): scan the QR
 * on the buyer's issuance slip or preorder slip (or type its number). One
 * wide slip opens: a navy top with its name, status and number, the buyer and
 * the items on the left, and the payment behind a dashed line on the right,
 * like the stub of a receipt: the amount due, Cash (amount received, the
 * change is shown) or GCash (its 13-digit reference number), the OR# of the
 * official receipt, and Mark as Paid. For an order, only what is still left
 * is charged (first to pay, first served). Once paid it is the Payment
 * Receipt, with how it was paid; a payment recorded by mistake can be undone
 * the same day, before release, with a reason. Today's payments are in
 * Payment History.
 */
export default function RecordPayment({
    code,
    result,
}: {
    code: string;
    result: CashierResult | null;
}) {
    return (
        <>
            <Head title="Record Payment" />

            <div className="-mt-3.5 space-y-4">
                <h1 className="sr-only">Record Payment</h1>

                <SlipScanBox
                    key={code}
                    wide="page"
                    openUrl={CashierController.record().url}
                    openLabel="Open"
                    title="Record a payment"
                    placeholder="Scan the next slip or type its number"
                />

                {result !== null ? (
                    <Payment key={code} result={result} />
                ) : (
                    <NotFound code={code} />
                )}
            </div>
        </>
    );
}

/** "500", "500.5", "₱1,250.00" → centavos; null when it is not an amount with up to 2 decimals. */
function toCentavos(typed: string): number | null {
    const clean = typed.replace(/[₱,\s]/g, '');

    if (!/^\d+(\.\d{1,2})?$/.test(clean)) {
        return null;
    }

    return Math.round(Number(clean) * 100);
}

function Payment({ result }: { result: CashierResult }) {
    const number =
        result.kind === 'order' ? result.order.number : result.slip.number;
    const buyer =
        result.kind === 'order'
            ? result.order.student_name
            : result.slip.student_name;
    const status =
        result.kind === 'order' ? result.order.status : result.slip.status;
    const badge = statusBadges[`${result.kind}:${status}`];
    const alreadyPaid =
        status === 'paid' || status === 'picked_up' || status === 'released';

    return (
        <section
            data-test="cashier-slip"
            className={cn(SOFT_BOX, 'overflow-hidden')}
        >
            <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 bg-[linear-gradient(115deg,#0b1f4d_0%,#16397f_55%,#2160c9_100%)] px-5 py-4 text-white sm:px-7">
                <div>
                    <p className="text-[11px] font-extrabold tracking-[0.14em] text-white/75">
                        STI COLLEGE-ORMOC, INC.
                    </p>
                    <h2
                        data-test="slip-heading"
                        className="text-[21px] leading-snug font-black tracking-wide"
                    >
                        {alreadyPaid
                            ? 'PAYMENT RECEIPT'
                            : result.kind === 'order'
                              ? 'ISSUANCE SLIP'
                              : 'PREORDER SLIP'}
                    </h2>
                </div>
                <div className="flex items-center gap-4">
                    {badge && (
                        <span
                            data-test="slip-status"
                            className={cn(
                                'rounded-full px-3.5 py-1 text-[13px] font-black whitespace-nowrap',
                                badge.tone,
                            )}
                        >
                            {badge.label}
                        </span>
                    )}
                    <span className="text-2xl font-black whitespace-nowrap text-[#FFD400]">
                        {number}
                    </span>
                </div>
            </header>

            <div className="grid lg:min-h-103 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
                <SlipSide result={result} />

                {/* Closer together when Undo payment is there, so it fits the screen. */}
                <div
                    className={cn(
                        'flex min-w-0 flex-col border-t-2 border-dashed border-slate-300 bg-slate-50 px-5 sm:px-7 lg:border-t-0 lg:border-l-2',
                        result.can_undo
                            ? 'gap-2.5 py-4 [&_dl>div]:min-h-8.5 [&_dl>div]:py-1'
                            : 'gap-3 py-5',
                    )}
                >
                    {result.can_mark_paid ? (
                        <PaymentForm
                            result={result}
                            number={number}
                            buyer={buyer}
                        />
                    ) : alreadyPaid ? (
                        <PaidSide result={result} />
                    ) : (
                        <div data-test="cannot-accept">
                            <div className="flex items-center gap-4">
                                <span className="flex size-13.5 shrink-0 items-center justify-center rounded-full bg-linear-to-br from-rose-400 to-rose-600 text-white">
                                    <Ban size={26} />
                                </span>
                                <p className="text-lg font-black text-slate-900">
                                    Cannot be accepted
                                </p>
                            </div>
                            <p className="mt-4 rounded-[14px] bg-red-100 px-4 py-3 text-sm leading-6 font-bold text-red-800">
                                {result.refusal}
                            </p>
                        </div>
                    )}

                    {result.can_undo && (
                        <UndoPayment
                            url={
                                result.kind === 'order'
                                    ? CashierController.undoOrderPayment(
                                          result.order.id,
                                      ).url
                                    : CashierController.undoPreorderPayment(
                                          result.slip.slip_id,
                                      ).url
                            }
                            number={number}
                            buyer={buyer}
                            isOrder={result.kind === 'order'}
                        />
                    )}
                </div>
            </div>
        </section>
    );
}

/**
 * The left side, like the issuance slip: the buyer, when it was placed and
 * how long it has waited, the items and the total.
 */
function SlipSide({ result }: { result: CashierResult }) {
    const slip = result.slip;
    const status =
        result.kind === 'order' ? result.order.status : result.slip.status;
    const awaiting = status === 'placed' || status === 'waiting_payment';
    // Once paid, only what was paid for: what had sold out was not charged.
    const pieces = slip.items.reduce(
        (sum, line) => sum + line.quantity - (line.short ?? 0),
        0,
    );
    const amountDue = result.can_mark_paid
        ? (result.to_collect_centavos ?? 0)
        : null;
    const notCharged =
        amountDue !== null && amountDue < slip.total_centavos
            ? slip.total_centavos - amountDue
            : 0;
    const payBy = result.kind === 'preorder' ? result.slip.closed_on : null;

    return (
        <div className="flex min-w-0 flex-col px-5 py-5.5 sm:px-7">
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
                <div className="flex min-w-0 items-center gap-3.5">
                    <BuyerCircle name={slip.student_name} />
                    <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-1.5 text-[17px] leading-snug font-black text-slate-900">
                            {slip.student_name}
                            {slip.is_staff && <StaffTag />}
                        </p>
                        <p className="text-[13px] text-slate-500">
                            {[slip.student_id, slip.section]
                                .filter(Boolean)
                                .join(' · ') ||
                                (result.kind === 'order'
                                    ? 'Order'
                                    : 'Preorder')}
                        </p>
                    </div>
                </div>
                <dl className="flex flex-wrap gap-x-6 gap-y-2">
                    <Fact label="Placed">{formatDateOrdered(slip.date)}</Fact>
                    {awaiting && slip.date !== null && (
                        <Fact label="Waiting" tone="text-amber-700">
                            {daysWaiting(slip.date)}
                        </Fact>
                    )}
                    {awaiting && payBy && (
                        <Fact label="Pay by">{formatDateOrdered(payBy)}</Fact>
                    )}
                    <Fact label="Pieces">{pieces}</Fact>
                </dl>
            </div>

            <div className="mt-4 overflow-x-auto border-t border-dashed border-slate-300">
                <table className="w-full min-w-105 text-sm">
                    <thead>
                        <tr className="text-[11px] tracking-wider text-slate-500">
                            <th className="pt-3 pb-2 text-left font-bold">
                                ITEM
                            </th>
                            <th className="w-15 pt-3 pb-2 text-center font-bold">
                                QTY
                            </th>
                            <th className="w-30 pt-3 pb-2 text-right font-bold">
                                UNIT PRICE
                            </th>
                            <th className="w-30 pt-3 pb-2 text-right font-bold">
                                AMOUNT
                            </th>
                        </tr>
                    </thead>
                    <tbody>
                        {slip.items.length === 0 && (
                            <tr className="border-t border-slate-100">
                                <td colSpan={4} className="py-3 text-slate-500">
                                    No items to pay for.
                                </td>
                            </tr>
                        )}
                        {slip.items.map((line, index) => (
                            <tr
                                key={`${line.item}-${index}`}
                                className="border-t border-slate-100"
                            >
                                <td className="py-3 pr-3 font-extrabold text-slate-900">
                                    {line.item}
                                    {(line.short ?? 0) > 0 && (
                                        <span
                                            data-test="line-not-charged"
                                            className="block text-[13px] font-bold text-amber-800"
                                        >
                                            Not charged: {line.short} sold out
                                            before payment
                                        </span>
                                    )}
                                </td>
                                <td className="text-center text-slate-600">
                                    {line.quantity - (line.short ?? 0)}
                                </td>
                                <td className="text-right whitespace-nowrap text-slate-600">
                                    {formatPeso(line.unit_price_centavos)}
                                </td>
                                <td className="text-right font-black whitespace-nowrap text-slate-900">
                                    {formatPeso(line.amount_centavos)}
                                </td>
                            </tr>
                        ))}
                        {notCharged > 0 && (
                            <tr className="border-t border-slate-100 text-amber-800">
                                <td colSpan={3} className="py-3 font-bold">
                                    Not left, not charged
                                </td>
                                <td className="text-right font-black whitespace-nowrap">
                                    −{formatPeso(notCharged)}
                                </td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>

            <div className="mt-auto pt-4">
                <div className="flex items-center justify-between gap-4 border-t-2 border-slate-900 pt-3.5">
                    <span className="font-black text-slate-900">Total</span>
                    <span
                        data-test="slip-total"
                        className="text-2xl font-black whitespace-nowrap text-slate-900"
                    >
                        {formatPeso(slip.total_centavos - notCharged)}
                    </span>
                </div>
            </div>
        </div>
    );
}

/** A short fact about the slip, e.g. Placed, Nov 24, 2026. */
function Fact({
    label,
    tone = 'text-slate-900',
    children,
}: {
    label: string;
    tone?: string;
    children: ReactNode;
}) {
    return (
        <div>
            <dt className="text-[13px] text-slate-500">{label}</dt>
            <dd className={cn('text-sm font-black', tone)}>{children}</dd>
        </div>
    );
}

/**
 * The right side once it is paid, as on a receipt: the amount, the OR#, how
 * it was paid, who recorded it and when.
 */
function PaidSide({ result }: { result: CashierResult }) {
    const payment = result.payment;
    const released =
        result.kind === 'order'
            ? result.order.status === 'picked_up'
            : result.slip.status === 'released';
    const note = released
        ? 'The items have been released to the buyer.'
        : result.kind === 'order'
          ? 'The items are reserved for pickup at the PROWARE office.'
          : 'The buyer gets the items once they arrive.';

    return (
        <>
            <div className="flex flex-col items-center text-center">
                <PaidCheck />
                <p
                    role="status"
                    className="mt-2 text-base font-black text-green-700"
                >
                    Payment Successful
                </p>
                <p
                    data-test="paid-amount"
                    className="text-[32px] leading-tight font-black tracking-tight text-slate-900"
                >
                    {formatPeso(
                        payment?.amount_centavos ?? result.slip.total_centavos,
                    )}
                </p>
            </div>

            {payment ? (
                <dl className="text-sm">
                    {/* Payments from before OR#s were typed keep their old receipt number. */}
                    <PaidRow label={payment.or_number ? 'OR#' : 'Receipt'}>
                        <span
                            data-test="recorded-or-number"
                            className="text-[17px]"
                        >
                            {payment.or_number ?? payment.receipt_number ?? '—'}
                        </span>
                    </PaidRow>
                    <PaidRow label="Method">{payment.method_label}</PaidRow>
                    {payment.method === 'cash' ? (
                        <>
                            <PaidRow label="Amount received">
                                {formatPeso(payment.amount_received_centavos)}
                            </PaidRow>
                            <PaidRow label="Change">
                                {formatPeso(payment.change_centavos)}
                            </PaidRow>
                        </>
                    ) : (
                        <PaidRow label="GCash reference number">
                            {payment.gcash_reference ?? '—'}
                        </PaidRow>
                    )}
                    <PaidRow label="Recorded by">
                        {payment.cashier ?? '—'} ·{' '}
                        {formatDateTime(payment.paid_at)}
                    </PaidRow>
                </dl>
            ) : (
                result.refusal && (
                    <p className="rounded-[14px] bg-white px-4 py-3 text-sm leading-6 font-semibold text-slate-700">
                        {result.refusal}
                    </p>
                )
            )}

            <p className="mt-auto rounded-[14px] bg-green-100 px-4 py-2.5 text-center text-sm font-bold text-green-800">
                {note}
            </p>
        </>
    );
}

function PaidRow({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div className="flex min-h-10 items-center justify-between gap-4 border-t border-slate-200 py-1.5">
            <dt className="text-slate-500">{label}</dt>
            <dd className="text-right font-black text-slate-900">{children}</dd>
        </div>
    );
}

/** The boxes to type in on the payment side. */
const FIELD =
    'h-11.5 w-full rounded-[14px] border border-slate-200 bg-white px-4 text-[17px] font-black text-slate-900 transition outline-none placeholder:text-[15px] placeholder:font-normal placeholder:text-slate-400 focus:border-blue-400 focus:ring-4 focus:ring-blue-100';

function PaymentForm({
    result,
    number,
    buyer,
}: {
    result: CashierResult;
    number: string | null;
    buyer: string;
}) {
    const [confirming, setConfirming] = useState(false);
    const form = useForm<{
        method: '' | 'cash' | 'gcash';
        amount_received: string;
        gcash_reference: string;
        or_number: string;
    }>({ method: '', amount_received: '', gcash_reference: '', or_number: '' });
    const amount = result.to_collect_centavos ?? 0;

    // What the cashier entered, checked as it is typed (the server checks it again).
    const received = toCentavos(form.data.amount_received);
    const reference = form.data.gcash_reference.replace(/[\s-]/g, '');
    const cashProblem =
        form.data.method !== 'cash' || form.data.amount_received.trim() === ''
            ? null
            : received === null
              ? 'Enter the amount received as a number with up to 2 decimal places, e.g. 500 or 500.50.'
              : received === 0
                ? 'The amount received must be more than ₱0.00.'
                : received > MAX_RECEIVED_CENTAVOS
                  ? 'The amount received cannot be more than ₱100,000.00.'
                  : received < amount
                    ? `The amount received (${formatPeso(received)}) is less than the amount due (${formatPeso(amount)}).`
                    : null;
    const gcashProblem =
        form.data.method !== 'gcash' || reference === ''
            ? null
            : /^\d{13}$/.test(reference)
              ? null
              : 'The GCash reference number must be exactly 13 digits.';
    // The official receipt's OR#: letters, numbers and dashes (the server checks it was not used before).
    const orNumber = form.data.or_number.trim();
    const orProblem =
        orNumber === '' || /^[A-Z0-9]+(-[A-Z0-9]+)*$/.test(orNumber)
            ? null
            : 'The OR# can have only letters, numbers and dashes, e.g. 0012345 or A-0012345.';
    const orReady = orNumber !== '' && orProblem === null;
    const paymentReady =
        (form.data.method === 'cash' &&
            received !== null &&
            cashProblem === null) ||
        (form.data.method === 'gcash' && /^\d{13}$/.test(reference));
    const ready = paymentReady && orReady;
    const change = received === null ? null : received - amount;
    // Typed and not recorded yet: leaving asks first.
    const unsaved = useUnsavedChanges(
        form.data.method !== '' && !form.processing,
    );

    const markPaid = () => {
        form.transform((data) =>
            data.method === 'cash'
                ? {
                      method: 'cash',
                      amount_received: data.amount_received,
                      or_number: orNumber,
                  }
                : {
                      method: 'gcash',
                      gcash_reference: reference,
                      or_number: orNumber,
                  },
        );
        form.post(
            result.kind === 'order'
                ? CashierController.payOrder(result.order.id).url
                : CashierController.payPreorderSlip(result.slip.slip_id).url,
            {
                preserveScroll: true,
                onFinish: () => setConfirming(false),
            },
        );
    };

    return (
        <>
            {unsaved.prompt}
            <form
                className="flex flex-1 flex-col gap-3"
                onSubmit={(event) => {
                    event.preventDefault();

                    if (ready) {
                        setConfirming(true);
                    }
                }}
            >
                <div className="flex items-end justify-between gap-4">
                    <p className="pb-1 text-[15px] font-black text-slate-700">
                        Amount due
                    </p>
                    <p
                        data-test="amount-to-collect"
                        className="text-[34px] leading-tight font-black tracking-tight whitespace-nowrap text-slate-900"
                    >
                        {formatPeso(amount)}
                    </p>
                </div>
                {result.short.length > 0 && (
                    <p className="rounded-[14px] bg-amber-100 px-4 py-2 text-sm leading-6 font-semibold text-amber-900">
                        Not charged (sold out before payment):{' '}
                        {result.short.join(', ')}.
                    </p>
                )}

                <div>
                    <div
                        role="group"
                        aria-label="Payment method"
                        className="flex rounded-full bg-slate-200/70 p-1"
                    >
                        {(
                            [
                                ['cash', 'Cash', Banknote],
                                ['gcash', 'GCash', Smartphone],
                            ] as const
                        ).map(([value, label, Icon]) => (
                            <button
                                key={value}
                                type="button"
                                onClick={() => {
                                    form.setData('method', value);
                                    form.clearErrors();
                                }}
                                aria-pressed={form.data.method === value}
                                data-test={`method-${value}`}
                                className={cn(
                                    'inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-full text-[15px] font-black transition active:scale-[0.98]',
                                    form.data.method === value
                                        ? 'bg-[#16397f] text-white shadow-[0_6px_14px_-6px_rgba(15,42,99,0.6)]'
                                        : 'text-slate-600 hover:bg-white hover:text-slate-900',
                                )}
                            >
                                <Icon size={18} />
                                {label}
                            </button>
                        ))}
                    </div>
                    <InputError
                        message={form.errors.method}
                        className="mt-1 font-semibold"
                    />
                </div>

                {form.data.method === 'cash' && (
                    <div>
                        <div className="grid grid-cols-[1.5fr_1fr] gap-3.5">
                            <div>
                                <div className="flex min-h-7.5 flex-wrap items-center justify-between gap-x-2 pb-1">
                                    <FieldLabel htmlFor="amount-received">
                                        Amount received
                                    </FieldLabel>
                                    {/* The buyer handed over exactly the amount due: no typing, no change. */}
                                    <button
                                        type="button"
                                        data-test="exact-amount"
                                        onClick={() => {
                                            form.setData(
                                                'amount_received',
                                                (amount / 100).toFixed(2),
                                            );
                                            form.clearErrors('amount_received');
                                        }}
                                        className="rounded-full bg-green-100 px-3 py-1 text-[13px] font-black whitespace-nowrap text-green-800 transition hover:bg-green-200 active:scale-[0.98]"
                                    >
                                        Exact amount
                                    </button>
                                </div>
                                <div className="relative">
                                    <span className="absolute inset-y-0 left-4 flex items-center text-[17px] font-black text-slate-400">
                                        ₱
                                    </span>
                                    <input
                                        id="amount-received"
                                        inputMode="decimal"
                                        autoFocus
                                        autoComplete="off"
                                        value={form.data.amount_received}
                                        onChange={(event) => {
                                            form.setData(
                                                'amount_received',
                                                event.target.value,
                                            );
                                            // A refusal is about what was typed before.
                                            form.clearErrors('amount_received');
                                        }}
                                        maxLength={12}
                                        placeholder={(amount / 100).toFixed(2)}
                                        className={cn(FIELD, 'pl-9')}
                                    />
                                </div>
                            </div>
                            <div className="flex flex-col">
                                <p className="flex min-h-7.5 items-center pb-1 text-sm font-black text-slate-700">
                                    Change
                                </p>
                                <p
                                    data-test="change"
                                    className={cn(
                                        'mt-auto flex h-11.5 items-center overflow-hidden rounded-[14px] px-4 text-lg font-black whitespace-nowrap',
                                        received !== null &&
                                            cashProblem === null
                                            ? 'bg-green-100 text-green-800'
                                            : 'bg-slate-200/60 text-slate-400',
                                    )}
                                >
                                    {received !== null && cashProblem === null
                                        ? formatPeso(change)
                                        : '—'}
                                </p>
                            </div>
                        </div>
                        <InputError
                            message={cashProblem ?? form.errors.amount_received}
                            className="mt-1 font-semibold"
                        />
                    </div>
                )}

                {form.data.method === 'gcash' && (
                    <div>
                        <div className="flex min-h-7.5 flex-wrap items-center justify-between gap-x-2 pb-1">
                            <FieldLabel htmlFor="gcash-reference">
                                GCash reference number
                            </FieldLabel>
                            <p className="text-[13px] text-slate-500">
                                {reference.replace(/\D/g, '').length} of 13
                                digits
                            </p>
                        </div>
                        <input
                            id="gcash-reference"
                            inputMode="numeric"
                            autoFocus
                            autoComplete="off"
                            value={form.data.gcash_reference}
                            onChange={(event) => {
                                form.setData(
                                    'gcash_reference',
                                    event.target.value,
                                );
                                // A refusal is about what was typed before.
                                form.clearErrors('gcash_reference');
                            }}
                            maxLength={17}
                            placeholder="Copy it from the buyer's GCash receipt"
                            className={FIELD}
                        />
                        <InputError
                            message={
                                gcashProblem ?? form.errors.gcash_reference
                            }
                            className="mt-1 font-semibold"
                        />
                    </div>
                )}

                {form.data.method !== '' && (
                    <div>
                        <div className="flex min-h-7.5 flex-wrap items-center justify-between gap-x-2 pb-1">
                            <FieldLabel htmlFor="or-number">OR#</FieldLabel>
                            <p className="text-[13px] text-slate-500">
                                From the official receipt you give the buyer
                            </p>
                        </div>
                        <input
                            id="or-number"
                            data-test="or-number"
                            value={form.data.or_number}
                            onChange={(event) => {
                                form.setData(
                                    'or_number',
                                    event.target.value.toUpperCase(),
                                );
                                // A refusal is about what was typed before.
                                form.clearErrors('or_number');
                            }}
                            maxLength={20}
                            autoComplete="off"
                            placeholder="e.g. 0012345"
                            className={FIELD}
                        />
                        <InputError
                            message={orProblem ?? form.errors.or_number}
                            className="mt-1 font-semibold"
                        />
                    </div>
                )}

                <div className="mt-auto pt-1">
                    <button
                        type="submit"
                        disabled={!ready || form.processing}
                        data-test="mark-paid"
                        className={cn(
                            NAVY_BUTTON,
                            'inline-flex h-12.5 w-full items-center justify-center gap-2 text-base shadow-[0_12px_24px_-12px_rgba(15,42,99,0.8)] disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none disabled:active:scale-100',
                        )}
                    >
                        {form.processing && (
                            <LoaderCircle size={19} className="animate-spin" />
                        )}
                        Mark as Paid
                    </button>
                    <p
                        data-test="mark-paid-note"
                        className="mt-2 text-center text-[13px] font-semibold text-slate-500"
                    >
                        {form.data.method === ''
                            ? 'Choose Cash or GCash first.'
                            : !paymentReady
                              ? form.data.method === 'cash'
                                  ? 'Enter the amount received first.'
                                  : 'Enter the GCash reference number first.'
                              : !orReady
                                ? 'Enter the OR# of the official receipt first.'
                                : result.kind === 'order'
                                  ? 'The items will be reserved for the buyer.'
                                  : 'The preorder can no longer be changed or cancelled.'}
                    </p>
                </div>
            </form>

            <ConfirmDialog
                open={confirming}
                title={`Record the payment for ${number ?? ''}?`}
                description={`${buyer} pays ${formatPeso(amount)} by ${form.data.method === 'cash' ? `cash: ${formatPeso(received)} received, ${formatPeso(change)} change` : `GCash, reference ${reference}`}. ${
                    result.kind === 'order'
                        ? 'The items will be reserved for pickup at the PROWARE office.'
                        : 'The slip will be marked PAID, and the preorder can no longer be changed or cancelled.'
                } OR# ${orNumber}. If it is recorded by mistake, it can be undone today with a reason.`}
                cancelLabel="Cancel"
                confirmLabel="Mark as Paid"
                busy={form.processing}
                onConfirm={markPaid}
                onClose={() => setConfirming(false)}
            />
        </>
    );
}

function FieldLabel({
    htmlFor,
    children,
}: {
    htmlFor: string;
    children: ReactNode;
}) {
    return (
        <label
            htmlFor={htmlFor}
            className="text-sm font-black whitespace-nowrap text-slate-700"
        >
            {children} <span className="text-red-600">*</span>
        </label>
    );
}

/**
 * Undo a payment recorded by mistake (the wrong slip was scanned, or the
 * buyer did not pay): only today and before release. A reason is required;
 * the buyer and the Specialist are told, and it stays on record.
 */
function UndoPayment({
    url,
    number,
    buyer,
    isOrder,
}: {
    url: string;
    number: string | null;
    buyer: string;
    isOrder: boolean;
}) {
    const [open, setOpen] = useState(false);
    const form = useForm({ reason: '' });
    const ready = form.data.reason.trim().length >= 5;

    const close = () => {
        setOpen(false);
        form.reset();
        form.clearErrors();
    };
    // Closing with a written reason asks first.
    const unsaved = useUnsavedChanges(
        open && form.data.reason.trim() !== '' && !form.processing,
    );

    return (
        <>
            <div className="flex items-center justify-between gap-4">
                <p className="text-[13px] leading-tight font-semibold text-slate-500">
                    Recorded by mistake? It can be undone today, before{' '}
                    {isOrder ? 'release' : 'the items arrive'}.
                </p>
                <button
                    type="button"
                    onClick={() => setOpen(true)}
                    data-test="undo-payment"
                    className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-full border border-red-300 bg-red-50 px-4 text-sm font-black text-red-700 transition hover:bg-red-100 active:scale-[0.98]"
                >
                    <Undo2 size={17} />
                    Undo payment
                </button>
            </div>

            <Dialog
                open={open}
                onOpenChange={(isOpen) => !isOpen && confirmLeave(close)}
            >
                <DialogContent className="flex max-h-[90vh] flex-col gap-0 overflow-hidden rounded-3xl border-slate-200 p-0 sm:max-w-md [&>button:last-child]:hidden">
                    <form
                        onSubmit={(event) => {
                            event.preventDefault();
                            form.post(url, {
                                preserveScroll: true,
                                onSuccess: close,
                            });
                        }}
                        className="flex min-h-0 flex-col"
                    >
                        {unsaved.prompt}
                        <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-6 py-5">
                            <div className="flex items-start gap-3">
                                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-red-100 text-red-700">
                                    <Undo2 size={22} />
                                </span>
                                <div>
                                    <DialogTitle className="text-lg font-black text-slate-900">
                                        Undo the payment for {number}?
                                    </DialogTitle>
                                    <DialogDescription className="text-sm text-slate-500">
                                        {isOrder
                                            ? `The payment will be marked voided, the order goes back to waiting for payment, and its reserved items are for sale again. ${buyer} and the Specialist are notified.`
                                            : `The payment will be marked voided and the slip goes back to waiting for payment. ${buyer} and the Specialist are notified.`}
                                    </DialogDescription>
                                </div>
                            </div>
                            <DialogClose className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-400 transition hover:bg-slate-100 hover:text-slate-700">
                                <X size={20} />
                                <span className="sr-only">Close</span>
                            </DialogClose>
                        </div>

                        <div className="space-y-2 px-6 py-5">
                            <label
                                htmlFor="undo-reason"
                                className="text-sm font-black text-slate-700"
                            >
                                Reason
                            </label>
                            <textarea
                                id="undo-reason"
                                value={form.data.reason}
                                onChange={(event) =>
                                    form.setData('reason', event.target.value)
                                }
                                maxLength={200}
                                rows={3}
                                placeholder="e.g. Scanned the wrong slip."
                                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-800 shadow-sm outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
                            />
                            <p className="text-xs text-slate-500">
                                At least 5 characters. Kept on record with the
                                payment.
                            </p>
                            <InputError
                                message={form.errors.reason}
                                className="font-semibold"
                            />
                        </div>

                        <div className="flex justify-end gap-3 border-t border-slate-100 px-6 py-4">
                            <DialogClose className="rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-black text-slate-700 transition hover:bg-slate-50">
                                Keep payment
                            </DialogClose>
                            <button
                                type="submit"
                                disabled={form.processing || !ready}
                                data-test="confirm-undo-payment"
                                className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-5 py-3 text-sm font-black text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                                {form.processing && (
                                    <LoaderCircle
                                        size={17}
                                        className="animate-spin"
                                    />
                                )}
                                Undo payment
                            </button>
                        </div>
                    </form>
                </DialogContent>
            </Dialog>
        </>
    );
}

function NotFound({ code }: { code: string }) {
    return (
        <section
            data-test="slip-not-found"
            className={cn(SOFT_BOX, 'flex items-center gap-4 px-7 py-5.5')}
        >
            <span className="flex size-13.5 shrink-0 items-center justify-center rounded-full bg-linear-to-br from-rose-400 to-rose-600 text-white">
                <SearchX size={24} />
            </span>
            <div>
                <p className="font-black text-red-700">Slip not found</p>
                <p className="text-sm text-slate-500">
                    No PROWARE slip matches &ldquo;{code}&rdquo;. Check the
                    number or scan the QR code again.
                </p>
            </div>
        </section>
    );
}
