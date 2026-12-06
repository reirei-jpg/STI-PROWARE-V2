import { router } from '@inertiajs/react';
import { LoaderCircle, Printer, ShoppingBag } from 'lucide-react';
import type { ReactNode } from 'react';
import { useState } from 'react';
import OrderController from '@/actions/App/Http/Controllers/OrderController';
import ConfirmDialog from '@/components/confirm-dialog';
import { orderCardLabels, OrderStatusBadge } from '@/components/order-items';
import StaffTag from '@/components/staff-tag';
import {
    secondaryButtonClassName,
    StockDialogFooter,
    StockDialogTop,
    stockDialogClassName,
} from '@/components/stock-dialog';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/dialog';
import { formatDateOrdered, formatDateTime, formatPeso } from '@/lib/format';
import { formatUnits } from '@/lib/units';
import { cn } from '@/lib/utils';
import type { SpecialistOrderRow } from '@/types';

/**
 * One order on the Specialist's Orders page, opened with View (new look,
 * 6 Dec 2026, in the shared pop-up look): the order number with its status
 * and the buyer, 4 key facts (Total, Placed, Paid with the OR#, Released or
 * Cancelled), every item with its price, and at the bottom Print Slip and
 * Release once the buyer has paid (the items leave the shelf only then, as
 * many as are left; a release is final). Only the buyer can cancel an order.
 */
