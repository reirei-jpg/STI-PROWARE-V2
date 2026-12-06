import { Head, useForm } from '@inertiajs/react';
import {
    Ban,
    Banknote,
    LoaderCircle,
    ReceiptText,
    ScanLine,
    SearchX,
    Smartphone,
    Undo2,
    X,
} from 'lucide-react';
import { useState } from 'react';
import CashierController from '@/actions/App/Http/Controllers/CashierController';
import ConfirmDialog from '@/components/confirm-dialog';
import InputError from '@/components/input-error';
import PageHeader from '@/components/page-header';
import SlipScanBox from '@/components/slip-scan-box';
import StaffTag from '@/components/staff-tag';
import {
    Dialog,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { useInitials } from '@/hooks/use-initials';
import { useUnsavedChanges } from '@/hooks/use-unsaved-changes';
import { confirmLeave } from '@/lib/back-guard';
import { todayIso } from '@/lib/dates';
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
        label: 'Awaiting Payment',
        tone: 'bg-amber-100 text-amber-800',
    },
    'order:paid': {
        label: 'Ready to Release',
        tone: 'bg-blue-100 text-blue-700',
    },
    'order:picked_up': {
        label: 'Released',
        tone: 'bg-emerald-100 text-emerald-700',
    },
    'order:cancelled': {
        label: 'Cancelled',
        tone: 'bg-red-100 text-red-700',
    },
    'preorder:waiting_payment': {
        label: 'Awaiting Payment',
        tone: 'bg-amber-100 text-amber-800',
    },
    'preorder:paid': { label: 'Paid', tone: 'bg-blue-100 text-blue-700' },
    'preorder:released': {
        label: 'Released',
        tone: 'bg-emerald-100 text-emerald-700',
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
 * Record Payment (panel revision, 20 Nov 2026; new look 6 Dec 2026 from the
 * approved picture): scan the QR on the buyer's issuance slip or preorder
 * slip (or type its number). One box opens: the slip on the left (number,
 * buyer, items) and the payment on the right: the amount due, Cash (amount
 * received, the change is shown) or GCash (its 13-digit reference number),
 * the OR# of the official receipt, and Mark as Paid. For an order, only what
 * is still left is charged (first to pay, first served). Once paid, the right
 * side shows how it was paid; a payment recorded by mistake can be undone the
 * same day, before release, with a reason. Today's payments are in Payment
 * History.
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

            <div className="space-y-5">
                <PageHeader
                    title="Record Payment"
                    description="Scan the buyer's slip, take the payment, and type the OR# of the official receipt."
                />

                <SlipScanBox
                    key={code}
                    compact
                    openUrl={CashierController.record().url}
                    openLabel="Open"
                    title="Record a payment"
                    placeholder="Scan a slip or type its number"
                />

                {result !== null ? (
                    <Payment key={code} result={result} />
                ) : code !== '' ? (
                    <NotFound code={code} />
                ) : (
                    <NothingOpen />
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
    const alreadyPaid =
        result.kind === 'order'
            ? result.order.status === 'paid' ||
              result.order.status === 'picked_up'
            : result.slip.status === 'paid' ||
              result.slip.status === 'released';

    return (
        <section
            data-test="cashier-slip"
            className="grid overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]"
        >
            <SlipSide result={result} />

            <div className="space-y-4 p-5">
                {result.can_mark_paid ? (
                    <PaymentForm
                        result={result}
                        number={number}
                        buyer={buyer}
                    />
                ) : alreadyPaid ? (
                    <PaidSide result={result} />
                ) : (
                    <div
                        data-test="cannot-accept"
                        className="flex items-start justify-between gap-4 rounded-2xl bg-red-50 px-4 py-3"
                    >
                        <div>
                            <p className="text-xs font-black tracking-wide text-red-700 uppercase">
                                Cannot be accepted
                            </p>
                            <p className="mt-1 text-sm leading-6 font-semibold text-red-900">
                                {result.refusal}
                            </p>
                        </div>
                        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-red-100 text-red-700">
                            <Ban size={20} />
                        </span>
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
        </section>
    );
}

/**
 * The left side: the slip number with its Order or Preorder tag and its
 * status, the buyer, when it was placed and how long it has waited (or
 * when it was paid), and the items with the total.
 */
function SlipSide({ result }: { result: CashierResult }) {
    const getInitials = useInitials();
    const slip = result.slip;
    const status =
        result.kind === 'order' ? result.order.status : result.slip.status;
    const badge = statusBadges[`${result.kind}:${status}`];
    const awaiting = status === 'placed' || status === 'waiting_payment';
    const waitingDays =
        slip.date === null
            ? null
            : Math.max(
                  0,
                  Math.round(
                      (Date.parse(todayIso()) - Date.parse(slip.date)) /
                          86_400_000,
                  ),
              );
    const pieces = slip.items.reduce((sum, line) => sum + line.quantity, 0);
    const amountDue = result.can_mark_paid
        ? (result.to_collect_centavos ?? 0)
        : null;
    const notCharged =
        amountDue !== null && amountDue < slip.total_centavos
            ? slip.total_centavos - amountDue
            : 0;
    const payBy = result.kind === 'preorder' ? result.slip.closed_on : null;

    return (
        <div className="border-b border-slate-100 p-5 lg:border-r lg:border-b-0">
            <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-2xl font-black text-blue-700">
                    {slip.number}
                </span>
                <span
                    className={cn(
                        'rounded-full px-2.5 py-0.5 text-xs font-black',
                        result.kind === 'order'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-blue-100 text-blue-700',
                    )}
                >
                    {result.kind === 'order' ? 'Order' : 'Preorder'}
                </span>
                {badge && (
                    <span
                        data-test="slip-status"
                        className={cn(
                            'ml-auto rounded-full px-3 py-1 text-xs font-black whitespace-nowrap',
                            badge.tone,
                        )}
                    >
                        {badge.label}
                    </span>
                )}
            </div>

            <div className="mt-4 flex items-center gap-3">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-blue-100 font-black text-blue-700">
                    {getInitials(slip.student_name)}
                </span>
                <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-1.5 font-black text-slate-900">
                        {slip.student_name}
                        {slip.is_staff && <StaffTag />}
                    </p>
                    <p className="text-sm text-slate-500">
                        {[slip.student_id, slip.section]
                            .filter(Boolean)
                            .join(' · ') || '—'}
                    </p>
                </div>
            </div>

            <dl className="mt-4 flex flex-wrap gap-x-7 gap-y-2 text-sm">
                <div>
                    <dt className="text-slate-500">Placed</dt>
                    <dd className="font-black text-slate-900">
                        {formatDateOrdered(slip.date)}
                    </dd>
                </div>
                {awaiting && waitingDays !== null && (
                    <div>
                        <dt className="text-slate-500">Waiting</dt>
                        <dd className="font-black text-amber-700">
                            {waitingDays === 0
                                ? 'Today'
                                : `${waitingDays} ${waitingDays === 1 ? 'day' : 'days'}`}
                        </dd>
                    </div>
                )}
                {awaiting && payBy && (
                    <div>
                        <dt className="text-slate-500">Pay by</dt>
                        <dd className="font-black text-slate-900">
                            {formatDateOrdered(payBy)}
                        </dd>
                    </div>
                )}
                {!awaiting && result.payment && (
                    <div>
                        <dt className="text-slate-500">Paid</dt>
                        <dd className="font-black text-slate-900">
                            {formatDateTime(result.payment.paid_at)}
                        </dd>
                    </div>
                )}
                <div>
                    <dt className="text-slate-500">Pieces</dt>
                    <dd className="font-black text-slate-900">{pieces}</dd>
                </div>
            </dl>

            <div className="mt-4 overflow-hidden rounded-2xl border border-slate-100">
                <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-left text-xs font-black tracking-wide text-slate-500 uppercase">
                        <tr>
                            <th className="px-4 py-2.5">Item</th>
                            <th className="px-4 py-2.5 text-right">Qty</th>
                            <th className="px-4 py-2.5 text-right">Price</th>
                            <th className="px-4 py-2.5 text-right">Total</th>
                        </tr>
                    </thead>
                    <tbody>
                        {slip.items.length === 0 && (
                            <tr className="border-t border-slate-100">
                                <td
                                    colSpan={4}
                                    className="px-4 py-3 text-slate-500"
                                >
                                    No items to pay for.
                                </td>
                            </tr>
                        )}
                        {slip.items.map((line, index) => (
                            <tr
                                key={`${line.item}-${index}`}
                                className="border-t border-slate-100"
                            >
                                <td className="px-4 py-2.5 font-bold text-slate-900">
                                    {line.item}
                                </td>
                                <td className="px-4 py-2.5 text-right text-slate-700">
                                    {line.quantity}
                                </td>
                                <td className="px-4 py-2.5 text-right whitespace-nowrap text-slate-700">
                                    {formatPeso(line.unit_price_centavos)}
                                </td>
                                <td className="px-4 py-2.5 text-right font-black whitespace-nowrap text-slate-900">
                                    {formatPeso(line.amount_centavos)}
                                </td>
                            </tr>
                        ))}
                        {notCharged > 0 && (
                            <tr className="border-t border-slate-100 text-amber-800">
                                <td colSpan={3} className="px-4 py-2.5">
                                    Not left, not charged
                                </td>
                                <td className="px-4 py-2.5 text-right font-black whitespace-nowrap">
                                    −{formatPeso(notCharged)}
                                </td>
                            </tr>
                        )}
                        <tr className="border-t border-slate-100 bg-slate-50 font-black text-slate-900">
                            <td colSpan={3} className="px-4 py-2.5">
                                Total
                            </td>
                            <td
                                data-test="slip-total"
                                className="px-4 py-2.5 text-right whitespace-nowrap"
                            >
                                {formatPeso(slip.total_centavos - notCharged)}
                            </td>
                        </tr>
                    </tbody>
                </table>
            </div>
        </div>
    );
}

/**
 * The right side once it is paid: the amount, the OR#, how it was paid
 * and who recorded it when.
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
          ? 'The items are reserved. The buyer picks them up at the PROWARE office.'
          : 'The preorder can no longer be changed or cancelled. The buyer gets the items once they arrive.';

    return (
        <>
            <div className="flex items-center justify-between gap-4 rounded-2xl bg-emerald-50 px-4 py-3">
                <div>
                    <p className="text-xs font-black tracking-wide text-emerald-700 uppercase">
                        Paid
                    </p>
                    <p
                        data-test="paid-amount"
                        className="text-3xl font-black tracking-tight text-slate-900"
                    >
                        {formatPeso(
                            payment?.amount_centavos ??
                                result.slip.total_centavos,
                        )}
                    </p>
                </div>
                <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                    <ReceiptText size={20} />
                </span>
            </div>

            {payment ? (
                <dl className="divide-y divide-slate-100 rounded-2xl border border-slate-100 text-sm">
                    <div className="flex items-center justify-between gap-4 px-4 py-2.5">
                        {/* Payments from before OR#s were typed keep their old receipt number. */}
                        <dt className="text-slate-500">
                            {payment.or_number ? 'OR#' : 'Receipt'}
                        </dt>
                        <dd
                            data-test="recorded-or-number"
                            className="font-mono font-black tracking-wider text-slate-900"
                        >
                            {payment.or_number ?? payment.receipt_number ?? '—'}
                        </dd>
                    </div>
                    <div className="flex items-center justify-between gap-4 px-4 py-2.5">
                        <dt className="text-slate-500">Method</dt>
                        <dd className="text-right font-black text-slate-900">
                            {payment.method === 'cash'
                                ? `Cash · ${formatPeso(payment.amount_received_centavos)} received, ${formatPeso(payment.change_centavos)} change`
                                : `GCash · reference ${payment.gcash_reference ?? '—'}`}
                        </dd>
                    </div>
                    <div className="flex items-center justify-between gap-4 px-4 py-2.5">
                        <dt className="text-slate-500">Recorded by</dt>
                        <dd className="text-right font-black text-slate-900">
                            {payment.cashier ?? '—'} ·{' '}
                            {formatDateTime(payment.paid_at)}
                        </dd>
                    </div>
                </dl>
            ) : (
                result.refusal && (
                    <p className="rounded-xl bg-slate-50 px-3 py-2 text-sm leading-6 font-semibold text-slate-700">
                        {result.refusal}
                    </p>
                )
            )}

            <p className="text-sm text-slate-600">{note}</p>
        </>
    );
}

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
                className="space-y-4"
                onSubmit={(event) => {
                    event.preventDefault();

                    if (ready) {
                        setConfirming(true);
                    }
                }}
            >
                <div className="flex items-center justify-between gap-4 rounded-2xl bg-amber-50 px-4 py-3">
                    <div>
                        <p className="text-xs font-black tracking-wide text-amber-700 uppercase">
                            Amount Due
                        </p>
                        <p
                            data-test="amount-to-collect"
                            className="text-3xl font-black tracking-tight text-slate-900"
                        >
                            {formatPeso(amount)}
                        </p>
                    </div>
                    <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
                        <Banknote size={20} />
                    </span>
                </div>
                {result.short.length > 0 && (
                    <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm leading-6 font-semibold text-amber-900">
                        Not charged (sold out before payment):{' '}
                        {result.short.join(', ')}.
                    </p>
                )}

                <fieldset>
                    <legend className="text-sm font-black text-slate-700">
                        Payment method <span className="text-red-600">*</span>
                    </legend>
                    <div className="mt-2 grid grid-cols-2 gap-2">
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
                                    'inline-flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-black transition',
                                    form.data.method === value
                                        ? 'border-blue-600 bg-blue-600 text-white'
                                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50',
                                )}
                            >
                                <Icon size={17} />
                                {label}
                            </button>
                        ))}
                    </div>
                    <InputError
                        message={form.errors.method}
                        className="mt-1 font-semibold"
                    />
                </fieldset>

                {form.data.method === 'cash' && (
                    <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <label
                                htmlFor="amount-received"
                                className="text-sm font-black text-slate-700"
                            >
                                Amount received{' '}
                                <span className="text-red-600">*</span>
                            </label>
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
                                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-sm font-black text-emerald-800 transition hover:bg-emerald-100"
                            >
                                <Banknote size={15} />
                                Exact amount · {formatPeso(amount)}
                            </button>
                        </div>
                        <div className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 shadow-sm focus-within:border-blue-400 focus-within:ring-2 focus-within:ring-blue-100">
                            <span className="font-black text-slate-500">₱</span>
                            <input
                                id="amount-received"
                                inputMode="decimal"
                                autoFocus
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
                                className="h-11 w-full bg-transparent text-lg font-black text-slate-900 outline-none placeholder:font-semibold placeholder:text-slate-300"
                            />
                        </div>
                        <InputError
                            message={cashProblem ?? form.errors.amount_received}
                            className="font-semibold"
                        />
                        {received !== null && cashProblem === null && (
                            <p className="flex items-center justify-between rounded-xl bg-emerald-50 px-3 py-2 text-sm font-black text-emerald-800">
                                Change
                                <span data-test="change" className="text-lg">
                                    {formatPeso(change)}
                                </span>
                            </p>
                        )}
                    </div>
                )}

                {form.data.method === 'gcash' && (
                    <div className="space-y-1.5">
                        <label
                            htmlFor="gcash-reference"
                            className="text-sm font-black text-slate-700"
                        >
                            GCash reference number{' '}
                            <span className="text-red-600">*</span>
                        </label>
                        <input
                            id="gcash-reference"
                            inputMode="numeric"
                            autoFocus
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
                            placeholder="13 digits, e.g. 1004 123 456789"
                            className="h-11 w-full rounded-xl border border-slate-200 px-3 font-mono text-base font-bold tracking-wider text-slate-900 shadow-sm outline-none placeholder:font-sans placeholder:text-sm placeholder:font-normal placeholder:tracking-normal placeholder:text-slate-400 focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
                        />
                        <p className="text-xs text-slate-500">
                            {reference.replace(/\D/g, '').length} of 13 digits.
                            Copy it from the buyer's GCash receipt.
                        </p>
                        <InputError
                            message={
                                gcashProblem ?? form.errors.gcash_reference
                            }
                            className="font-semibold"
                        />
                    </div>
                )}

                {form.data.method !== '' && (
                    <div className="space-y-1.5">
                        <label
                            htmlFor="or-number"
                            className="text-sm font-black text-slate-700"
                        >
                            OR# <span className="text-red-600">*</span>
                        </label>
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
                            className="h-11 w-full rounded-xl border border-slate-200 px-3 font-mono text-base font-bold tracking-wider text-slate-900 shadow-sm outline-none placeholder:font-sans placeholder:text-sm placeholder:font-normal placeholder:tracking-normal placeholder:text-slate-400 focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
                        />
                        <p className="text-xs text-slate-500">
                            The number on the official receipt you give the
                            buyer.
                        </p>
                        <InputError
                            message={orProblem ?? form.errors.or_number}
                            className="font-semibold"
                        />
                    </div>
                )}

                <button
                    type="submit"
                    disabled={!ready || form.processing}
                    data-test="mark-paid"
                    className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[#0D6EFD] px-4 py-3.5 text-base font-black text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                    {form.processing ? (
                        <LoaderCircle size={18} className="animate-spin" />
                    ) : (
                        <Banknote size={18} />
                    )}
                    Mark as Paid
                </button>
                <p className="text-center text-xs font-semibold text-slate-500">
                    {form.data.method === ''
                        ? 'Choose the payment method first.'
                        : !orReady
                          ? 'Enter the OR# of the official receipt first.'
                          : `${result.kind === 'order' ? 'The items will be reserved for the buyer.' : 'The preorder can no longer be changed or cancelled.'}`}
                </p>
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
            <button
                type="button"
                onClick={() => setOpen(true)}
                data-test="undo-payment"
                className="inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-red-300 bg-red-50 px-4 py-3 text-sm font-black text-red-700 shadow-sm transition hover:bg-red-100"
            >
                <Undo2 size={17} />
                Undo payment
            </button>
            <p className="text-center text-xs font-semibold text-slate-500">
                Recorded by mistake? It can be undone today, before{' '}
                {isOrder ? 'release' : 'the items arrive'}.
            </p>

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

/** Nothing scanned yet. */
function NothingOpen() {
    return (
        <section
            data-test="nothing-open"
            className="flex items-center gap-4 rounded-3xl border border-slate-200 bg-white px-6 py-5 shadow-sm"
        >
            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-blue-100 text-blue-700">
                <ScanLine size={20} />
            </span>
            <div>
                <p className="font-black text-slate-900">No slip opened</p>
                <p className="text-sm text-slate-500">
                    Scan the QR code on the buyer's slip or type its number,
                    e.g. PW-0042 or PR-0003.
                </p>
            </div>
        </section>
    );
}

function NotFound({ code }: { code: string }) {
    return (
        <section
            data-test="slip-not-found"
            className="flex items-center gap-4 rounded-3xl border border-slate-200 bg-white px-6 py-5 shadow-sm"
        >
            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-red-100 text-red-700">
                <SearchX size={20} />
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
