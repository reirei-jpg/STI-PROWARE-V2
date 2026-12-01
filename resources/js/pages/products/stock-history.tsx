import { Head, router } from '@inertiajs/react';
import { History, Search } from 'lucide-react';
import type { ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';
import ProductStockController from '@/actions/App/Http/Controllers/ProductStockController';
import PageHeader from '@/components/page-header';
import Pagination from '@/components/pagination';
import Panel, { TableHeading, TableScroll } from '@/components/panel';
import {
    primaryButtonClassName,
    secondaryButtonClassName,
    StockDialogFooter,
    StockDialogHeader,
    StockDialogLoading,
    stockDialogClassName,
} from '@/components/stock-dialog';
import { StockProductCells, stockTone } from '@/components/stock-product-cells';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/dialog';
import { formatDateOrdered } from '@/lib/format';
import { formatUnits } from '@/lib/units';
import { cn, isSameSearch } from '@/lib/utils';
import { groupVariants } from '@/lib/variant-groups';
import type {
    Paginated,
    StockMovementRow,
    StockProduct,
    StockProductRow,
    StockVariant,
} from '@/types';

type ProductHistory = {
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
 * Stock In > Stock History (1 Dec 2026): the products with their stock;
 * View History opens a pop-up with the product's sizes (each a filter) and
 * every change to its stock, newest first: received, sold, issued free and
 * adjusted (with the reason), the balance after it and who recorded it.
 */
export default function StockHistoryProducts({
    products,
    filters,
    history,
}: {
    products: Paginated<StockProductRow>;
    filters: { search: string | null };
    history?: ProductHistory | null;
}) {
    const [search, setSearch] = useState(filters.search ?? '');
    // A link naming a product (notices, Products, reports) opens its pop-up at once.
    const [opened, setOpened] = useState<StockProductRow | null>(
        history?.row ?? null,
    );
    const firstRender = useRef(true);

    // Search as the user types, after a short pause.
    useEffect(() => {
        if (firstRender.current) {
            firstRender.current = false;

            return;
        }

        if (isSameSearch(search, filters.search)) {
            return;
        }

        const timer = window.setTimeout(
            () =>
                router.get(
                    ProductStockController.choose().url,
                    search.trim() === '' ? {} : { search: search.trim() },
                    {
                        preserveState: true,
                        preserveScroll: true,
                        replace: true,
                    },
                ),
            400,
        );

        return () => window.clearTimeout(timer);
        // Only the typed search starts a new search.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [search]);

    const load = (productId: number, variant: number | null, page: number) =>
        router.reload({
            data: {
                product: productId,
                variant: variant ?? undefined,
                history_page: page > 1 ? page : undefined,
            },
            only: ['history'],
        });

    const open = (product: StockProductRow) => {
        setOpened(product);
        load(product.id, null, 1);
    };

    // Closing drops the product from the address, so a reload shows the list only.
    const close = () => {
        setOpened(null);
        router.reload({
            data: {
                product: undefined,
                variant: undefined,
                history_page: undefined,
            },
            only: ['history'],
        });
    };

    // Another product's history (from before) counts as loading.
    const shown = opened && history?.product.id === opened.id ? history : null;

    return (
        <>
            <Head title="Stock History" />

            <div className="space-y-6">
                <PageHeader
                    title="Stock History"
                    description="Every change to a product's stock: received, sold, issued free and adjusted, with who recorded it."
                />

                <Panel>
                    <div className="border-b border-slate-100 px-6 py-4">
                        <label className="flex h-11 w-full items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-slate-400 shadow-sm focus-within:border-blue-400 focus-within:ring-2 focus-within:ring-blue-100 sm:w-80">
                            <Search size={18} className="shrink-0" />
                            <input
                                type="search"
                                maxLength={120}
                                value={search}
                                onChange={(event) =>
                                    setSearch(event.target.value)
                                }
                                placeholder="Search product or item code"
                                className="w-full min-w-0 bg-transparent text-sm font-semibold text-slate-800 outline-none placeholder:font-normal placeholder:text-slate-400"
                                aria-label="Search product or item code"
                            />
                        </label>
                    </div>

                    {products.data.length === 0 ? (
                        <div className="px-6 py-16 text-center">
                            <History
                                size={44}
                                className="mx-auto text-slate-300"
                            />
                            <p className="mt-4 text-lg font-black text-slate-800">
                                {filters.search
                                    ? 'No product matches the search'
                                    : 'No product yet'}
                            </p>
                        </div>
                    ) : (
                        <TableScroll
                            stickyActions
                            className="max-h-none [&_th]:px-4 [&_th:first-child]:px-2.5"
                        >
                            <table className="w-full min-w-180">
                                <thead className="bg-slate-50">
                                    <tr>
                                        <TableHeading>Product</TableHeading>
                                        <TableHeading>Status</TableHeading>
                                        <TableHeading align="right">
                                            Variants
                                        </TableHeading>
                                        <TableHeading align="right">
                                            Stock on Hand
                                        </TableHeading>
                                        <TableHeading align="right">
                                            Actions
                                        </TableHeading>
                                    </tr>
                                </thead>
                                <tbody>
                                    {products.data.map((product) => (
                                        <tr
                                            key={product.id}
                                            onClick={() => open(product)}
                                            className="cursor-pointer border-t border-slate-100 text-sm transition hover:bg-blue-50/40"
                                        >
                                            <StockProductCells
                                                product={product}
                                            />
                                            <td className="px-2.5 py-4 text-right">
                                                <button
                                                    type="button"
                                                    onClick={(event) => {
                                                        event.stopPropagation();
                                                        open(product);
                                                    }}
                                                    className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 text-sm font-black whitespace-nowrap text-blue-700 transition hover:bg-blue-100"
                                                >
                                                    <History size={15} />
                                                    View History
                                                </button>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </TableScroll>
                    )}
                    <Pagination pagination={products} itemName="products" />
                </Panel>
            </div>

            <Dialog
                open={opened !== null}
                onOpenChange={(isOpen) => !isOpen && close()}
            >
                <DialogContent className={stockDialogClassName}>
                    {opened && (
                        <StockDialogHeader
                            icon={History}
                            label="Stock History"
                            product={opened}
                        />
                    )}

                    {shown === null ? (
                        <StockDialogLoading text="Loading the stock history…" />
                    ) : (
                        <HistoryBody
                            history={shown}
                            onShow={(variant, page) =>
                                load(shown.product.id, variant, page)
                            }
                        />
                    )}
                </DialogContent>
            </Dialog>
        </>
    );
}

function HistoryBody({
    history,
    onShow,
}: {
    history: ProductHistory;
    onShow: (variant: number | null, page: number) => void;
}) {
    const { product, variants, variant, movements } = history;
    const variantChips = product.has_options ? variants : [];

    return (
        <>
            {variantChips.length > 0 && (
                <div className="max-h-64 space-y-3 overflow-y-auto border-b border-slate-100 px-6 py-4">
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
                    {groupVariants(variantChips).map((group) => (
                        <div
                            key={group.name ?? 'all'}
                            className="flex flex-col gap-2 sm:flex-row sm:items-start"
                        >
                            {group.name && (
                                <p className="pt-1.5 text-base font-black text-blue-800 sm:w-52 sm:shrink-0">
                                    {group.name}
                                </p>
                            )}
                            <div className="flex flex-wrap gap-2">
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
                    <table className="w-full text-sm">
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
                                    <td className="px-5 py-3 whitespace-nowrap text-slate-700">
                                        {movement.created_at && (
                                            <>
                                                <p>
                                                    {formatDateOrdered(
                                                        movement.created_at,
                                                    )}
                                                </p>
                                                <p className="text-xs text-slate-500">
                                                    {new Date(
                                                        movement.created_at,
                                                    ).toLocaleTimeString(
                                                        'en-PH',
                                                        {
                                                            hour: 'numeric',
                                                            minute: '2-digit',
                                                        },
                                                    )}
                                                </p>
                                            </>
                                        )}
                                    </td>
                                    {product.has_options && (
                                        <td className="px-5 py-3 font-bold whitespace-nowrap text-slate-900">
                                            {movement.variant_label}
                                        </td>
                                    )}
                                    <td className="px-5 py-3">
                                        <Entry movement={movement} />
                                    </td>
                                    <td
                                        className={cn(
                                            'px-5 py-3 text-right font-black whitespace-nowrap',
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
                                    <td className="px-5 py-3 text-right whitespace-nowrap text-slate-700">
                                        {formatUnits(
                                            movement.balance_after,
                                            'Piece',
                                        )}
                                    </td>
                                    <td className="px-5 py-3 text-slate-700">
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
                'inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-bold transition',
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

    return (
        <div>
            <p className="font-black text-slate-900">
                {entryLabels[movement.type] ?? movement.type_label}
                {movement.reason_label && ` · ${movement.reason_label}`}
            </p>
            {detail.map((line) => (
                <p key={String(line)} className="mt-0.5 text-xs text-slate-500">
                    {line}
                </p>
            ))}
        </div>
    );
}
