import { Boxes, LoaderCircle, RotateCw, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { LINE_BUTTON } from '@/components/new-look';
import { TableScroll } from '@/components/panel';
import {
    Dialog,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { formatPeso } from '@/lib/format';
import { formatUnits } from '@/lib/units';
import { cn } from '@/lib/utils';
import type { ItemOrdered, PurchaseOrderTotals } from '@/types';

/** "10 pcs", "5 Packs", or just the number while not linked to a product. */
function quantity(value: number, unitName: string | null): string {
    return unitName
        ? formatUnits(value, unitName)
        : value.toLocaleString('en-PH');
}

/**
 * What Total QTY Ordered is made of (the new look, 11 Dec 2026): every item
 * of the listed orders, added up per Item Code, the most ordered first, with
 * how many were for preorders and how many are the Specialist's own order.
 * The list's totals are on the right of the title.
 */
export default function ItemsOrderedDialog({
    open,
    items,
    failed,
    scope,
    totals,
    onRetry,
    onClose,
}: {
    open: boolean;
    /** Undefined while it loads. */
    items: ItemOrdered[] | undefined;
    /** It could not be loaded: Try again is offered. */
    failed: boolean;
    /** The chosen card, e.g. "All Orders". */
    scope: string;
    totals: PurchaseOrderTotals;
    onRetry: () => void;
    onClose: () => void;
}) {
    return (
        <Dialog open={open} onOpenChange={(isOpen) => !isOpen && onClose()}>
            <DialogContent className="flex max-h-[90vh] flex-col gap-0 overflow-hidden rounded-[22px] border-slate-200 p-0 sm:max-w-5xl [&>button:last-child]:hidden">
                <div className="flex items-start gap-4 border-b border-slate-200 px-6 py-4.5">
                    <div className="flex flex-1 flex-wrap items-center gap-x-6 gap-y-3">
                        <div className="mr-auto flex items-start gap-3">
                            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-slate-100">
                                <Boxes size={21} />
                            </span>
                            <div>
                                <DialogTitle className="text-lg font-semibold">
                                    Total QTY Ordered, by item
                                </DialogTitle>
                                <DialogDescription className="text-sm text-slate-500">
                                    {scope} · the most ordered first
                                </DialogDescription>
                            </div>
                        </div>
                        <TotalBox
                            label="Pieces Ordered"
                            value={formatUnits(
                                totals.total_qty_ordered,
                                'Piece',
                            )}
                        />
                        <TotalBox
                            label="Head Office Cost"
                            value={formatPeso(totals.total_amount_centavos)}
                        />
                    </div>
                    <DialogClose className="flex size-10 shrink-0 items-center justify-center rounded-xl text-slate-400 transition hover:bg-slate-100 hover:text-slate-700">
                        <X size={20} />
                        <span className="sr-only">Close</span>
                    </DialogClose>
                </div>

                {failed ? (
                    <div
                        role="alert"
                        className="flex flex-col items-center gap-3 px-6 py-16 text-center text-sm font-medium text-red-700"
                    >
                        The items could not be loaded. Check the connection,
                        then try again.
                        <button
                            type="button"
                            onClick={onRetry}
                            className={cn(
                                LINE_BUTTON,
                                'h-8.5 px-3 text-[13.5px]',
                            )}
                        >
                            <RotateCw size={14} />
                            Try again
                        </button>
                    </div>
                ) : items === undefined ? (
                    <div className="flex flex-col items-center gap-3 py-16 text-sm text-slate-500">
                        <LoaderCircle size={26} className="animate-spin" />
                        Loading the items...
                    </div>
                ) : items.length === 0 ? (
                    <p className="py-16 text-center text-sm text-slate-500">
                        No items ordered.
                    </p>
                ) : (
                    <TableScroll className="max-h-none min-h-0 flex-1">
                        <table className="w-full min-w-200 text-sm tabular-nums">
                            <thead>
                                <tr className="text-[13px] text-slate-500 [&>th]:px-3.5 [&>th]:py-2.25 [&>th]:text-right [&>th]:font-medium [&>th]:whitespace-nowrap [&>th:first-child]:pl-6 [&>th:first-child]:text-left [&>th:last-child]:pr-6">
                                    <th>Item</th>
                                    <th>Preorders</th>
                                    <th>Own order</th>
                                    <th>Total ordered</th>
                                    <th>Received</th>
                                    <th>Remaining</th>
                                </tr>
                            </thead>
                            <tbody>
                                {items.map((item) => (
                                    <tr
                                        key={item.item_code}
                                        data-test="item-ordered"
                                        className="border-t border-slate-100 first:border-t-0 [&>td]:px-3.5 [&>td]:py-2.25 [&>td:first-child]:pl-6 [&>td:last-child]:pr-6"
                                    >
                                        <td>
                                            <p className="font-semibold">
                                                {item.description}
                                            </p>
                                            <p className="text-[13px] text-slate-500">
                                                {item.item_code} · on{' '}
                                                {item.orders_count}{' '}
                                                {item.orders_count === 1
                                                    ? 'order'
                                                    : 'orders'}
                                            </p>
                                        </td>
                                        <Amount
                                            value={item.preorder_quantity}
                                            unitName={item.unit_name}
                                            bold
                                        >
                                            {item.partly_tracked && (
                                                <span className="block text-xs font-normal text-slate-500">
                                                    older POs not counted
                                                </span>
                                            )}
                                        </Amount>
                                        <Amount
                                            value={item.own_quantity}
                                            unitName={item.unit_name}
                                        />
                                        <Amount
                                            value={item.quantity_ordered}
                                            unitName={item.unit_name}
                                            bold
                                        />
                                        <Amount
                                            value={item.quantity_received}
                                            unitName={item.unit_name}
                                            bold
                                            className="text-green-700"
                                        />
                                        <Amount
                                            value={item.quantity_remaining}
                                            unitName={item.unit_name}
                                            bold
                                            className="text-amber-700"
                                        />
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </TableScroll>
                )}

                <div className="flex justify-end border-t border-slate-200 px-6 py-3.5">
                    <DialogClose
                        className={cn(LINE_BUTTON, 'h-9.5 px-4 text-sm')}
                    >
                        Close
                    </DialogClose>
                </div>
            </DialogContent>
        </Dialog>
    );
}

/** One quantity; none is grey, and a dash when it was not kept yet. */
function Amount({
    value,
    unitName,
    bold = false,
    className,
    children,
}: {
    value: number | null;
    unitName: string | null;
    bold?: boolean;
    className?: string;
    children?: ReactNode;
}) {
    return (
        <td
            className={cn(
                'text-right whitespace-nowrap',
                value ? [bold && 'font-semibold', className] : 'text-slate-400',
            )}
        >
            {value === null ? '—' : quantity(value, unitName)}
            {children}
        </td>
    );
}

function TotalBox({ label, value }: { label: string; value: string }) {
    return (
        <div className="sm:text-right">
            <p className="text-[13px] text-slate-500">{label}</p>
            <p className="text-base font-semibold whitespace-nowrap tabular-nums">
                {value}
            </p>
        </div>
    );
}
