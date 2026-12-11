import { Link } from '@inertiajs/react';
import {
    CircleAlert,
    Eye,
    LoaderCircle,
    PackageCheck,
    RotateCw,
    TriangleAlert,
    X,
} from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';
import ItemLinkController from '@/actions/App/Http/Controllers/ItemLinkController';
import { DeliveryStatusTag, ReceivedBar } from '@/components/delivery-progress';
import { LINE_BUTTON, StatusTag } from '@/components/new-look';
import PurchaseOrderDetailsDialog from '@/components/purchase-order-details-dialog';
import {
    Dialog,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { formatDateOrdered, formatDateTime } from '@/lib/format';
import { formatUnits } from '@/lib/units';
import { cn } from '@/lib/utils';
import type { DeliveryDetails } from '@/types';

/**
 * One recorded delivery, opened with View (the new look, 11 Dec 2026): when
 * it arrived and its receipt numbers, each item that arrived (the product
 * and size it went into, or that it still needs linking), and the orders it
 * belongs to with how far along they are now.
 */
export default function DeliveryDetailsDialog({
    open,
    details,
    failed,
    canLink,
    onRetry,
    onClose,
}: {
    open: boolean;
    /** Undefined while it loads, null when it was not found. */
    details: DeliveryDetails | null | undefined;
    /** It could not be loaded: Try again is offered. */
    failed: boolean;
    /** Only those who manage stock link items to products. */
    canLink: boolean;
    onRetry: () => void;
    onClose: () => void;
}) {
    // The order opened with View order, shown over this window.
    const [viewingOrderId, setViewingOrderId] = useState<number | null>(null);

    return (
        <>
            <PurchaseOrderDetailsDialog
                purchaseOrderId={open ? viewingOrderId : null}
                onClose={() => setViewingOrderId(null)}
            />
            <Dialog open={open} onOpenChange={(isOpen) => !isOpen && onClose()}>
                <DialogContent className="flex max-h-[94vh] flex-col gap-0 overflow-hidden rounded-[22px] border-slate-200 p-0 sm:max-w-[820px] [&>button:last-child]:hidden">
                    <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4.5">
                        <div className="flex min-w-0 items-start gap-3">
                            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-slate-100">
                                <PackageCheck size={21} />
                            </span>
                            <div className="min-w-0">
                                <DialogTitle className="text-lg font-semibold">
                                    {details
                                        ? `Delivery of ${formatDateOrdered(details.received_on)}`
                                        : 'Delivery'}
                                </DialogTitle>
                                <DialogDescription className="text-sm text-slate-500">
                                    {details
                                        ? `Recorded by ${details.recorded_by} · ${formatDateTime(details.recorded_at)}`
                                        : 'Every detail of this delivery'}
                                </DialogDescription>
                            </div>
                        </div>
                        <DialogClose className="flex size-10 shrink-0 items-center justify-center rounded-xl text-slate-400 transition hover:bg-slate-100 hover:text-slate-700">
                            <X size={20} />
                            <span className="sr-only">Close</span>
                        </DialogClose>
                    </div>

                    <div className="min-h-0 overflow-y-auto">
                        {details ? (
                            <Details
                                details={details}
                                canLink={canLink}
                                onViewOrder={setViewingOrderId}
                            />
                        ) : failed || details === null ? (
                            <div
                                role="alert"
                                className="px-6 py-14 text-center"
                            >
                                <CircleAlert
                                    size={32}
                                    className="mx-auto text-red-500"
                                />
                                <p className="mt-3 text-base font-semibold">
                                    {failed
                                        ? 'The delivery could not be loaded'
                                        : 'This delivery was not found'}
                                </p>
                                <p className="mt-1 text-sm text-slate-500">
                                    {failed
                                        ? 'Check the connection, then try again.'
                                        : 'Close this window to go back to the list.'}
                                </p>
                                {failed && (
                                    <button
                                        type="button"
                                        onClick={onRetry}
                                        className={cn(
                                            LINE_BUTTON,
                                            'mt-4 h-9 px-3.75 text-sm',
                                        )}
                                    >
                                        <RotateCw size={15} />
                                        Try again
                                    </button>
                                )}
                            </div>
                        ) : (
                            <div className="flex items-center justify-center gap-2 px-6 py-16 text-sm text-slate-500">
                                <LoaderCircle
                                    size={18}
                                    className="animate-spin"
                                />
                                Loading the delivery...
                            </div>
                        )}
                    </div>

                    <div className="flex justify-end border-t border-slate-200 px-6 py-3.5">
                        <DialogClose
                            className={cn(LINE_BUTTON, 'h-9.5 px-4 text-sm')}
                        >
                            Close
                        </DialogClose>
                    </div>
                </DialogContent>
            </Dialog>
        </>
    );
}

function Details({
    details,
    canLink,
    onViewOrder,
}: {
    details: DeliveryDetails;
    canLink: boolean;
    onViewOrder: (purchaseOrderId: number) => void;
}) {
    const notLinked = details.items.filter(
        (item) => item.product === null,
    ).length;

    return (
        <div className="px-6 py-4">
            <dl className="grid rounded-[14px] border border-slate-200 max-sm:divide-y max-sm:divide-slate-200 sm:grid-cols-3 sm:divide-x sm:divide-slate-200">
                <Fact label="SI # (Sales Invoice)">
                    {details.sales_invoice_number}
                </Fact>
                <Fact label="DR # (Delivery Receipt)">
                    {details.delivery_receipt_number}
                </Fact>
                <Fact label="Note" long>
                    {details.note}
                </Fact>
            </dl>

            {notLinked > 0 && (
                <p className="mt-3 flex items-start gap-2 rounded-xl bg-amber-50 px-3.5 py-2 text-sm text-amber-900">
                    <TriangleAlert size={16} className="mt-0.5 shrink-0" />
                    <span>
                        {notLinked === 1
                            ? '1 item is not in stock yet, because it is not linked to a product.'
                            : `${notLinked} items are not in stock yet, because they are not linked to a product.`}{' '}
                        {canLink && (
                            <Link
                                href={ItemLinkController.index()}
                                className="font-semibold underline underline-offset-2"
                            >
                                Link {notLinked === 1 ? 'it' : 'them'} in
                                Unlinked Items
                            </Link>
                        )}
                    </span>
                </p>
            )}

            <h3 className="mt-4 text-base font-semibold">Items that arrived</h3>
            <div className="mt-2 overflow-x-auto rounded-[14px] border border-slate-200">
                <table className="w-full min-w-160 text-sm tabular-nums">
                    <thead className="bg-slate-50">
                        <tr className="text-left text-[13px] text-slate-500 [&>th]:px-3.5 [&>th]:py-2.25 [&>th]:font-medium [&>th]:whitespace-nowrap">
                            <th>Item</th>
                            <th>Went into</th>
                            <th className="text-right">Arrived</th>
                            <th className="text-right">Added to stock</th>
                        </tr>
                    </thead>
                    <tbody>
                        {details.items.map((item) => (
                            <tr
                                key={item.id}
                                className="border-t border-slate-100 [&>td]:px-3.5 [&>td]:py-2.25"
                            >
                                <td>
                                    <span className="block font-semibold">
                                        {item.description}
                                    </span>
                                    <span className="block text-[13px] text-slate-500">
                                        {item.item_code}
                                    </span>
                                </td>
                                <td>
                                    {item.product ?? (
                                        <StatusTag tone="amber">
                                            Not linked yet
                                        </StatusTag>
                                    )}
                                </td>
                                <td className="text-right">
                                    {item.quantity_received.toLocaleString(
                                        'en-PH',
                                    )}
                                </td>
                                <td className="text-right whitespace-nowrap">
                                    {item.pieces_added > 0 ? (
                                        <span className="font-semibold text-green-700">
                                            {`+${formatUnits(item.pieces_added, 'Piece')}`}
                                        </span>
                                    ) : (
                                        <span className="text-slate-400">
                                            —
                                        </span>
                                    )}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

            <h3 className="mt-4 text-base font-semibold">
                {details.orders.length === 1
                    ? 'Order it belongs to'
                    : 'Orders it belongs to'}
            </h3>
            <ul className="mt-2 divide-y divide-slate-100 rounded-[14px] border border-slate-200">
                {details.orders.map((order) => (
                    <li
                        key={order.id}
                        className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3.5 py-2.5 text-sm tabular-nums"
                    >
                        <span className="font-semibold">
                            {order.order_number
                                ? `#${order.order_number}`
                                : 'No order #'}
                        </span>
                        <DeliveryStatusTag
                            status={order.delivery_status}
                            label={order.delivery_status_label}
                        />
                        <ReceivedBar progress={order} className="w-24" />
                        <span className="text-[13px] text-slate-500">
                            {`${order.quantity_received_total.toLocaleString('en-PH')} of ${order.quantity_ordered_total.toLocaleString('en-PH')} received`}
                            {order.quantity_remaining > 0 &&
                                ` · ${order.quantity_remaining.toLocaleString('en-PH')} still to come`}
                        </span>
                        <button
                            type="button"
                            data-test="view-order"
                            onClick={() => onViewOrder(order.id)}
                            className={cn(
                                LINE_BUTTON,
                                'ml-auto h-8 px-3 text-[13px]',
                            )}
                        >
                            <Eye size={14} />
                            View order
                        </button>
                    </li>
                ))}
            </ul>
        </div>
    );
}

/** One of the three facts at the top: the label above its value. */
function Fact({
    label,
    long = false,
    children,
}: {
    label: string;
    /** A sentence, not a number: in normal size. */
    long?: boolean;
    children: ReactNode;
}) {
    return (
        <div className="min-w-0 px-4.5 py-2.75">
            <dt className="text-[13px] text-slate-500">{label}</dt>
            <dd
                className={cn(
                    'break-words',
                    children && !long
                        ? 'text-lg leading-6.5 font-semibold tabular-nums'
                        : 'text-sm leading-6.5',
                    !children && 'text-slate-400',
                )}
            >
                {children ?? 'None given'}
            </dd>
        </div>
    );
}
