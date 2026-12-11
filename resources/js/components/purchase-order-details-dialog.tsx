import { Form, useHttp, usePage } from '@inertiajs/react';
import {
    Ban,
    CircleAlert,
    ClipboardList,
    LoaderCircle,
    RotateCw,
    Truck,
    X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import PurchaseOrderController from '@/actions/App/Http/Controllers/PurchaseOrderController';
import PurchaseOrderDeliveryController from '@/actions/App/Http/Controllers/PurchaseOrderDeliveryController';
import { DeliveryStatusTag, ReceivedBar } from '@/components/delivery-progress';
import InputError from '@/components/input-error';
import { LINE_BUTTON, SOLID_BUTTON, Tabs } from '@/components/new-look';
import RecordDeliveryDialog from '@/components/record-delivery-dialog';
import RemindSpecialist from '@/components/remind-specialist';
import {
    Dialog,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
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

const BUTTON = 'h-9.5 px-4 text-sm';

/** A window's table: its box, its headings and its rows. */
const TABLE_BOX = 'overflow-x-auto rounded-[14px] border border-slate-200';

const ROW = 'border-t border-slate-100 align-top';

/**
 * The pop-up window with one purchase order (the new look from the approved
 * picture, 11 Dec 2026): the order number with its status, one row of key
 * facts, then the ordered items and the delivery history in two tabs, and
 * the stock actions at the bottom. The details are loaded when the window
 * opens.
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
                <DialogContent className="flex max-h-[94vh] flex-col gap-0 overflow-hidden rounded-[22px] border-slate-200 p-0 sm:max-w-4xl [&>button:last-child]:hidden">
                    <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4.5">
                        <div className="flex min-w-0 items-start gap-3">
                            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-slate-100">
                                <ClipboardList size={21} />
                            </span>
                            <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2.5">
                                    <DialogTitle className="text-lg font-semibold">
                                        {details
                                            ? details.order_number
                                                ? `Order #${details.order_number}`
                                                : `Ordered ${formatDateOrdered(details.date_ordered, details.time_ordered)}`
                                            : 'Purchase Order'}
                                    </DialogTitle>
                                    {details && (
                                        <DeliveryStatusTag
                                            status={details.delivery_status}
                                            label={
                                                details.delivery_status_label
                                            }
                                        />
                                    )}
                                </div>
                                <DialogDescription className="text-sm text-slate-500">
                                    {details ? (
                                        <>
                                            {details.category &&
                                                `${details.category} · `}
                                            Ordered{' '}
                                            {formatDateOrdered(
                                                details.date_ordered,
                                            )}
                                            {details.ordered_by &&
                                                ` by ${details.ordered_by}`}{' '}
                                            · Uploaded by {details.uploaded_by}
                                        </>
                                    ) : (
                                        'Every detail of this purchase order'
                                    )}
                                </DialogDescription>
                            </div>
                        </div>
                        <DialogClose className="flex size-10 shrink-0 items-center justify-center rounded-xl text-slate-400 transition hover:bg-slate-100 hover:text-slate-700">
                            <X size={20} />
                            <span className="sr-only">Close</span>
                        </DialogClose>
                    </div>

                    <div className="min-h-0 overflow-y-auto">
                        {problem ? (
                            <div
                                role="alert"
                                className="px-6 py-14 text-center"
                            >
                                <CircleAlert
                                    size={32}
                                    className="mx-auto text-red-500"
                                />
                                <p className="mt-3 text-base font-semibold">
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
                        ) : !details ? (
                            <div className="flex items-center justify-center gap-2 px-6 py-16 text-sm text-slate-500">
                                <LoaderCircle
                                    size={18}
                                    className="animate-spin"
                                />
                                Loading the order...
                            </div>
                        ) : (
                            <div className="px-6 py-4">
                                <dl className="grid rounded-[14px] border border-slate-200 max-sm:divide-y max-sm:divide-slate-200 sm:grid-cols-[1.3fr_1fr_1fr] sm:divide-x sm:divide-slate-200">
                                    <Fact label="Received">
                                        <span className="flex items-center gap-3">
                                            <span className="whitespace-nowrap">
                                                {details.quantity_received_total.toLocaleString(
                                                    'en-PH',
                                                )}{' '}
                                                <span className="text-sm font-normal text-slate-500">
                                                    of{' '}
                                                    {details.quantity_ordered_total.toLocaleString(
                                                        'en-PH',
                                                    )}
                                                </span>
                                            </span>
                                            <ReceivedBar
                                                progress={details}
                                                className="w-28 shrink"
                                            />
                                            <span className="text-[13px] font-medium text-slate-500">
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

                                <div className="mt-3 space-y-3 empty:hidden">
                                    {isOpen && details.is_late && (
                                        <div className="flex flex-col gap-2 rounded-xl bg-red-50 px-3.5 py-2 text-sm font-medium text-red-700 sm:flex-row sm:items-center sm:justify-between">
                                            <p className="flex items-center gap-2">
                                                <CircleAlert
                                                    size={16}
                                                    className="shrink-0"
                                                />
                                                Delayed:{' '}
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
                                        <p className="rounded-xl bg-red-50 px-3.5 py-2 text-sm break-words text-red-700">
                                            <b className="font-semibold">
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
                                            onClosed={() => {
                                                setClosing(false);
                                                setReloads(
                                                    (count) => count + 1,
                                                );
                                            }}
                                        />
                                    )}
                                </div>

                                <div className="mt-3 mb-2.5">
                                    <Tabs<Tab>
                                        label="Order details"
                                        testId="order"
                                        value={tab}
                                        onChange={setTab}
                                        options={[
                                            {
                                                value: 'items',
                                                label: 'Items',
                                                count: details.items.length,
                                            },
                                            {
                                                value: 'deliveries',
                                                label: 'Delivery History',
                                                count: details.deliveries
                                                    .length,
                                            },
                                        ]}
                                    />
                                </div>

                                {tab === 'items' ? (
                                    <ItemsTable details={details} />
                                ) : (
                                    <DeliveryHistory details={details} />
                                )}
                            </div>
                        )}
                    </div>

                    <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 px-6 py-3.5">
                        {canManageStock && isOpen && !readOnly && !problem && (
                            <>
                                <button
                                    type="button"
                                    onClick={() => setClosing((open) => !open)}
                                    aria-expanded={closing}
                                    data-test="rest-wont-arrive"
                                    className={cn(
                                        LINE_BUTTON,
                                        BUTTON,
                                        'text-red-700 hover:border-red-200 hover:bg-red-50',
                                    )}
                                >
                                    <Ban size={16} />
                                    Rest won&apos;t arrive
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setRecording(true)}
                                    data-test="stock-in"
                                    className={cn(SOLID_BUTTON, BUTTON)}
                                >
                                    <Truck size={16} />
                                    Stock In
                                </button>
                            </>
                        )}
                        <DialogClose className={cn(LINE_BUTTON, BUTTON)}>
                            Close
                        </DialogClose>
                    </div>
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
        <div className={TABLE_BOX}>
            <table className="w-full min-w-180 text-sm tabular-nums">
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
                <tbody>
                    {details.items.map((item) => (
                        <tr key={item.row_number} className={ROW}>
                            <td className="px-3.5 py-2.25">
                                <p className="font-semibold">
                                    {item.description}
                                </p>
                                <StockTarget item={item} />
                            </td>
                            {tracksPreorders && (
                                <>
                                    <NumberCell
                                        className={
                                            item.preorder_quantity
                                                ? 'font-semibold'
                                                : 'text-slate-400'
                                        }
                                    >
                                        <Quantity
                                            value={item.preorder_quantity ?? 0}
                                            unitName={
                                                item.stock_target?.unit_name
                                            }
                                        />
                                    </NumberCell>
                                    <NumberCell>
                                        <Quantity
                                            value={item.own_quantity ?? 0}
                                            unitName={
                                                item.stock_target?.unit_name
                                            }
                                        />
                                    </NumberCell>
                                </>
                            )}
                            <NumberCell>
                                <Quantity
                                    value={item.quantity_ordered}
                                    unitName={item.stock_target?.unit_name}
                                />
                            </NumberCell>
                            <NumberCell
                                className={
                                    item.quantity_received > 0
                                        ? 'font-semibold text-green-700'
                                        : 'text-slate-400'
                                }
                            >
                                <Quantity
                                    value={item.quantity_received}
                                    unitName={item.stock_target?.unit_name}
                                />
                            </NumberCell>
                            <NumberCell
                                className={
                                    item.quantity_remaining > 0
                                        ? 'font-semibold text-amber-700'
                                        : 'text-slate-400'
                                }
                            >
                                <Quantity
                                    value={item.quantity_remaining}
                                    unitName={item.stock_target?.unit_name}
                                />
                            </NumberCell>
                            <NumberCell>
                                {formatPeso(item.unit_price_centavos)}
                                <UnitPriceChange item={item} />
                            </NumberCell>
                            <NumberCell className="font-semibold">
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
                                <td className="px-3.5 py-2.25 text-right text-slate-500">
                                    Total
                                </td>
                                <td className="px-3.5 py-2.25 text-right font-semibold whitespace-nowrap">
                                    {sum((item) => item.preorder_quantity ?? 0)}
                                </td>
                                <td className="px-3.5 py-2.25 text-right font-semibold whitespace-nowrap">
                                    {sum((item) => item.own_quantity ?? 0)}
                                </td>
                                <td className="px-3.5 py-2.25 text-right font-semibold whitespace-nowrap">
                                    {sum((item) => item.quantity_ordered)}
                                </td>
                            </>
                        )}
                        <td
                            colSpan={tracksPreorders ? 3 : 5}
                            className="px-3.5 py-2.25 text-right text-slate-500"
                        >
                            Total Amount
                        </td>
                        <td className="px-3.5 py-2.25 text-right font-semibold whitespace-nowrap">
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
        <p className="text-[13px] text-slate-500">
            {item.item_code}
            {' · '}
            {target ? (
                <>
                    goes to {target.product_name}
                    {target.has_options && ` (${target.variant_label})`}
                    {target.pieces_per_unit > 1 &&
                        ` · 1 ${target.unit_name} = ${target.pieces_per_unit.toLocaleString('en-PH')} pcs`}
                </>
            ) : (
                <span className="font-medium text-amber-700">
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
 * missing), with the reason, when Head Office says so. A plain white form:
 * Yes stays off until the reason is long enough.
 */
function CloseShortForm({
    details,
    onCancel,
    onClosed,
}: {
    details: PurchaseOrderDetails;
    onCancel: () => void;
    /** Saved: the window loads the order again, now completed. */
    onClosed: () => void;
}) {
    const [reason, setReason] = useState('');
    const typed = reason.trim().length;
    const reasonReady = typed >= MIN_REASON_LENGTH;

    return (
        <Form
            {...PurchaseOrderDeliveryController.close.form(details.id)}
            options={{ preserveScroll: true }}
            onSuccess={onClosed}
            className="rounded-[14px] border border-slate-200 bg-white p-4"
        >
            {({ processing, errors }) => (
                <>
                    <p className="text-sm font-semibold">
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
                        <span className="text-sm font-medium">
                            Reason <span className="text-red-600">*</span>
                        </span>
                        <textarea
                            name="reason"
                            rows={2}
                            maxLength={500}
                            value={reason}
                            onChange={(event) => setReason(event.target.value)}
                            placeholder="e.g. Head Office said the M/L polos are out of stock and will not be delivered."
                            className="w-full rounded-[9px] border border-slate-300 bg-white p-3 text-sm transition outline-none placeholder:text-slate-400 hover:border-slate-400 focus:border-[#16397f] focus:ring-4 focus:ring-blue-100"
                        />
                        {errors.reason ? (
                            <InputError message={errors.reason} />
                        ) : (
                            <span
                                className={cn(
                                    'text-xs',
                                    reasonReady
                                        ? 'text-slate-500'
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
                            className={cn(LINE_BUTTON, BUTTON)}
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
                            data-test="confirm-rest-wont-arrive"
                            className={cn(
                                SOLID_BUTTON,
                                BUTTON,
                                'disabled:cursor-not-allowed disabled:opacity-40',
                            )}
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
        <div className={TABLE_BOX}>
            <table className="w-full min-w-180 text-sm tabular-nums">
                <thead className="bg-slate-50">
                    <tr>
                        <Heading>Date &amp; time</Heading>
                        <Heading>What happened</Heading>
                        <Heading>Details</Heading>
                        <Heading>By</Heading>
                    </tr>
                </thead>
                <tbody>
                    {rows.map((row) => (
                        <tr key={row.key} className={ROW}>
                            <td className="px-3.5 py-2.25 whitespace-nowrap">
                                {formatDateTime(row.at)}
                            </td>
                            <td
                                className={cn(
                                    'px-3.5 py-2.25 font-semibold whitespace-nowrap',
                                    row.tone === 'green'
                                        ? 'text-green-700'
                                        : row.tone === 'red' && 'text-red-700',
                                )}
                            >
                                {row.what}
                            </td>
                            <td className="px-3.5 py-2.25 text-slate-600">
                                {row.detail}
                                {row.delivery && (
                                    <DeliveredItems delivery={row.delivery} />
                                )}
                            </td>
                            <td className="px-3.5 py-2.25 whitespace-nowrap">
                                {row.by ?? '—'}
                            </td>
                        </tr>
                    ))}

                    {isOpen && stillToCome.length > 0 && (
                        <tr className={ROW}>
                            <td className="px-3.5 py-2.25 text-slate-400">—</td>
                            <td className="px-3.5 py-2.25 font-semibold whitespace-nowrap text-amber-700">
                                Still to come
                            </td>
                            <td className="px-3.5 py-2.25 text-slate-600">
                                <ul className="space-y-0.5">
                                    {stillToCome.map((item) => (
                                        <li key={item.row_number}>
                                            <span className="text-[13px] text-slate-500">
                                                {item.item_code}
                                            </span>{' '}
                                            {item.description} ·{' '}
                                            <b className="font-semibold">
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
                            <td className="px-3.5 py-2.25 text-slate-400">—</td>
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
                    <span className="text-[13px] text-slate-500">
                        {item.item_code}
                    </span>{' '}
                    {item.description}
                    {item.added_to_stock.length > 0 ? (
                        item.added_to_stock.map((added) => (
                            <span
                                key={added.product_name}
                                className="block text-[13px] text-green-700"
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
                        <span className="block text-[13px] text-amber-700">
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

/** One of the three facts under the header: the label above its value. */
function Fact({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div className="min-w-0 px-4.5 py-2.75">
            <dt className="text-[13px] text-slate-500">{label}</dt>
            <dd className="text-lg leading-6.5 font-semibold tabular-nums">
                {children}
            </dd>
        </div>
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
                <span className="text-[13px] font-normal text-slate-500">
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
                'px-3.5 py-2.25 text-[13px] font-medium whitespace-nowrap text-slate-500',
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
                'px-3.5 py-2.25 text-right whitespace-nowrap',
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
                'block text-[13px] font-medium whitespace-nowrap',
                item.unit_price_centavos > before
                    ? 'text-red-700'
                    : 'text-green-700',
            )}
        >
            {formatPeso(before)} → {formatPeso(item.unit_price_centavos)}
        </span>
    );
}
