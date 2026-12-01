import { useHttp } from '@inertiajs/react';
import { History } from 'lucide-react';
import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import ProductStockController from '@/actions/App/Http/Controllers/ProductStockController';
import { TableHeading } from '@/components/panel';
import {
    primaryButtonClassName,
    secondaryButtonClassName,
    StockDialogFooter,
    StockDialogHeader,
    StockDialogLoading,
    stockDialogClassName,
} from '@/components/stock-dialog';
import { stockTone } from '@/components/stock-product-cells';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/dialog';
import { formatDateOrdered } from '@/lib/format';
import { formatUnits } from '@/lib/units';
import { cn } from '@/lib/utils';
import { groupVariants } from '@/lib/variant-groups';
import type {
    Paginated,
    StockMovementRow,
    StockProduct,
    StockProductRow,
    StockVariant,
} from '@/types';

/** What the Stock History pop-up shows. */
export type ProductHistory = {
    /** The product's row in the list (for the pop-up's top). */
    row: StockProductRow | null;
    product: StockProduct;
    variants: StockVariant[];
    /** The size shown; null for every size. */
    variant: number | null;
    movements: Paginated<StockMovementRow>;
};

/** The same words as Stock Movements. */
const entryLabels: Record<string, string> = {
    delivery: 'Received',
    sale: 'Sale',
    order_cancelled: 'Order Cancelled',
    release_undone: 'Release Undone',
    converted_to_held: 'Reserved for Order',
    free_promo: 'Issued Free',
    correction: 'Adjustment',
};

/**
 * The Stock History pop-up opened in place (1 Dec 2026), e.g. from a
 * product on Products: the same pop-up as Stock In > Stock History, loading
 * its own data, without leaving the page.
 */
