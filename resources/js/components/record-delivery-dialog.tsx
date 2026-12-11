import { Link, useHttp } from '@inertiajs/react';
import {
    CircleAlert,
    CircleCheck,
    LoaderCircle,
    PackageCheck,
    RotateCw,
    Save,
    Truck,
    X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import ItemLinkController from '@/actions/App/Http/Controllers/ItemLinkController';
import PurchaseOrderDeliveryController from '@/actions/App/Http/Controllers/PurchaseOrderDeliveryController';
import ConfirmDialog from '@/components/confirm-dialog';
import DraftRestoredNotice from '@/components/draft-restored-notice';
import InputError from '@/components/input-error';
import { LINE_BUTTON, SOLID_BUTTON } from '@/components/new-look';
import RequiredLabel from '@/components/required-label';
import {
    Quantity,
    deliveryInputClasses,
} from '@/components/record-delivery-parts';
import {
    Dialog,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { useRecordDelivery } from '@/hooks/use-record-delivery';
import { formatDateOrdered } from '@/lib/format';
import { formatConversion, formatUnits, unitWord } from '@/lib/units';
import { cn } from '@/lib/utils';
import type { WaitingItemGroup } from '@/types';
import { confirmLeave } from '@/lib/back-guard';

type WaitingItems = {
    order_number: string | null;
    date_ordered: string;
    is_open: boolean;
    groups: WaitingItemGroup[];
    today: string;
};

/** Whole days from one "YYYY-MM-DD" date to another. */
function daysBetween(from: string, to: string): number {
    const toUtc = (date: string) => {
        const [year, month, day] = date.slice(0, 10).split('-').map(Number);

        return Date.UTC(year, month - 1, day);
    };

    return Math.max(0, Math.round((toUtc(to) - toUtc(from)) / 86_400_000));
}

/** "Ordered Nov 11, 2026 · 8 days ago · 3 items still to come". */
function orderSummary(waiting: WaitingItems): string {
    const days = daysBetween(waiting.date_ordered, waiting.today);
    const age =
        days === 0 ? 'today' : days === 1 ? '1 day ago' : `${days} days ago`;
    const items = waiting.groups.reduce(
        (sum, group) => sum + group.rows.length,
        0,
    );

    return `Ordered ${formatDateOrdered(waiting.date_ordered)} · ${age} · ${items} ${items === 1 ? 'item' : 'items'} still to come`;
}

/**
 * Stock In for one purchase order, as a popup over the page it was opened
 * from (the new look, 11 Dec 2026): the delivery papers (SI # and DR #,
 * required), what arrived, and a live line saying what saving will do. Every
 * count is typed: "Everything arrived" was removed as misleading (user's
 * decision, 11 Dec 2026).
 */
export default function RecordDeliveryDialog({
    purchaseOrderId,
    onClose,
    onSaved,
}: {
    purchaseOrderId: number | null;
    onClose: () => void;
    onSaved: () => void;
}) {
    const http = useHttp<Record<string, never>, WaitingItems>({});
    const [waiting, setWaiting] = useState<WaitingItems | null>(null);
    const [failed, setFailed] = useState(false);
    // Bumped by Try again, to load the items once more.
    const [tries, setTries] = useState(0);

    useEffect(() => {
        if (purchaseOrderId === null) {
            return;
        }

        setWaiting(null);
        setFailed(false);

        void http
            .get(PurchaseOrderDeliveryController.waiting(purchaseOrderId).url, {
                onSuccess: (response) => setWaiting(response),
                onHttpException: () => {
                    setFailed(true);

                    return false;
                },
                onNetworkError: () => {
                    setFailed(true);

                    return false;
                },
            })
            .catch(() => setFailed(true));
        // Load once per opened order (and on Try again); `http` changes on
        // every render.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [purchaseOrderId, tries]);

    const orderLabel = waiting?.order_number
        ? `Order #${waiting.order_number}`
        : 'this order';
    const canStockIn =
        waiting !== null && waiting.is_open && waiting.groups.length > 0;

    return (
        <Dialog
            open={purchaseOrderId !== null}
            onOpenChange={(open) => !open && confirmLeave(onClose)}
        >
            <DialogContent className="flex max-h-[94vh] flex-col gap-0 overflow-hidden rounded-[22px] border-slate-200 p-0 sm:max-w-4xl [&>button:last-child]:hidden">
                <header className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4.5">
                    <div className="flex min-w-0 items-start gap-3">
                        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-slate-100">
                            <Truck size={21} />
                        </span>
                        <div className="min-w-0">
                            <DialogTitle className="text-lg font-semibold">
                                {waiting?.order_number
                                    ? `Stock In · Order #${waiting.order_number}`
                                    : 'Stock In'}
                            </DialogTitle>
                            <DialogDescription className="text-sm text-slate-500">
                                {canStockIn
                                    ? orderSummary(waiting)
                                    : 'Enter what arrived from Head Office.'}
                            </DialogDescription>
                        </div>
                    </div>
                    <DialogClose className="flex size-10 shrink-0 items-center justify-center rounded-xl text-slate-400 transition hover:bg-slate-100 hover:text-slate-700">
                        <X size={20} />
                        <span className="sr-only">Close</span>
                    </DialogClose>
                </header>

                {failed ? (
                    <div role="alert" className="px-6 py-14 text-center">
                        <CircleAlert
                            size={32}
                            className="mx-auto text-red-500"
                        />
                        <p className="mt-3 text-base font-semibold">
                            The items could not be loaded
                        </p>
                        <p className="mt-1 text-sm text-slate-500">
                            Check the connection, then try again.
                        </p>
                        <button
                            type="button"
                            onClick={() => setTries((count) => count + 1)}
                            className={cn(
                                LINE_BUTTON,
                                'mt-4 h-9 px-3.75 text-sm',
                            )}
                        >
                            <RotateCw size={15} />
                            Try again
                        </button>
                    </div>
                ) : !waiting ? (
                    <div className="flex items-center justify-center gap-2 px-6 py-16 text-sm text-slate-500">
                        <LoaderCircle size={18} className="animate-spin" />
                        Loading the items...
                    </div>
                ) : !canStockIn ? (
                    <div className="px-6 py-14 text-center">
                        <PackageCheck
                            size={32}
                            className="mx-auto text-slate-400"
                        />
                        <p className="mt-3 text-base font-semibold">
                            Nothing is waiting for {orderLabel}
                        </p>
                        <p className="mt-1 text-sm text-slate-500">
                            Everything has arrived or the order was completed.
                        </p>
                    </div>
                ) : (
                    <DeliveryForm
                        key={purchaseOrderId}
                        purchaseOrderId={purchaseOrderId!}
                        waiting={waiting}
                        orderLabel={orderLabel}
                        onSaved={onSaved}
                        onCancel={onClose}
                    />
                )}
            </DialogContent>
        </Dialog>
    );
}

/**
 * On top: SI # and DR # (required: they confirm the delivery) and a note.
 * What arrived: this order's items with a Received now box each.
 * Then the live summary with Save.
 */
function DeliveryForm({
    purchaseOrderId,
    waiting,
    orderLabel,
    onSaved,
    onCancel,
}: {
    purchaseOrderId: number;
    waiting: WaitingItems;
    orderLabel: string;
    onSaved: () => void;
    /** Cancel was confirmed: close the popup. */
    onCancel: () => void;
}) {
    const { groups } = waiting;
    const delivery = useRecordDelivery(groups, purchaseOrderId);
    const {
        draft,
        unsaved,
        data,
        setData,
        errors,
        processing,
        rows,
        rowErrors,
        rowProblem,
        receivedNowOf,
        totalReceived,
        groupReceivedNow,
        hasProblems,
        paperProblem,
        papersMissing,
        papersWrong,
        setPaper,
        notLinkedReceived,
        setRowQuantity,
        submit,
    } = delivery;

    // What saving adds to each product's stock.
    const additions = groups
        .filter((group) => group.stock_target && groupReceivedNow(group) > 0)
        .map((group) => {
            const target = group.stock_target!;

            return {
                code: group.item_code,
                name: target.has_options
                    ? `${target.product_name} (${target.variant_label})`
                    : target.product_name,
                pieces: formatUnits(
                    groupReceivedNow(group) * target.pieces_per_unit,
                    'Piece',
                ),
            };
        });
    // "*Received now required" stays until one item is filled in correctly.
    const receivedNeeded = totalReceived === 0 || hasProblems;
    const stillToCome = rows.filter(
        (row) => row.quantity_remaining - receivedNowOf(row) > 0,
    ).length;
    const notLinkedNote =
        notLinkedReceived === 1
            ? '1 item is not linked to a product: it is recorded, but not added to stock.'
            : `${notLinkedReceived} items are not linked to a product: they are recorded, but not added to stock.`;
    // Why Save is off, as one short line; null once it can be saved.
    const missing =
        hasProblems || papersWrong
            ? 'Fix the boxes marked in red first.'
            : papersMissing
              ? "Enter the SI # and DR # from Head Office's papers."
              : totalReceived === 0
                ? 'Type how many arrived in Received now.'
                : null;
    // Saving adds the stock and serves and notifies waiting buyers at once,
    // and cannot be undone, so the Specialist answers first.
    const [confirming, setConfirming] = useState(false);

    return (
        <form
            onSubmit={(event) => {
                event.preventDefault();
                setConfirming(true);
            }}
            className="flex min-h-0 flex-1 flex-col"
        >
            {unsaved.prompt}
            <ConfirmDialog
                newLook
                open={confirming}
                title={`Stock in this delivery for ${orderLabel}?`}
                description={
                    <>
                        {additions.length > 0 &&
                            'These are added to stock now. '}
                        {notLinkedReceived > 0 && `${notLinkedNote} `}
                        {additions.length > 0 &&
                            'Buyers waiting for these items are served first and notified. '}
                        {stillToCome === 0 &&
                            `${orderLabel} becomes Completed. `}
                        This cannot be undone.
                    </>
                }
                cancelLabel="Check again"
                confirmLabel="Stock in"
                busy={processing}
                onConfirm={() => {
                    setConfirming(false);
                    submit({ stayOnPage: true, onSaved });
                }}
                onClose={() => setConfirming(false)}
            >
                {additions.length > 0 && (
                    <ul className="mt-2.5 max-h-64 divide-y divide-slate-100 overflow-y-auto rounded-[14px] border border-slate-200 text-sm tabular-nums">
                        {additions.map((added) => (
                            <li
                                key={added.code}
                                className="flex justify-between gap-4 px-3.5 py-2.25"
                            >
                                <span className="min-w-0 break-words">
                                    {added.name}
                                </span>
                                <span className="shrink-0 font-semibold text-green-700">
                                    +{added.pieces}
                                </span>
                            </li>
                        ))}
                    </ul>
                )}
            </ConfirmDialog>

            <div className="min-h-0 flex-1 space-y-4.5 overflow-y-auto px-6 py-4.5">
                {draft.restored && (
                    <DraftRestoredNotice
                        newLook
                        onDiscard={draft.discard}
                        onDismiss={draft.dismiss}
                    />
                )}

                <section className="grid gap-4 sm:grid-cols-3">
                    <Field
                        label={
                            <RequiredLabel
                                starOnly
                                required={
                                    data.sales_invoice_number.trim() === ''
                                }
                            >
                                SI # (Sales Invoice)
                            </RequiredLabel>
                        }
                        error={
                            paperProblem('sales_invoice_number') ??
                            errors.sales_invoice_number
                        }
                    >
                        <input
                            value={data.sales_invoice_number}
                            onChange={(event) =>
                                setPaper(
                                    'sales_invoice_number',
                                    event.target.value,
                                )
                            }
                            maxLength={40}
                            placeholder="e.g. 1210000031492"
                            data-test="sales-invoice-number"
                            aria-invalid={
                                (paperProblem('sales_invoice_number') ??
                                errors.sales_invoice_number)
                                    ? true
                                    : undefined
                            }
                            className={deliveryInputClasses}
                        />
                    </Field>
                    <Field
                        label={
                            <RequiredLabel
                                starOnly
                                required={
                                    data.delivery_receipt_number.trim() === ''
                                }
                            >
                                DR # (Delivery Receipt)
                            </RequiredLabel>
                        }
                        error={
                            paperProblem('delivery_receipt_number') ??
                            errors.delivery_receipt_number
                        }
                    >
                        <input
                            value={data.delivery_receipt_number}
                            onChange={(event) =>
                                setPaper(
                                    'delivery_receipt_number',
                                    event.target.value,
                                )
                            }
                            maxLength={40}
                            placeholder="e.g. 0000045671"
                            data-test="delivery-receipt-number"
                            aria-invalid={
                                (paperProblem('delivery_receipt_number') ??
                                errors.delivery_receipt_number)
                                    ? true
                                    : undefined
                            }
                            className={deliveryInputClasses}
                        />
                    </Field>
                    <Field label="Note" error={errors.note}>
                        <input
                            value={data.note}
                            onChange={(event) =>
                                setData('note', event.target.value)
                            }
                            maxLength={500}
                            placeholder="e.g. 1 box slightly damaged"
                            className={deliveryInputClasses}
                        />
                    </Field>
                </section>

                <section>
                    <h3 className="text-base font-semibold">What arrived</h3>
                    <p className="text-sm text-slate-500">
                        Type how many arrived of each item.
                    </p>

                    <div className="mt-2.5 overflow-x-auto rounded-[14px] border border-slate-200">
                        <table className="w-full min-w-160 text-sm tabular-nums">
                            <thead className="bg-slate-50">
                                <tr>
                                    <Heading>Item</Heading>
                                    <Heading right>Left to receive</Heading>
                                    <Heading right>
                                        <RequiredLabel
                                            starOnly
                                            required={receivedNeeded}
                                        >
                                            Received now
                                        </RequiredLabel>
                                    </Heading>
                                </tr>
                            </thead>
                            {groups.map((group) => (
                                <tbody
                                    key={group.item_code}
                                    className="border-t border-slate-100"
                                >
                                    {group.rows.map((row) => (
                                        <ItemRow
                                            key={row.purchase_order_item_id}
                                            group={group}
                                            value={
                                                data.quantities[
                                                    row.purchase_order_item_id
                                                ] ?? ''
                                            }
                                            ordered={row.quantity_ordered}
                                            remaining={row.quantity_remaining}
                                            receivedNow={receivedNowOf(row)}
                                            problem={
                                                rowProblem(row) ??
                                                rowErrors[
                                                    row.purchase_order_item_id
                                                ] ??
                                                null
                                            }
                                            onChange={(value) =>
                                                setRowQuantity(row, value)
                                            }
                                        />
                                    ))}
                                </tbody>
                            ))}
                        </table>
                    </div>
                </section>
            </div>

            <footer className="flex flex-col gap-3 border-t border-slate-200 px-6 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                <div
                    role="status"
                    className="min-w-0 text-sm leading-5.25 font-medium"
                >
                    {/* What saving adds shows only once it can be saved. */}
                    {missing !== null ? (
                        <p
                            data-test="delivery-missing"
                            className={cn(
                                'flex items-center gap-1.75',
                                hasProblems || papersWrong
                                    ? 'text-red-600'
                                    : 'text-amber-700',
                            )}
                        >
                            <CircleAlert size={15} className="shrink-0" />
                            {missing}
                        </p>
                    ) : (
                        <>
                            {additions.length > 0 && (
                                <p>
                                    Will add:{' '}
                                    <span className="text-green-700">
                                        {additions
                                            .slice(0, 3)
                                            .map(
                                                (added) =>
                                                    `${added.pieces} to ${added.name}`,
                                            )
                                            .join(' · ')}
                                        {additions.length > 3 &&
                                            ` · +${additions.length - 3} more`}
                                    </span>
                                </p>
                            )}
                            {notLinkedReceived > 0 && (
                                <p className="font-normal text-amber-700">
                                    {notLinkedNote}
                                </p>
                            )}
                            {stillToCome === 0 ? (
                                <p className="flex items-center gap-1.5 font-normal text-green-700">
                                    <CircleCheck
                                        size={14}
                                        className="shrink-0"
                                    />
                                    {orderLabel} becomes Completed.
                                </p>
                            ) : (
                                <p className="flex items-center gap-1.5 font-normal text-amber-700">
                                    <CircleAlert
                                        size={14}
                                        className="shrink-0"
                                    />
                                    {orderLabel} stays Partially Received ·{' '}
                                    {stillToCome}{' '}
                                    {stillToCome === 1 ? 'item' : 'items'} still
                                    to come.
                                </p>
                            )}
                        </>
                    )}
                    <InputError message={errors.items} />
                </div>

                <div className="flex shrink-0 justify-end gap-2">
                    {/* Cancel throws what was typed away (asks first); an
                        accidental close keeps it as a draft. */}
                    <button
                        type="button"
                        onClick={() =>
                            unsaved.confirmDiscard(() => {
                                draft.discard();
                                onCancel();
                            })
                        }
                        className={cn(LINE_BUTTON, 'h-9.5 px-4 text-sm')}
                    >
                        Cancel
                    </button>
                    <button
                        type="submit"
                        disabled={processing || missing !== null}
                        className={cn(
                            SOLID_BUTTON,
                            'h-9.5 px-4 text-sm disabled:pointer-events-none disabled:opacity-45',
                        )}
                        data-test="save-delivery-popup-button"
                    >
                        {processing ? (
                            <LoaderCircle size={16} className="animate-spin" />
                        ) : (
                            <Save size={16} />
                        )}
                        {processing ? 'Saving...' : 'Save delivery'}
                    </button>
                </div>
            </footer>
        </form>
    );
}

/**
 * One ordered item: its name, its code with where it goes into stock, how
 * many are left of how many were ordered, and its Received now box.
 */
function ItemRow({
    group,
    value,
    ordered,
    remaining,
    receivedNow,
    problem,
    onChange,
}: {
    group: WaitingItemGroup;
    value: string;
    ordered: number;
    remaining: number;
    receivedNow: number;
    problem: string | null;
    onChange: (value: string) => void;
}) {
    const target = group.stock_target;

    return (
        <tr className="align-top">
            <td className="px-3.5 py-2.25">
                <p className="font-semibold">{group.description}</p>
                <ItemNote group={group} />
            </td>
            <td className="px-3.5 py-2.25 text-right whitespace-nowrap">
                <span className="font-semibold">
                    <Quantity value={remaining} target={target} />
                </span>
                <p className="text-[13px] text-slate-500">
                    of {ordered.toLocaleString('en-PH')} ordered
                </p>
            </td>
            <td className="w-52 px-3.5 py-2.25">
                <span className="flex items-center justify-end gap-2">
                    <input
                        value={value}
                        onChange={(event) => onChange(event.target.value)}
                        inputMode="numeric"
                        placeholder="0"
                        data-test="received-now"
                        aria-invalid={problem ? true : undefined}
                        className={cn(deliveryInputClasses, 'w-24 text-right')}
                        aria-label={`Received now: ${group.item_code}`}
                    />
                    {/* Kept when there is no unit, so the boxes line up. */}
                    <span className="min-w-6 text-left text-[13px] text-slate-500">
                        {target && unitWord(receivedNow, target.unit_name)}
                    </span>
                </span>

                {target &&
                    !problem &&
                    receivedNow > 0 &&
                    target.pieces_per_unit > 1 && (
                        <p className="mt-1 text-right text-[13px] font-medium whitespace-nowrap text-green-700">
                            {formatConversion(
                                receivedNow,
                                target.unit_name,
                                target.pieces_per_unit,
                            )}
                        </p>
                    )}
                <InputError
                    className="mt-1 text-right text-[13px]"
                    message={problem ?? undefined}
                />
            </td>
        </tr>
    );
}

/** One short line under an item: its code and where it goes into stock, or that it is not linked. */
function ItemNote({ group }: { group: WaitingItemGroup }) {
    const target = group.stock_target;

    return (
        <p className="text-[13px] text-slate-500">
            {group.item_code}
            {' · '}
            {target ? (
                <>
                    goes into {target.product_name}
                    {target.has_options && ` (${target.variant_label})`}
                    {target.pieces_per_unit > 1 &&
                        ` · 1 ${target.unit_name} = ${target.pieces_per_unit.toLocaleString('en-PH')} pcs`}
                </>
            ) : (
                <span className="font-medium text-amber-700">
                    Not linked to a product: not added to stock ·{' '}
                    <Link
                        href={ItemLinkController.index({
                            query: { search: group.item_code },
                        })}
                        className="underline underline-offset-2"
                    >
                        Link it
                    </Link>
                </span>
            )}
        </p>
    );
}

function Field({
    label,
    error,
    children,
}: {
    label: ReactNode;
    error?: string;
    children: ReactNode;
}) {
    return (
        <label className="grid content-start gap-1.5">
            <span className="text-sm font-medium">{label}</span>
            {children}
            <InputError className="text-[13px]" message={error} />
        </label>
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
