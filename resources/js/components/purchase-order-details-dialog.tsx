import { Form, useHttp, usePage } from '@inertiajs/react';
import {
    Ban,
    CircleAlert,
    ClipboardList,
    LoaderCircle,
    Truck,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import PurchaseOrderController from '@/actions/App/Http/Controllers/PurchaseOrderController';
import PurchaseOrderDeliveryController from '@/actions/App/Http/Controllers/PurchaseOrderDeliveryController';
import InputError from '@/components/input-error';
import RecordDeliveryDialog from '@/components/record-delivery-dialog';
import RemindSpecialist from '@/components/remind-specialist';
import {
    primaryButtonClassName,
    secondaryButtonClassName,
    StockDialogFooter,
    StockDialogLoading,
    StockDialogTop,
    stockDialogClassName,
} from '@/components/stock-dialog';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/dialog';
import { formatDateOrdered, formatDateTime, formatPeso } from '@/lib/format';
import { formatConversion, unitWord } from '@/lib/units';
import { managesStock } from '@/lib/roles';
import { cn } from '@/lib/utils';
import type {
    OrderDeliveryRecord,
    PurchaseOrderDetails,
    PurchaseOrderItemDetails,
} from '@/types';

type Tab = 'items' | 'deliveries';

/**
 * The pop-up window with one purchase order, as a back-office record: the
 * order number with its category and the stock actions on top, one
 * row of key facts, then the ordered items and the delivery history in two
 * tabs. The details are loaded when the window opens.
 * readOnly (Sales Reports) shows the figures only: Stock In and Rest won't
 * arrive stay on Purchase Orders, for the Specialist and the School Admin.
 */
export default function PurchaseOrderDetailsDialog({
    purchaseOrderId,
    onClose,
    readOnly = false,
}: {
    purchaseOrderId: number | null;
    onClose: () => void;
    readOnly?: boolean;
}) {
    const { auth } = usePage().props;
    // Stock In and Rest won't arrive: the Specialist and the School Admin.
    const canManageStock = managesStock(auth.user);
    const isSchoolAdmin = auth.user.role === 'school_admin';
    const http = useHttp<Record<string, never>, PurchaseOrderDetails>({});
    const [details, setDetails] = useState<PurchaseOrderDetails | null>(null);
    // Why the order could not be shown; `retry` when trying again can help.
    const [problem, setProblem] = useState<{
        title: string;
        text: string;
        retry: boolean;
    } | null>(null);
    const [tab, setTab] = useState<Tab>('items');
    const [closing, setClosing] = useState(false);
    const [recording, setRecording] = useState(false);
    // Bumped after a delivery is saved, to load the order's new numbers.
    const [reloads, setReloads] = useState(0);

    useEffect(() => {
        if (purchaseOrderId === null) {
            return;
        }

        // Another order starts fresh; a reload after saving a delivery keeps
        // the window as it is.
        if (details?.id !== purchaseOrderId) {
            setDetails(null);
            setTab('items');
            setClosing(false);
        }

        setProblem(null);

        const couldNotLoad = {
            title: 'The order could not be loaded',
            text: 'Something went wrong. Try again.',
            retry: true,
        };

        void http
            .get(PurchaseOrderController.show(purchaseOrderId).url, {
                onSuccess: (response) => setDetails(response),
                onHttpException: (response) => {
                    setProblem(
                        response.status === 404
                            ? {
                                  title: 'This purchase order was not found',
                                  text: 'It may have been removed. Close this window to go back to the list.',
                                  retry: false,
                              }
                            : response.status === 403
                              ? {
                                    title: 'This account cannot open this purchase order',
                                    text: 'Close this window to go back.',
                                    retry: false,
                                }
                              : couldNotLoad,
                    );

                    return false;
                },
                onNetworkError: () => {
                    setProblem({
                        title: 'You are offline',
                        text: 'The order could not be loaded. Check your internet connection and try again.',
                        retry: true,
                    });

                    return false;
                },
            })
            // The request also fails after the messages above: keep theirs.
            .catch(() => setProblem((current) => current ?? couldNotLoad));
        // Load once per opened order (and after a delivery is saved);
        // `http` changes on every render.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [purchaseOrderId, reloads]);

    const isOpen =
        details !== null &&
        (details.delivery_status === 'awaiting' ||
            details.delivery_status === 'partially_received');

    return (
        <>
            <RecordDeliveryDialog
                purchaseOrderId={recording ? purchaseOrderId : null}
                onClose={() => setRecording(false)}
                onSaved={() => {
                    setRecording(false);
                    setReloads((count) => count + 1);
                }}
            />
            <Dialog
                open={purchaseOrderId !== null}
                onOpenChange={(open) => !open && onClose()}
            >
                <DialogContent className={stockDialogClassName}>
                    <StockDialogTop
                        icon={ClipboardList}
                        label="Purchase Order"
                        title={
                            details
                                ? details.order_number
                                    ? `Order #${details.order_number}`
                                    : `Ordered ${formatDateOrdered(details.date_ordered, details.time_ordered)}`
                                : 'Purchase Order'
                        }
                        badge={
                            details && (
                                <span
                                    className={cn(
                                        'inline-flex rounded-full px-2.5 py-0.5 text-xs font-black',
                                        statusClasses[details.delivery_status],
                                    )}
                                >
                                    {details.delivery_status_label}
                                </span>
                            )
                        }
                        subtitle={
                            details ? (
                                <>
                                    {details.category && (
                                        <span className="font-bold text-blue-700">
                                            {details.category} ·{' '}
                                        </span>
                                    )}
                                    Ordered{' '}
                                    {formatDateOrdered(details.date_ordered)}
                                    {details.ordered_by &&
                                        ` by ${details.ordered_by}`}{' '}
                                    · Uploaded by {details.uploaded_by}
                                </>
                            ) : (
                                'Every detail of this purchase order'
                            )
                        }
                    />

                    <div className="min-h-0 overflow-y-auto">
                        {problem ? (
                            <div className="px-6 py-14 text-center">
                                <CircleAlert
                                    size={40}
                                    className="mx-auto text-red-400"
                                />
                                <p className="mt-4 font-black text-slate-800">
                                    {problem.title}
                                </p>
                                <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
                                    {problem.text}
                                </p>
                                {problem.retry && (
                                    <button
                                        type="button"
                                        onClick={() =>
                                            setReloads((count) => count + 1)
                                        }
                                        className={`mt-5 ${secondaryButtonClassName}`}
                                    >
                                        Try again
                                    </button>
                                )}
                            </div>
                        ) : !details ? (
                            <StockDialogLoading text="Loading the order..." />
                        ) : (
                            <>
                                <dl className="grid gap-3 px-6 pt-4 sm:grid-cols-3">
                                    <Fact label="Received">
                                        {details.quantity_received_total.toLocaleString(
                                            'en-PH',
                                        )}{' '}
                                        <span className="text-sm font-bold text-slate-500">
                                            of{' '}
                                            {details.quantity_ordered_total.toLocaleString(
                                                'en-PH',
                                            )}
                                        </span>
                                        <span className="mt-2 flex items-center gap-2">
                                            <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                                                <span
                                                    className={cn(
                                                        'block h-full rounded-full',
                                                        details.percent_received >=
                                                            100
                                                            ? 'bg-emerald-500'
                                                            : 'bg-[#0D6EFD]',
                                                    )}
                                                    style={{
                                                        width: `${Math.min(details.percent_received, 100)}%`,
                                                    }}
                                                />
                                            </span>
                                            <span className="text-xs font-bold text-slate-500">
                                                {details.percent_received}%
                                            </span>
                                        </span>
                                    </Fact>
                                    <Fact label="Total Amount">
                                        {formatPeso(
                                            details.total_amount_centavos,
                                        )}
                                    </Fact>
                                    {details.completed_at !== null ? (
                                        <Fact
                                            label={
                                                details.delivery_status ===
                                                'completed_short'
                                                    ? 'Closed'
                                                    : 'Completed'
                                            }
                                        >
                                            {formatDateOrdered(
                                                details.completed_at.slice(
                                                    0,
                                                    10,
                                                ),
                                            )}
                                        </Fact>
                                    ) : (
                                        <Fact label="Last Delivery">
                                            {details.last_delivery_at ? (
                                                formatDateOrdered(
                                                    details.last_delivery_at.slice(
                                                        0,
                                                        10,
                                                    ),
                                                )
                                            ) : (
                                                <span className="text-slate-400">
                                                    Nothing yet
                                                </span>
                                            )}
                                        </Fact>
                                    )}
                                </dl>

                                <div className="space-y-3 px-6 pt-3 empty:hidden">
                                    {isOpen && details.is_late && (
                                        <div className="flex flex-col gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-sm font-bold text-red-700 sm:flex-row sm:items-center sm:justify-between">
                                            <p className="flex items-center gap-2">
                                                <CircleAlert
                                                    size={16}
                                                    className="shrink-0"
                                                />
                                                Delayed ·{' '}
                                                {details.days_since_ordered}{' '}
                                                days since ordered (follow-up
                                                after {details.late_days} days)
                                            </p>
                                            {isSchoolAdmin && (
                                                <RemindSpecialist
                                                    order={{
                                                        ...details,
                                                        quantity_ordered:
                                                            details.quantity_ordered_total,
                                                        quantity_received:
                                                            details.quantity_received_total,
                                                    }}
                                                    onSent={() =>
                                                        setReloads(
                                                            (count) =>
                                                                count + 1,
                                                        )
                                                    }
                                                    className="shrink-0"
                                                />
                                            )}
                                        </div>
                                    )}

                                    {details.closed_reason && (
                                        <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">
                                            <b>
                                                Rest won&apos;t arrive
                                                {details.closed_by &&
                                                    ` · ${details.closed_by}`}
                                                :
                                            </b>{' '}
                                            “{details.closed_reason}”
                                        </p>
                                    )}

                                    {closing && (
                                        <CloseShortForm
                                            details={details}
                                            onCancel={() => setClosing(false)}
                                        />
                                    )}
                                </div>

                                <div className="mt-2 flex gap-4 border-b border-slate-200 px-6">
                                    <TabButton
                                        active={tab === 'items'}
                                        count={details.items.length}
                                        onClick={() => setTab('items')}
                                    >
                                        Items
                                    </TabButton>
                                    <TabButton
                                        active={tab === 'deliveries'}
                                        count={details.deliveries.length}
                                        onClick={() => setTab('deliveries')}
                                    >
                                        Delivery History
                                    </TabButton>
                                </div>

                                <div className="px-6 pt-4 pb-5">
                                    {tab === 'items' ? (
                                        <ItemsTable details={details} />
                                    ) : (
                                        <DeliveryHistory details={details} />
                                    )}
                                </div>
                            </>
                        )}
                    </div>

                    <StockDialogFooter info="">
                        {canManageStock && isOpen && !readOnly && !problem && (
                            <>
                                <button
                                    type="button"
                                    onClick={() => setClosing((open) => !open)}
                                    aria-expanded={closing}
                                    className="inline-flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm font-black text-red-700 transition hover:bg-red-100"
                                >
                                    <Ban size={16} />
                                    Rest won&apos;t arrive
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setRecording(true)}
                                    className={primaryButtonClassName}
                                >
                                    <Truck size={16} />
                                    Stock In
                                </button>
                            </>
                        )}
                        <DialogClose className={secondaryButtonClassName}>
                            Close
                        </DialogClose>
                    </StockDialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}

/**
 * The ordered items as a compact table: the item (code, description and
 * which product's stock it goes into), the quantities, the prices, and the
 * total at the bottom.
 */
function ItemsTable({ details }: { details: PurchaseOrderDetails }) {
    // POs saved before preorder demand was kept have no split.
    const tracksPreorders = details.items.every(
        (item) => item.preorder_quantity !== null,
    );
    const sum = (pick: (item: PurchaseOrderItemDetails) => number) =>
        details.items
            .reduce((total, item) => total + pick(item), 0)
            .toLocaleString('en-PH');

    return (
        <div className="overflow-x-auto rounded-2xl border border-slate-200">
            <table className="w-full min-w-180 text-sm">
                <thead className="bg-slate-50">
                    <tr>
                        <Heading>Item</Heading>
                        {tracksPreorders && (
                            <>
                                <Heading right>Preorders</Heading>
                                <Heading right>Own order</Heading>
                            </>
                        )}
                        <Heading right>
                            {tracksPreorders ? 'Total ordered' : 'Ordered'}
                        </Heading>
                        <Heading right>Received</Heading>
                        <Heading right>Remaining</Heading>
                        <Heading right>Unit Price</Heading>
                        <Heading right>Amount</Heading>
                    </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                    {details.items.map((item) => (
                        <tr key={item.row_number} className="align-top">
                            <td className="px-3 py-2.5">
                                <p className="font-bold text-slate-900">
                                    {item.description}
                                </p>
                                <StockTarget item={item} />
                            </td>
                            {tracksPreorders && (
                                <>
                                    <NumberCell
                                        className={cn(
                                            'font-black',
                                            item.preorder_quantity
                                                ? 'text-blue-700'
                                                : 'text-slate-400',
                                        )}
                                    >
                                        <Quantity
                                            value={item.preorder_quantity ?? 0}
                                            unitName={
                                                item.stock_target?.unit_name
                                            }
                                        />
                                    </NumberCell>
                                    <NumberCell className="font-black text-slate-600">
                                        <Quantity
                                            value={item.own_quantity ?? 0}
                                            unitName={
                                                item.stock_target?.unit_name
                                            }
                                        />
                                    </NumberCell>
                                </>
                            )}
                            <NumberCell className="font-black text-slate-800">
                                <Quantity
                                    value={item.quantity_ordered}
                                    unitName={item.stock_target?.unit_name}
                                />
                            </NumberCell>
                            <NumberCell className="font-black text-emerald-700">
                                <Quantity
                                    value={item.quantity_received}
                                    unitName={item.stock_target?.unit_name}
                                />
                            </NumberCell>
                            <NumberCell
                                className={cn(
                                    'font-black',
                                    item.quantity_remaining > 0
                                        ? 'text-amber-700'
                                        : 'text-slate-400',
                                )}
                            >
                                <Quantity
                                    value={item.quantity_remaining}
                                    unitName={item.stock_target?.unit_name}
                                />
                            </NumberCell>
                            <NumberCell className="text-slate-600">
                                {formatPeso(item.unit_price_centavos)}
                                <UnitPriceChange item={item} />
                            </NumberCell>
                            <NumberCell className="font-black text-slate-900">
                                {formatPeso(item.amount_centavos)}
                            </NumberCell>
                        </tr>
                    ))}
                </tbody>
                {/* One item: its Amount is already the total. */}
                <tfoot
                    className={cn(
                        'border-t border-slate-200 bg-slate-50',
                        details.items.length < 2 && 'hidden',
                    )}
                >
                    <tr>
                        {tracksPreorders && (
                            <>
                                <td className="px-3 py-2.5 text-right text-xs font-black tracking-wide text-slate-500 uppercase">
                                    Total
                                </td>
                                <td className="px-3 py-2.5 text-right font-black whitespace-nowrap text-blue-700">
                                    {sum((item) => item.preorder_quantity ?? 0)}
                                </td>
                                <td className="px-3 py-2.5 text-right font-black whitespace-nowrap text-slate-600">
                                    {sum((item) => item.own_quantity ?? 0)}
                                </td>
                                <td className="px-3 py-2.5 text-right font-black whitespace-nowrap text-slate-800">
                                    {sum((item) => item.quantity_ordered)}
                                </td>
                            </>
                        )}
                        <td
                            colSpan={tracksPreorders ? 3 : 5}
                            className="px-3 py-2.5 text-right text-xs font-black tracking-wide text-slate-500 uppercase"
                        >
                            Total Amount
                        </td>
                        <td className="px-3 py-2.5 text-right font-black whitespace-nowrap text-slate-900">
                            {formatPeso(details.total_amount_centavos)}
                        </td>
                    </tr>
                </tfoot>
            </table>
        </div>
    );
}

/**
 * One small grey line under an item: its code, then which product's stock
 * it goes into (and the pieces in one unit when Head Office sends packs), or
 * that it is not linked to a product yet.
 */
function StockTarget({ item }: { item: PurchaseOrderItemDetails }) {
    const target = item.stock_target;

    return (
        <p className="mt-0.5 text-xs text-slate-500">
            <span className="font-mono font-bold text-blue-700">
                {item.item_code}
            </span>
            {' · '}
            {target ? (
                <>
                    → {target.product_name}
                    {target.has_options && ` (${target.variant_label})`}
                    {target.pieces_per_unit > 1 &&
                        ` · 1 ${target.unit_name} = ${target.pieces_per_unit.toLocaleString('en-PH')} pcs`}
                </>
            ) : (
                <span className="font-semibold text-amber-700">
                    Not linked to a product yet
                </span>
            )}
        </p>
    );
}

/** The shortest reason the server takes (ClosePurchaseOrderRequest). */
const MIN_REASON_LENGTH = 5;

/**
 * Marking that the rest of an order will not arrive (Completed, some
 * missing), with the reason, when Head Office says so. A plain white form
 * (4 Dec 2026): Cancel in red, Yes in blue, and Yes stays off until the
 * reason is long enough.
 */
function CloseShortForm({
    details,
    onCancel,
}: {
    details: PurchaseOrderDetails;
    onCancel: () => void;
}) {
    const [reason, setReason] = useState('');
    const typed = reason.trim().length;
    const reasonReady = typed >= MIN_REASON_LENGTH;

    return (
        <Form
            {...PurchaseOrderDeliveryController.close.form(details.id)}
            options={{ preserveScroll: true }}
            className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
        >
            {({ processing, errors }) => (
                <>
                    <p className="text-sm font-black text-slate-900">
                        {(
                            details.quantity_ordered_total -
                            details.quantity_received_total
                        ).toLocaleString('en-PH')}{' '}
                        (as ordered on the eStore) have not arrived. Will the
                        rest not come?
                    </p>
                    <p className="mt-0.5 text-sm text-slate-500">
                        Use this when Head Office says the rest will not be
                        delivered. The order becomes Completed (some missing),
                        with your reason. This cannot be undone.
                    </p>
                    <label className="mt-3 grid gap-1.5">
                        <span className="text-sm font-black text-slate-700">
                            Reason <span className="text-red-600">*</span>
                        </span>
                        <textarea
                            name="reason"
                            rows={2}
                            maxLength={500}
                            value={reason}
                            onChange={(event) => setReason(event.target.value)}
                            placeholder="e.g. Head Office said the M/L polos are out of stock and will not be delivered."
                            className="w-full rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-800 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
                        />
                        {errors.reason ? (
                            <InputError message={errors.reason} />
                        ) : (
                            <span
                                className={cn(
                                    'text-xs font-semibold',
                                    reasonReady
                                        ? 'text-slate-400'
                                        : 'text-amber-700',
                                )}
                            >
                                {reasonReady
                                    ? `${reason.length}/500`
                                    : `Write at least ${MIN_REASON_LENGTH} characters to continue (${typed}/${MIN_REASON_LENGTH}).`}
                            </span>
                        )}
                    </label>
                    <div className="mt-3 flex justify-end gap-2">
                        <button
                            type="button"
                            onClick={onCancel}
                            className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm font-black text-red-700 transition hover:bg-red-100"
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            disabled={processing || !reasonReady}
                            title={
                                reasonReady
                                    ? undefined
                                    : `Write at least ${MIN_REASON_LENGTH} characters first`
                            }
                            className={primaryButtonClassName}
                        >
                            {processing && (
                                <LoaderCircle
                                    size={16}
                                    className="animate-spin"
                                />
                            )}
                            Yes, rest won&apos;t arrive
                        </button>
                    </div>
                </>
            )}
        </Form>
    );
}

type HistoryRow = {
    key: string;
    at: string | null;
    tone: 'plain' | 'green' | 'red';
    what: string;
    detail: string | null;
    by: string | null;
    delivery?: OrderDeliveryRecord;
};

/**
 * Everything that happened to this order as a table, oldest first, each
 * with its date and time: the upload, every delivery recorded, and when it
 * was completed (or closed with some missing). An order still open ends
 * with what is still to come.
 */
function DeliveryHistory({ details }: { details: PurchaseOrderDetails }) {
    const deliveries = [...details.deliveries].sort((a, b) =>
        (a.recorded_at ?? '').localeCompare(b.recorded_at ?? ''),
    );
    const rows: HistoryRow[] = [
        {
            key: 'uploaded',
            at: details.uploaded_at,
            tone: 'plain',
            what: 'Purchase order uploaded',
            detail: `${details.items.length} ${details.items.length === 1 ? 'item' : 'items'} · ${details.quantity_ordered_total.toLocaleString('en-PH')} as ordered on the eStore · ${formatPeso(details.total_amount_centavos)}`,
            by: details.uploaded_by,
        },
        ...deliveries.map((delivery): HistoryRow => ({
            key: `delivery-${delivery.id}`,
            at: delivery.recorded_at,
            tone: 'plain',
            what: 'Delivery recorded',
            detail: [
                `Received ${formatDateOrdered(delivery.received_on)}`,
                delivery.sales_invoice_number &&
                    `SI # ${delivery.sales_invoice_number}`,
                delivery.delivery_receipt_number &&
                    `DR # ${delivery.delivery_receipt_number}`,
            ]
                .filter(Boolean)
                .join(' · '),
            by: delivery.recorded_by,
            delivery,
        })),
    ];

    if (details.delivery_status === 'completed') {
        rows.push({
            key: 'completed',
            at: details.completed_at,
            tone: 'green',
            what: 'Completed',
            detail: `Everything arrived: ${details.quantity_received_total.toLocaleString('en-PH')} of ${details.quantity_ordered_total.toLocaleString('en-PH')} as ordered on the eStore`,
            by: deliveries.at(-1)?.recorded_by ?? null,
        });
    }

    if (details.delivery_status === 'completed_short') {
        rows.push({
            key: 'closed',
            at: details.closed_at,
            tone: 'red',
            what: 'Completed (some missing)',
            detail: [
                details.closed_reason && `“${details.closed_reason}”`,
                `${details.percent_received}% received`,
            ]
                .filter(Boolean)
                .join(' · '),
            by: details.closed_by,
        });
    }

    const stillToCome = details.items.filter(
        (item) => item.quantity_remaining > 0,
    );
    const isOpen =
        details.delivery_status === 'awaiting' ||
        details.delivery_status === 'partially_received';

    return (
        <div className="overflow-x-auto rounded-2xl border border-slate-200">
            <table className="w-full min-w-180 text-sm">
                <thead className="bg-slate-50">
                    <tr>
                        <Heading>Date &amp; time</Heading>
                        <Heading>What happened</Heading>
                        <Heading>Details</Heading>
                        <Heading>By</Heading>
                    </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                    {rows.map((row) => (
                        <tr key={row.key} className="align-top">
                            <td className="px-3 py-2.5 font-semibold whitespace-nowrap text-slate-800">
                                {formatDateTime(row.at)}
                            </td>
                            <td
                                className={cn(
                                    'px-3 py-2.5 font-black whitespace-nowrap',
                                    row.tone === 'green'
                                        ? 'text-emerald-700'
                                        : row.tone === 'red'
                                          ? 'text-red-700'
                                          : 'text-slate-900',
                                )}
                            >
                                {row.what}
                            </td>
                            <td className="px-3 py-2.5 text-slate-600">
                                {row.detail}
                                {row.delivery && (
                                    <DeliveredItems delivery={row.delivery} />
                                )}
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap text-slate-700">
                                {row.by ?? '—'}
                            </td>
                        </tr>
                    ))}

                    {isOpen && stillToCome.length > 0 && (
                        <tr className="bg-amber-50/50 align-top">
                            <td className="px-3 py-2.5 text-slate-400">—</td>
                            <td className="px-3 py-2.5 font-black whitespace-nowrap text-amber-800">
                                Still to come
                            </td>
                            <td className="px-3 py-2.5 text-slate-700">
                                <ul className="space-y-0.5">
                                    {stillToCome.map((item) => (
                                        <li key={item.row_number}>
                                            <span className="font-mono text-xs font-bold text-blue-700">
                                                {item.item_code}
                                            </span>{' '}
                                            {item.description} ·{' '}
                                            <b>
                                                <Quantity
                                                    value={
                                                        item.quantity_remaining
                                                    }
                                                    unitName={
                                                        item.stock_target
                                                            ?.unit_name
                                                    }
                                                />
                                            </b>
                                        </li>
                                    ))}
                                </ul>
                            </td>
                            <td className="px-3 py-2.5 text-slate-400">—</td>
                        </tr>
                    )}
                </tbody>
            </table>
        </div>
    );
}

/** What one delivery brought, and what went into stock. */
function DeliveredItems({ delivery }: { delivery: OrderDeliveryRecord }) {
    return (
        <ul className="mt-1.5 space-y-1 text-sm text-slate-700">
            {delivery.items.map((item) => (
                <li key={item.item_code}>
                    <span className="font-mono text-xs font-bold text-blue-700">
                        {item.item_code}
                    </span>{' '}
                    {item.description}
                    {item.added_to_stock.length > 0 ? (
                        item.added_to_stock.map((added) => (
                            <span
                                key={added.product_name}
                                className="block text-xs text-emerald-700"
                            >
                                +
                                <b>
                                    {formatConversion(
                                        added.units_received,
                                        added.unit_name,
                                        added.pieces_per_unit,
                                    )}
                                </b>{' '}
                                to the stock of {added.product_name}
                            </span>
                        ))
                    ) : (
                        <span className="block text-xs text-amber-700">
                            {item.quantity_received.toLocaleString('en-PH')}{' '}
                            received (as ordered on the eStore) · not in stock
                            yet: not linked to a product
                        </span>
                    )}
                </li>
            ))}
        </ul>
    );
}

/** One of the three small boxes under the header: the label above its value. */
function Fact({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div className="min-w-0 rounded-2xl border border-slate-200 px-4 py-3">
            <dt className="text-xs font-black tracking-wide text-slate-500 uppercase">
                {label}
            </dt>
            <dd className="mt-1 text-lg font-black text-slate-900">
                {children}
            </dd>
        </div>
    );
}

const statusClasses: Record<PurchaseOrderDetails['delivery_status'], string> = {
    awaiting: 'bg-amber-100 text-amber-800',
    partially_received: 'bg-blue-100 text-blue-800',
    completed: 'bg-emerald-100 text-emerald-800',
    completed_short: 'bg-red-100 text-red-800',
};

/** An underlined tab, as on the Reports: "Items (5)". */
function TabButton({
    active,
    count,
    onClick,
    children,
}: {
    active: boolean;
    count: number;
    onClick: () => void;
    children: string;
}) {
    return (
        <button
            type="button"
            onClick={onClick}
            aria-current={active ? 'page' : undefined}
            className={cn(
                '-mb-px border-b-2 px-1 py-2.5 text-sm font-black whitespace-nowrap transition',
                active
                    ? 'border-[#0D6EFD] text-[#0D6EFD]'
                    : 'border-transparent text-slate-500 hover:text-slate-800',
            )}
        >
            {children} ({count})
        </button>
    );
}

/**
 * A number with its unit beside it when Head Office sends it in another
 * unit than pieces, e.g. "10 Packs"; just the number for pieces or for an
 * item not linked to a product.
 */
function Quantity({ value, unitName }: { value: number; unitName?: string }) {
    return (
        <span className="inline-flex items-baseline justify-end gap-1">
            {value.toLocaleString('en-PH')}
            {unitName && unitName.toLowerCase() !== 'piece' && (
                <span className="text-xs font-bold text-slate-500">
                    {unitWord(value, unitName)}
                </span>
            )}
        </span>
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
                'px-3 py-2 text-xs font-black tracking-wide whitespace-nowrap text-slate-500 uppercase',
                right ? 'text-right' : 'text-left',
            )}
        >
            {children}
        </th>
    );
}

function NumberCell({
    className,
    children,
}: {
    className?: string;
    children: ReactNode;
}) {
    return (
        <td
            className={cn(
                'px-3 py-2.5 text-right whitespace-nowrap tabular-nums',
                className,
            )}
        >
            {children}
        </td>
    );
}

/**
 * Head Office's price for this item against the eStore order before it, in
 * plain words: "₱620.00 → ₱650.00" (dearer in red, cheaper in green).
 * Nothing on its first order or when the price stayed the same.
 */
function UnitPriceChange({ item }: { item: PurchaseOrderItemDetails }) {
    const before = item.previous_unit_price_centavos;

    if (before === null || before === item.unit_price_centavos) {
        return null;
    }

    return (
        <span
            className={cn(
                'block text-xs font-black whitespace-nowrap',
                item.unit_price_centavos > before
                    ? 'text-red-700'
                    : 'text-emerald-700',
            )}
        >
            {formatPeso(before)} → {formatPeso(item.unit_price_centavos)}
        </span>
    );
}