export default function StockHistoryDialog({
    productId,
    onClose,
}: {
    /** The product to show; null when closed. */
    productId: number | null;
    onClose: () => void;
}) {
    const http = useHttp<Record<string, never>, ProductHistory>({});
    const [history, setHistory] = useState<ProductHistory | null>(null);
    const [failed, setFailed] = useState(false);

    const load = (id: number, variant: number | null, page: number) => {
        setFailed(false);
        const query = new URLSearchParams();

        if (variant !== null) {
            query.set('variant', String(variant));
        }

        if (page > 1) {
            query.set('page', String(page));
        }

        const url = ProductStockController.show(id).url;

        void http
            .get(query.size > 0 ? `?${query.toString()}` : url, {
                onSuccess: (response) => setHistory(response),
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
    };

    useEffect(() => {
        if (productId === null) {
            return;
        }

        setHistory(null);
        load(productId, null, 1);
        // Load once per opened product; http changes on every render.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [productId]);

    // Another product's history (from before) counts as loading.
    const shown =
        productId !== null && history?.product.id === productId
            ? history
            : null;

    return (
        <Dialog
            open={productId !== null}
            onOpenChange={(isOpen) => !isOpen && onClose()}
        >
            <DialogContent className={stockDialogClassName}>
                {shown?.row && (
                    <StockDialogHeader
                        icon={History}
                        label="Stock History"
                        product={shown.row}
                    />
                )}
                {failed ? (
                    <p className="px-6 py-16 text-center text-sm font-bold text-red-600">
                        The stock history could not be loaded. Close this and
                        try again.
                    </p>
                ) : shown === null ? (
                    <StockDialogLoading text="Loading the stock history…" />
                ) : (
                    <StockHistoryBody
                        history={shown}
                        onShow={(variant, page) =>
                            load(shown.product.id, variant, page)
                        }
                    />
                )}
            </DialogContent>
        </Dialog>
    );
}

export function StockHistoryBody({
    history,
    onShow,
}: {
    history: ProductHistory;
    onShow: (variant: number | null, page: number) => void;
}) {
    const { product, variants, variant, movements } = history;
    const variantChips = product.has_options ? variants : [];
    const groups = groupVariants(variantChips);
    // Not grouped (only sizes or colors): All and the sizes on one row.
    const grouped = groups[0]?.name != null;

    return (
        <>
            {variantChips.length > 0 && (
                <div
                    className={cn(
                        'max-h-48 shrink-0 overflow-y-auto border-b border-slate-100 px-6 py-3',
                        grouped ? 'space-y-3' : 'flex flex-wrap gap-2',
                    )}
                >
                    <Chip
                        active={variant === null}
                        onClick={() => onShow(null, 1)}
                    >
                        <span>All</span>
                        <span className="font-black">
                            {formatUnits(product.stock_on_hand, 'Piece')}
                        </span>
                    </Chip>
                    {/* With a Program (or another option), one row per group (1 Dec 2026). */}
                    {groups.map((group) => (
                        <div
                            key={group.name ?? 'all'}
                            className={
                                grouped
                                    ? 'flex flex-col gap-2 sm:flex-row sm:items-start'
                                    : 'contents'
                            }
                        >
                            {group.name && (
                                <p className="pt-1.5 text-base font-black text-blue-800 sm:w-52 sm:shrink-0">
                                    {group.name}
                                </p>
                            )}
                            <div
                                className={
                                    grouped
                                        ? 'flex flex-wrap gap-2'
                                        : 'contents'
                                }
                            >
                                {group.items.map(
                                    ({ variant: option, label }) => (
                                        <Chip
                                            key={option.id}
                                            active={variant === option.id}
                                            onClick={() => onShow(option.id, 1)}
                                        >
                                            <span>{label}</span>
                                            <span
                                                className={cn(
                                                    'font-black',
                                                    stockTone(option),
                                                )}
                                            >
                                                {formatUnits(
                                                    option.stock_on_hand,
                                                    'Piece',
                                                )}
                                            </span>
                                        </Chip>
                                    ),
                                )}
                            </div>
                        </div>
                    ))}
                </div>
            )}

            <div className="min-h-0 overflow-y-auto">
                {movements.data.length === 0 ? (
                    <p className="px-6 py-16 text-center text-sm font-bold text-slate-500">
                        No change to this stock yet.
                    </p>
                ) : (
                    <table className="w-full text-sm [&_th]:py-2.5">
                        <thead className="sticky top-0 bg-slate-50">
                            <tr>
                                <TableHeading>Date</TableHeading>
                                {product.has_options && (
                                    <TableHeading>Variant</TableHeading>
                                )}
                                <TableHeading>Entry</TableHeading>
                                <TableHeading align="right">
                                    Pieces
                                </TableHeading>
                                <TableHeading align="right">
                                    Balance
                                </TableHeading>
                                <TableHeading>Recorded By</TableHeading>
                            </tr>
                        </thead>
                        <tbody>
                            {movements.data.map((movement) => (
                                <tr
                                    key={movement.id}
                                    className="border-t border-slate-100 align-top"
                                >
                                    <td className="px-5 py-2.5 whitespace-nowrap text-slate-700">
                                        {/* Date and time on one line, so a whole page fits. */}
                                        {movement.created_at && (
                                            <>
                                                {formatDateOrdered(
                                                    movement.created_at,
                                                )}
                                                <span className="ml-2 text-xs text-slate-500">
                                                    {new Date(
                                                        movement.created_at,
                                                    ).toLocaleTimeString(
                                                        'en-PH',
                                                        {
                                                            hour: 'numeric',
                                                            minute: '2-digit',
                                                        },
                                                    )}
                                                </span>
                                            </>
                                        )}
                                    </td>
                                    {product.has_options && (
                                        <td className="px-5 py-2.5 font-bold whitespace-nowrap text-slate-900">
                                            {movement.variant_label}
                                        </td>
                                    )}
                                    <td className="px-5 py-2.5">
                                        <Entry movement={movement} />
                                    </td>
                                    <td
                                        className={cn(
                                            'px-5 py-2.5 text-right font-black whitespace-nowrap',
                                            movement.quantity > 0
                                                ? 'text-emerald-700'
                                                : 'text-red-600',
                                        )}
                                    >
                                        {movement.quantity > 0 ? '+' : '−'}
                                        {Math.abs(
                                            movement.quantity,
                                        ).toLocaleString('en-PH')}
                                    </td>
                                    <td className="px-5 py-2.5 text-right whitespace-nowrap text-slate-700">
                                        {formatUnits(
                                            movement.balance_after,
                                            'Piece',
                                        )}
                                    </td>
                                    <td className="px-5 py-2.5 text-slate-700">
                                        {movement.recorded_by ?? '—'}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </div>

            <StockDialogFooter
                info={
                    movements.total === 0
                        ? 'No entries'
                        : `${movements.from}–${movements.to} of ${movements.total.toLocaleString('en-PH')} ${movements.total === 1 ? 'entry' : 'entries'}`
                }
            >
                <button
                    type="button"
                    disabled={movements.current_page <= 1}
                    onClick={() => onShow(variant, movements.current_page - 1)}
                    className={secondaryButtonClassName}
                >
                    Previous
                </button>
                <button
                    type="button"
                    disabled={movements.current_page >= movements.last_page}
                    onClick={() => onShow(variant, movements.current_page + 1)}
                    className={secondaryButtonClassName}
                >
                    Next
                </button>
                <DialogClose className={primaryButtonClassName}>
                    Close
                </DialogClose>
            </StockDialogFooter>
        </>
    );
}

function Chip({
    active,
    onClick,
    children,
}: {
    active: boolean;
    onClick: () => void;
    children: ReactNode;
}) {
    return (
        <button
            type="button"
            onClick={onClick}
            aria-pressed={active}
            className={cn(
                'inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-sm font-bold transition',
                active
                    ? 'border-[#0D6EFD] bg-blue-50 text-blue-800 ring-2 ring-blue-100'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300',
            )}
        >
            {children}
        </button>
    );
}

/**
 * What happened, in the words of Stock Movements: "Adjustment · Recount"
 * with what was typed, "Received" with the eStore order and receipt, or
 * "Sale" with the order and buyer.
 */
function Entry({ movement }: { movement: StockMovementRow }) {
    const detail = [
        movement.order &&
            `${movement.order.number} · ${movement.order.student_name}`,
        movement.delivery &&
            [
                movement.delivery.order_number &&
                    `Order #${movement.delivery.order_number}`,
                movement.delivery.sales_invoice_number &&
                    `SI # ${movement.delivery.sales_invoice_number}`,
            ]
                .filter(Boolean)
                .join(' · '),
        movement.note && `“${movement.note}”`,
    ].filter(Boolean);

    // The name and its details on one line, so a whole page fits.
    return (
        <p>
            <span className="font-black text-slate-900">
                {entryLabels[movement.type] ?? movement.type_label}
                {movement.reason_label && ` · ${movement.reason_label}`}
            </span>
            {detail.length > 0 && (
                <span className="ml-2 text-xs text-slate-500">
                    {detail.join(' · ')}
                </span>
            )}
        </p>
    );
}
