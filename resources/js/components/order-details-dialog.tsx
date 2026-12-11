import { router } from '@inertiajs/react';
import { LoaderCircle, Package, Printer, ShoppingBag, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { useState } from 'react';
import OrderController from '@/actions/App/Http/Controllers/OrderController';
import ConfirmDialog from '@/components/confirm-dialog';
import { LINE_BUTTON, SOLID_BUTTON, StatusTag } from '@/components/new-look';
import { orderCardLabels, orderTones } from '@/components/order-items';
import StaffTag from '@/components/staff-tag';
import {
    Dialog,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { formatDateOrdered, formatDateTime, formatPeso } from '@/lib/format';
import { formatUnits } from '@/lib/units';
import { cn } from '@/lib/utils';
import type { SpecialistOrderRow } from '@/types';

const BUTTON = 'h-9.5 px-4 text-sm';

/**
 * One order on the Specialist's Orders page, opened with View (the new look,
 * 11 Dec 2026, from the approved picture): the order number with its status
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
            <DialogContent className="flex max-h-[94vh] flex-col gap-0 overflow-hidden rounded-[22px] border-slate-200 p-0 sm:max-w-[860px] [&>button:last-child]:hidden">
                {order && (
                    <>
                        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4.5">
                            <div className="flex min-w-0 items-start gap-3">
                                <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-slate-100">
                                    <ShoppingBag size={21} />
                                </span>
                                <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-2.5">
                                        <DialogTitle className="text-lg font-semibold">
                                            {order.number ?? 'Order'}
                                        </DialogTitle>
                                        <OrderTag
                                            order={order}
                                            testId="order-status"
                                        />
                                    </div>
                                    <DialogDescription className="text-sm text-slate-500">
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
                                        ]
                                            .filter(Boolean)
                                            .map((part) => ` · ${part}`)
                                            .join('')}
                                    </DialogDescription>
                                </div>
                            </div>
                            <DialogClose className="flex size-10 shrink-0 items-center justify-center rounded-xl text-slate-400 transition hover:bg-slate-100 hover:text-slate-700">
                                <X size={20} />
                                <span className="sr-only">Close</span>
                            </DialogClose>
                        </div>

                        <div className="min-h-0 overflow-y-auto">
                            <dl className="grid grid-cols-2 border-b border-slate-200 sm:grid-cols-4 sm:divide-x sm:divide-slate-200">
                                <Fact
                                    label="Total"
                                    note={formatUnits(pieces, 'Piece')}
                                >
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
                                        <span className="text-red-700">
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

                            <div className="overflow-x-auto">
                                <table className="w-full min-w-140 text-sm tabular-nums [&_td]:px-3.5 [&_td]:py-2.25 [&_td:first-child]:pl-6 [&_td:last-child]:pr-6 [&_th]:px-3.5 [&_th]:py-2.25 [&_th:first-child]:pl-6 [&_th:last-child]:pr-6">
                                    <thead>
                                        <tr className="bg-slate-50 text-left text-[13px] text-slate-500 [&>th]:font-medium [&>th]:whitespace-nowrap">
                                            <th>Item</th>
                                            <th>Variant</th>
                                            <th className="text-right">Qty</th>
                                            <th className="text-right">
                                                Price
                                            </th>
                                            <th className="text-right">
                                                Amount
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {order.items.map((item) => (
                                            <tr
                                                key={item.id}
                                                className="border-t border-slate-200"
                                            >
                                                <td>
                                                    <p className="font-semibold">
                                                        {item.product_name}
                                                    </p>
                                                    {item.set_name && (
                                                        <p className="text-[13px] text-slate-500">
                                                            Part of{' '}
                                                            {item.set_name}
                                                        </p>
                                                    )}
                                                    {item.quantity_short >
                                                        0 && (
                                                        <p className="text-[13px] font-medium text-red-700">
                                                            {formatUnits(
                                                                item.quantity_short,
                                                                item.unit_name,
                                                            )}{' '}
                                                            short: sold to
                                                            buyers who paid
                                                            first
                                                        </p>
                                                    )}
                                                </td>
                                                <td>
                                                    {item.variant_label ?? '—'}
                                                </td>
                                                <td className="text-right whitespace-nowrap">
                                                    {item.pieces_per_unit > 1
                                                        ? `${formatUnits(item.quantity, item.unit_name)} (${formatUnits(item.quantity * item.pieces_per_unit, 'Piece')})`
                                                        : formatUnits(
                                                              item.quantity,
                                                              'Piece',
                                                          )}
                                                </td>
                                                <td className="text-right whitespace-nowrap">
                                                    {formatPeso(
                                                        item.unit_price_centavos,
                                                    )}
                                                </td>
                                                <td className="text-right font-semibold whitespace-nowrap">
                                                    {formatPeso(
                                                        item.line_total_centavos,
                                                    )}
                                                </td>
                                            </tr>
                                        ))}
                                        {order.items.length > 1 && (
                                            <tr className="border-t border-slate-200 bg-slate-50 font-semibold">
                                                <td>Total</td>
                                                <td />
                                                <td className="text-right whitespace-nowrap">
                                                    {formatUnits(
                                                        pieces,
                                                        'Piece',
                                                    )}
                                                </td>
                                                <td />
                                                <td className="text-right text-base whitespace-nowrap">
                                                    {formatPeso(
                                                        order.total_centavos,
                                                    )}
                                                </td>
                                            </tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-t border-slate-200 px-6 py-3.5">
                            <p className="min-w-0 flex-1 basis-60 text-[13px] break-words text-slate-500">
                                {footerNote(order)}
                            </p>
                            <div className="flex flex-wrap gap-2">
                                <DialogClose
                                    className={cn(LINE_BUTTON, BUTTON)}
                                >
                                    Close
                                </DialogClose>
                                {order.status !== 'cancelled' && (
                                    <a
                                        href={
                                            OrderController.printSlip(order.id)
                                                .url
                                        }
                                        target="_blank"
                                        rel="noopener"
                                        className={cn(LINE_BUTTON, BUTTON)}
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
                                        onClick={() =>
                                            setConfirmingRelease(true)
                                        }
                                        data-test="release-button"
                                        className={cn(
                                            SOLID_BUTTON,
                                            BUTTON,
                                            'disabled:pointer-events-none disabled:opacity-40',
                                        )}
                                    >
                                        {busy ? (
                                            <LoaderCircle
                                                size={16}
                                                className="animate-spin"
                                            />
                                        ) : (
                                            <Package size={16} />
                                        )}
                                        Release the Items
                                    </button>
                                )}
                            </div>
                        </div>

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

/** The order's status, named like its card; an order not released in time says Expired. */
export function OrderTag({
    order,
    testId,
}: {
    order: Pick<SpecialistOrderRow, 'status' | 'expired'>;
    testId?: string;
}) {
    return (
        <StatusTag tone={orderTones[order.status]} testId={testId}>
            {order.expired ? 'Expired' : orderCardLabels[order.status]}
        </StatusTag>
    );
}

/** What the Specialist does next, or what happened, in one line. */
function footerNote(order: SpecialistOrderRow): ReactNode {
    switch (order.status) {
        case 'paid':
            return 'Hand over the items, then select Release.';
        case 'placed':
            return 'Pending payment. The items can be released once the cashier records the payment.';
        case 'picked_up':
            return `Released ${formatDateTime(order.picked_up_at)}${order.handled_by ? ` by ${order.handled_by}` : ''}.`;
        default:
            return order.expired ? (
                `Not released by ${order.pick_up_by ? formatDateOrdered(order.pick_up_by) : 'its pick-up date'}.`
            ) : (
                <span className="text-red-700">
                    Cancelled by {order.handled_by ?? 'the buyer'}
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
        <div className="min-w-0 px-4.5 py-2.75 sm:first:pl-6">
            <dt className="text-[13px] text-slate-500">{label}</dt>
            <dd className="text-base leading-6 font-semibold">{children}</dd>
            {note && (
                <dd
                    className="truncate text-[13px] text-slate-500"
                    title={note}
                >
                    {note}
                </dd>
            )}
        </div>
    );
}

/**
 * "Release this order?": the order, the buyer, what was paid and each item
 * to hand over. The items leave the stock and a release is final, so the
 * Specialist answers first.
 */
export function ConfirmReleaseDialog({
    order,
    busy,
    onConfirm,
    onClose,
}: {
    order: Pick<
        SpecialistOrderRow,
        'number' | 'student_name' | 'items' | 'total_centavos'
    > | null;
    busy: boolean;
    onConfirm: () => void;
    onClose: () => void;
}) {
    // What was paid for (a line short at payment is not handed over).
    const lines = (order?.items ?? [])
        .map((item) => ({
            id: item.id,
            name: `${item.product_name}${item.variant_label ? ` (${item.variant_label})` : ''}`,
            units: item.quantity - item.quantity_short,
            unitName: item.unit_name,
            pieces:
                (item.quantity - item.quantity_short) * item.pieces_per_unit,
            packed: item.pieces_per_unit > 1,
        }))
        .filter((line) => line.units > 0);
    const pieces = lines.reduce((sum, line) => sum + line.pieces, 0);

    return (
        <ConfirmDialog
            newLook
            open={order !== null}
            title="Release this order?"
            description={`The ${formatUnits(pieces, 'Piece')} ${pieces === 1 ? 'leaves' : 'leave'} the stock now. This cannot be undone.`}
            cancelLabel="Check again"
            confirmLabel="Release"
            confirmIcon={Package}
            busy={busy}
            onConfirm={onConfirm}
            onClose={onClose}
        >
            <ReleaseFacts
                facts={[
                    { label: 'Order #', value: order?.number ?? '' },
                    { label: 'Buyer', value: order?.student_name ?? '' },
                    {
                        label: 'Paid',
                        value: formatPeso(order?.total_centavos ?? 0),
                    },
                ]}
                handOver={lines.map((line) => ({
                    key: line.id,
                    name: line.name,
                    quantity: line.packed
                        ? `${formatUnits(line.units, line.unitName)} (${formatUnits(line.pieces, 'Piece')})`
                        : formatUnits(line.pieces, 'Piece'),
                }))}
            />
        </ConfirmDialog>
    );
}

/** The short list of what is released, to whom and what was paid. */
export function ReleaseFacts({
    facts,
    handOver,
}: {
    facts: { label: string; value: string }[];
    handOver: { key: string | number; name: string; quantity: string }[];
}) {
    return (
        <dl
            data-test="release-facts"
            className="mt-3.5 max-h-[50vh] divide-y divide-slate-200 overflow-y-auto rounded-[14px] border border-slate-200 text-sm"
        >
            {facts.map((fact) => (
                <div
                    key={fact.label}
                    className="flex justify-between gap-4 px-3.75 py-2.5"
                >
                    <dt className="text-slate-500">{fact.label}</dt>
                    <dd className="text-right font-semibold">{fact.value}</dd>
                </div>
            ))}
            <div className="flex justify-between gap-4 px-3.75 py-2.5">
                <dt className="shrink-0 text-slate-500">Hand over</dt>
                <dd className="space-y-0.5 text-right font-semibold">
                    {handOver.map((line) => (
                        <p key={line.key}>
                            {line.name} · {line.quantity}
                        </p>
                    ))}
                </dd>
            </div>
        </dl>
    );
}