export default function OrderDetailsDialog({
    order,
    onClose,
    onActed,
}: {
    order: SpecialistOrderRow | null;
    onClose: () => void;
    /** After a step worked, e.g. to keep showing the order once it moved cards. */
    onActed?: (orderId: number) => void;
}) {
    const [busy, setBusy] = useState(false);
    const [confirmingRelease, setConfirmingRelease] = useState(false);

    const release = () => {
        const orderId = order?.id;

        if (orderId === undefined) {
            return;
        }

        setBusy(true);
        router.post(
            OrderController.release(orderId).url,
            {},
            {
                preserveScroll: true,
                onSuccess: () => onActed?.(orderId),
                onFinish: () => {
                    setBusy(false);
                    setConfirmingRelease(false);
                },
            },
        );
    };

    const pieces =
        order?.items.reduce(
            (sum, item) => sum + item.quantity * item.pieces_per_unit,
            0,
        ) ?? 0;

    return (
        <Dialog
            open={order !== null}
            onOpenChange={(open) => !open && onClose()}
        >
            <DialogContent className={stockDialogClassName}>
                {order && (
                    <>
                        <StockDialogTop
                            icon={ShoppingBag}
                            label="Order"
                            title={order.number ?? 'Order'}
                            badge={
                                <OrderStatusBadge
                                    order={order}
                                    label={
                                        order.expired
                                            ? 'Expired'
                                            : orderCardLabels[order.status]
                                    }
                                />
                            }
                            subtitle={
                                <>
                                    {order.student_name}
                                    {order.is_staff && (
                                        <>
                                            {' '}
                                            <StaffTag />
                                        </>
                                    )}
                                    {[
                                        order.student_id,
                                        order.student_section,
                                        formatUnits(pieces, 'Piece'),
                                    ]
                                        .filter(Boolean)
                                        .map((part) => ` · ${part}`)
                                        .join('')}
                                </>
                            }
                        />

                        <div className="min-h-0 overflow-y-auto">
                            <dl className="grid grid-cols-2 border-b border-slate-100 bg-slate-50/60 sm:grid-cols-4 sm:divide-x sm:divide-slate-100">
                                <Fact label="Total">
                                    {formatPeso(order.total_centavos)}
                                </Fact>
                                <Fact
                                    label="Placed"
                                    note={timeOf(order.placed_at)}
                                >
                                    {formatDateOrdered(order.placed_at)}
                                </Fact>
                                <Fact
                                    label="Paid"
                                    // "Cash · OR# 0012345"; an old receipt by its number alone, to fit.
                                    note={[
                                        order.payment_method,
                                        order.payment_reference?.replace(
                                            /^Receipt /,
                                            '',
                                        ),
                                    ]
                                        .filter(Boolean)
                                        .join(' · ')}
                                >
                                    {order.paid_at ? (
                                        formatDateOrdered(order.paid_at)
                                    ) : (
                                        <span className="text-amber-700">
                                            Not yet
                                        </span>
                                    )}
                                </Fact>
                                {order.status === 'cancelled' ? (
                                    <Fact
                                        label={
                                            order.expired
                                                ? 'Expired'
                                                : 'Cancelled'
                                        }
                                        note={
                                            order.expired
                                                ? null
                                                : timeOf(order.cancelled_at)
                                        }
                                    >
                                        <span className="text-red-600">
                                            {formatDateOrdered(
                                                order.expired
                                                    ? order.pick_up_by
                                                    : order.cancelled_at,
                                            )}
                                        </span>
                                    </Fact>
                                ) : (
                                    <Fact
                                        label="Released"
                                        note={
                                            order.picked_up_at
                                                ? `${timeOf(order.picked_up_at)}${order.handled_by ? ` · by ${order.handled_by}` : ''}`
                                                : null
                                        }
                                    >
                                        {order.picked_up_at ? (
                                            formatDateOrdered(
                                                order.picked_up_at,
                                            )
                                        ) : (
                                            <span className="text-amber-700">
                                                Not yet
                                            </span>
                                        )}
                                    </Fact>
                                )}
                            </dl>

                            <h3 className="px-6 pt-3 pb-2 text-xs font-black tracking-wide text-slate-500 uppercase">
                                Items
                            </h3>
                            <table className="w-full text-sm">
                                <thead className="bg-slate-50">
                                    <tr>
                                        <Heading>Item</Heading>
                                        <Heading>Variant</Heading>
                                        <Heading right>Qty</Heading>
                                        <Heading right>Price</Heading>
                                        <Heading right>Amount</Heading>
                                    </tr>
                                </thead>
                                <tbody>
                                    {order.items.map((item) => (
                                        <tr
                                            key={item.id}
                                            className="border-t border-slate-100 align-top"
                                        >
                                            <td className="py-2.5 pr-3 pl-6">
                                                <p className="font-bold text-slate-900">
                                                    {item.product_name}
                                                </p>
                                                {item.set_name && (
                                                    <p className="text-xs font-bold text-blue-700">
                                                        Part of {item.set_name}
                                                    </p>
                                                )}
                                                {item.quantity_short > 0 && (
                                                    <p className="text-xs font-bold text-red-600">
                                                        {formatUnits(
                                                            item.quantity_short,
                                                            item.unit_name,
                                                        )}{' '}
                                                        short: sold to buyers
                                                        who paid first
                                                    </p>
                                                )}
                                            </td>
                                            <td className="px-3 py-2.5 text-slate-700">
                                                {item.variant_label ?? '—'}
                                            </td>
                                            <td className="px-3 py-2.5 text-right whitespace-nowrap text-slate-800">
                                                {item.pieces_per_unit > 1
                                                    ? `${formatUnits(item.quantity, item.unit_name)} (${formatUnits(item.quantity * item.pieces_per_unit, 'Piece')})`
                                                    : formatUnits(
                                                          item.quantity,
                                                          'Piece',
                                                      )}
                                            </td>
                                            <td className="px-3 py-2.5 text-right whitespace-nowrap text-slate-700">
                                                {formatPeso(
                                                    item.unit_price_centavos,
                                                )}
                                            </td>
                                            <td className="py-2.5 pr-6 pl-3 text-right font-bold whitespace-nowrap text-slate-900">
                                                {formatPeso(
                                                    item.line_total_centavos,
                                                )}
                                            </td>
                                        </tr>
                                    ))}
                                    {order.items.length > 1 && (
                                        <tr className="border-t border-slate-200 bg-slate-50 font-black text-slate-900">
                                            <td className="py-2.5 pr-3 pl-6">
                                                Total
                                            </td>
                                            <td />
                                            <td className="px-3 py-2.5 text-right whitespace-nowrap">
                                                {formatUnits(pieces, 'Piece')}
                                            </td>
                                            <td />
                                            <td className="py-2.5 pr-6 pl-3 text-right whitespace-nowrap">
                                                {formatPeso(
                                                    order.total_centavos,
                                                )}
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>

                        <StockDialogFooter info={footerNote(order)}>
                            <DialogClose className={secondaryButtonClassName}>
                                Close
                            </DialogClose>
                            {order.status !== 'cancelled' && (
                                <a
                                    href={
                                        OrderController.printSlip(order.id).url
                                    }
                                    target="_blank"
                                    rel="noopener"
                                    className={secondaryButtonClassName}
                                >
                                    <Printer size={16} />
                                    Print Slip
                                </a>
                            )}
                            {/* Release only once the cashier marked it paid (panel revision, 20 Nov 2026). */}
                            {order.status === 'paid' && (
                                <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => setConfirmingRelease(true)}
                                    className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-black text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                    {busy && (
                                        <LoaderCircle
                                            size={16}
                                            className="animate-spin"
                                        />
                                    )}
                                    Release the Items
                                </button>
                            )}
                        </StockDialogFooter>

                        <ConfirmReleaseDialog
                            order={confirmingRelease ? order : null}
                            busy={busy}
                            onConfirm={release}
                            onClose={() => setConfirmingRelease(false)}
                        />
                    </>
                )}
            </DialogContent>
        </Dialog>
    );
}

/** What the Specialist does next, or what happened, in one line. */
function footerNote(order: SpecialistOrderRow): ReactNode {
    switch (order.status) {
        case 'paid':
            return 'Hand over the items, then select Release.';
        case 'placed':
            return 'Awaiting payment. The items can be released once the cashier records the payment.';
        case 'picked_up':
            return `Released ${formatDateTime(order.picked_up_at)}${order.handled_by ? ` by ${order.handled_by}` : ''}.`;
        default:
            return order.expired ? (
                `Not released by ${order.pick_up_by ? formatDateOrdered(order.pick_up_by) : 'its pick-up date'}.`
            ) : (
                <span className="text-red-700">
                    Cancelled
                    {order.handled_by && ` by ${order.handled_by}`}
                    {order.cancel_reason && `. Reason: ${order.cancel_reason}`}
                </span>
            );
    }
}

/** "12:17 PM" of a date and time; null without one. */
function timeOf(value: string | null | undefined): string | null {
    if (!value) {
        return null;
    }

    return new Date(value).toLocaleTimeString('en-PH', {
        hour: 'numeric',
        minute: '2-digit',
    });
}

function Fact({
    label,
    note = null,
    children,
}: {
    label: string;
    note?: string | null;
    children: ReactNode;
}) {
    return (
        <div className="min-w-0 px-6 py-3">
            <dt className="text-[11px] font-black tracking-wide text-slate-400 uppercase">
                {label}
            </dt>
            <dd className="mt-0.5 text-[15px] font-black text-slate-900">
                {children}
            </dd>
            {note && (
                <dd className="truncate text-xs font-bold text-slate-500">
                    {note}
                </dd>
            )}
        </div>
    );
}

function Heading({
    right = false,
    children,
}: {
    right?: boolean;
    children: ReactNode;
}) {
    return (
        <th
            className={cn(
                'px-3 py-2.5 text-xs font-black tracking-wide whitespace-nowrap text-slate-500 uppercase first:pl-6 last:pr-6',
                right ? 'text-right' : 'text-left',
            )}
        >
            {children}
        </th>
    );
}

/**
 * "Release Order PW-0042 to Juan Dela Cruz?": the items leave the stock and
 * a release is final, so the Specialist answers first.
 */
export function ConfirmReleaseDialog({
    order,
    busy,
    onConfirm,
    onClose,
}: {
    order: Pick<SpecialistOrderRow, 'number' | 'student_name' | 'items'> | null;
    busy: boolean;
    onConfirm: () => void;
    onClose: () => void;
}) {
    const items = order?.items ?? [];
    // What was paid for (a line short at payment is not handed over).
    const pieces = items.reduce(
        (sum, item) =>
            sum + (item.quantity - item.quantity_short) * item.pieces_per_unit,
        0,
    );
    const piecesText = `${pieces} ${pieces === 1 ? 'pc' : 'pcs'}`;
    const what =
        items.length === 1
            ? `${piecesText} of ${items[0].product_name}${items[0].variant_label ? ` (${items[0].variant_label})` : ''}`
            : `${items.length} items (${piecesText})`;

    return (
        <ConfirmDialog
            open={order !== null}
            title={`Release Order ${order?.number ?? ''} to ${order?.student_name ?? 'the buyer'}?`}
            description={`${what} ${pieces === 1 ? 'leaves' : 'leave'} the stock now. This cannot be undone.`}
            cancelLabel="Check again"
            confirmLabel="Release"
            tone="green"
            busy={busy}
            onConfirm={onConfirm}
            onClose={onClose}
        />
    );
}
