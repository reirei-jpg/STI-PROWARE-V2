import { Link } from '@inertiajs/react';
import { Boxes, Flame, Package, Pencil } from 'lucide-react';
import { Fragment, useState } from 'react';
import type { ReactNode } from 'react';
import ProductController from '@/actions/App/Http/Controllers/ProductController';
import EndSaleButton from '@/components/end-sale-button';
import ProductStatusBadge from '@/components/product-status-badge';
import { stockPillStyles } from '@/components/stock-product-cells';
import {
    primaryButtonClassName,
    secondaryButtonClassName,
    StockDialogFooter,
    StockDialogLoading,
    StockDialogTop,
    stockDialogClassName,
} from '@/components/stock-dialog';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/dialog';
import { formatDateOrdered, formatPeso } from '@/lib/format';
import { formatUnits } from '@/lib/units';
import { isOutOfStock } from '@/lib/product-stock';
import { cn } from '@/lib/utils';
import { groupVariants } from '@/lib/variant-groups';
import type { ProductDetails, ProductListItem } from '@/types';

type DetailsVariant = ProductDetails['variants'][number];

/** The sizes or colors a list opened the pop-up for. */
type OnlyList = 'draft' | 'low' | 'out';

/**
 * A product's View pop-up on All Products (6 Dec 2026, the user's approved
 * picture), in the same look as the Stock In pop-ups: the product with its
 * status, 4 key numbers, each size or color with its stock, Reorder Point,
 * suggested order and price (grouped by Program), and the buttons at the
 * bottom. Opened from Reorder now, Out of stock or Draft, it lists those
 * sizes first, with a switch to see all of them.
 */
export default function ProductDetailsDialog({
    product,
    details,
    onClose,
    onPutOnSale,
    onShowHistory,
    only = null,
}: {
    /** The row that was opened; null when the popup is closed. */
    product: ProductListItem | null;
    /** Undefined while loading, null if it could not be found. */
    details: ProductDetails | null | undefined;
    onClose: () => void;
    onPutOnSale: (productId: number) => void;
    /** Opens the product's Stock History pop-up on this page. */
    onShowHistory: (productId: number) => void;
    /** Opened from the Draft, Reorder now or Out of stock list. */
    only?: OnlyList | null;
}) {
    // The product whose All Sizes is on; any other product opens on its list's sizes.
    const [allSizesFor, setAllSizesFor] = useState<number | null>(null);
    const showAll = product !== null && allSizesFor === product.id;
    const setShowAll = (all: boolean) =>
        setAllSizesFor(all && product !== null ? product.id : null);

    // From the Draft list, a product in the store shows only its Draft part.
    const draftPart =
        only === 'draft' && product !== null && product.status !== 'draft';
    const canSell =
        !draftPart &&
        product !== null &&
        (product.status === 'on_sale' ||
            (product.status === 'available' && product.stock_on_hand > 0));
    const loaded = details !== null && details !== undefined;
    const variants = loaded ? details.variants : [];
    const listed =
        only === null || (only === 'draft' && !draftPart)
            ? variants
            : variants.filter((variant) => isInList(variant, only));
    const shown = showAll ? variants : listed;
    const canSwitch = loaded && listed.length < variants.length;
    const hasOptions = variants.some((variant) => variant.label !== null);
    const watched = loaded && details.watched_for_low_stock;
    const lowCount = variants.filter((variant) => isLow(variant)).length;
    const outCount = variants.filter(
        (variant) => watched && isOut(variant),
    ).length;
    const columns = 7;

    return (
        <Dialog
            open={product !== null}
            onOpenChange={(open) => !open && onClose()}
        >
            <DialogContent className={stockDialogClassName}>
                {product && (
                    <>
                        <StockDialogTop
                            icon={Package}
                            label="Product"
                            title={product.name}
                            badge={
                                draftPart ? (
                                    <ProductStatusBadge
                                        status="draft"
                                        label="Draft"
                                    />
                                ) : isOutOfStock(product) ? (
                                    <ProductStatusBadge
                                        status="out_of_stock"
                                        label="Out of stock"
                                    />
                                ) : (
                                    <ProductStatusBadge
                                        status={product.status}
                                        label={product.status_label}
                                    />
                                )
                            }
                            subtitle={[
                                product.category_label,
                                `${formatUnits(draftPart ? product.draft_stock_on_hand : product.stock_on_hand, 'Piece')} on hand`,
                                `${product.variants_count} ${product.variants_count === 1 ? 'variant' : 'variants'}`,
                            ]
                                .filter(Boolean)
                                .join(' · ')}
                        />

                        <div className="min-h-0 overflow-y-auto">
                            <dl className="grid grid-cols-2 border-b border-slate-100 bg-slate-50/60 sm:grid-cols-4 sm:divide-x sm:divide-slate-100">
                                <Fact label="Student Price">
                                    <Price product={product} />
                                </Fact>
                                <Fact label="Stock on Hand">
                                    {draftPart ? (
                                        <span className="text-slate-500">
                                            {formatUnits(
                                                product.draft_stock_on_hand,
                                                'Piece',
                                            )}
                                        </span>
                                    ) : isOutOfStock(product) ? (
                                        <span className="text-red-600">
                                            Out of stock
                                        </span>
                                    ) : (
                                        <>
                                            <span
                                                className={cn(
                                                    lowCount > 0 &&
                                                        'text-amber-700',
                                                )}
                                            >
                                                {formatUnits(
                                                    product.stock_on_hand,
                                                    'Piece',
                                                )}
                                            </span>
                                            {outCount > 0 && (
                                                <span className="text-xs font-bold text-red-600">
                                                    {' '}
                                                    · {outCount} out
                                                </span>
                                            )}
                                            {lowCount > 0 && (
                                                <span className="text-xs font-bold text-amber-700">
                                                    {' '}
                                                    · {lowCount} low
                                                </span>
                                            )}
                                        </>
                                    )}
                                </Fact>
                                <Fact label="Safety Stock">
                                    {!loaded ? (
                                        '…'
                                    ) : !details.watched_for_low_stock ? (
                                        'Not watched'
                                    ) : (
                                        <>
                                            {formatUnits(
                                                details.low_stock_alert_at,
                                                'Piece',
                                            )}
                                            {hasOptions && (
                                                <span className="text-xs font-bold text-slate-500">
                                                    {' '}
                                                    each
                                                </span>
                                            )}
                                        </>
                                    )}
                                </Fact>
                                <Fact label="Most per Buyer">
                                    {!loaded
                                        ? '…'
                                        : details.most_per_buyer === null
                                          ? 'No limit'
                                          : formatUnits(
                                                details.most_per_buyer,
                                                'Piece',
                                            )}
                                </Fact>
                            </dl>

                            {product.sale_ends_at && (
                                <p className="mx-6 mt-3 rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">
                                    <b>On sale until</b>{' '}
                                    {formatDateOrdered(product.sale_ends_at)}
                                    {product.price_centavos !== null &&
                                        product.sale_price_centavos !== null &&
                                        !product.sale_by_variant && (
                                            <>
                                                {' · '}
                                                {formatPeso(
                                                    product.price_centavos,
                                                )}{' '}
                                                →{' '}
                                                <b>
                                                    {formatPeso(
                                                        product.sale_price_centavos,
                                                    )}
                                                </b>
                                            </>
                                        )}
                                </p>
                            )}

                            <div className="flex flex-wrap items-center justify-between gap-2 px-6 pt-3 pb-2">
                                <h3 className="text-xs font-black tracking-wide text-slate-500 uppercase">
                                    {showAll || listed === variants
                                        ? hasOptions
                                            ? 'Stock per Size / Color'
                                            : 'Stock'
                                        : listTitle(only, draftPart)}
                                </h3>
                                {canSwitch && only !== null && (
                                    <div
                                        className="flex gap-1 rounded-xl bg-slate-100 p-1"
                                        role="group"
                                        aria-label="Sizes shown"
                                    >
                                        <SwitchButton
                                            chosen={!showAll}
                                            onClick={() => setShowAll(false)}
                                        >
                                            {switchLabel(only)} ({listed.length}
                                            )
                                        </SwitchButton>
                                        <SwitchButton
                                            chosen={showAll}
                                            onClick={() => setShowAll(true)}
                                        >
                                            All Sizes ({variants.length})
                                        </SwitchButton>
                                    </div>
                                )}
                            </div>

                            {details === undefined ? (
                                <StockDialogLoading text="Loading the sizes…" />
                            ) : details === null ? (
                                <p className="px-6 pb-6 text-sm text-slate-500">
                                    This product could not be found.
                                </p>
                            ) : shown.length === 0 ? (
                                <p className="flex items-center gap-2 px-6 pb-6 text-sm text-slate-500">
                                    <Package size={16} />
                                    No sizes or colors yet.
                                </p>
                            ) : (
                                <table className="w-full text-sm">
                                    <thead className="sticky top-0 bg-slate-50">
                                        <tr>
                                            <Heading>
                                                {hasOptions
                                                    ? 'Variant'
                                                    : 'Item'}
                                            </Heading>
                                            <Heading>Item Code</Heading>
                                            <Heading right>
                                                Stock on Hand
                                            </Heading>
                                            <Heading>Status</Heading>
                                            <Heading right>
                                                Reorder Point
                                            </Heading>
                                            <Heading right>
                                                Suggested Order
                                            </Heading>
                                            <Heading right>Price</Heading>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {groupVariants(
                                            shown.map((variant) => ({
                                                ...variant,
                                                label:
                                                    variant.label ??
                                                    product.name,
                                            })),
                                        ).map((group) => (
                                            <Fragment key={group.name ?? 'all'}>
                                                {group.name && (
                                                    <tr className="border-t border-slate-100 bg-blue-50/40">
                                                        <td
                                                            colSpan={columns}
                                                            className="px-5 py-2 text-base font-black text-blue-800"
                                                        >
                                                            {group.name}
                                                        </td>
                                                    </tr>
                                                )}
                                                {group.items.map(
                                                    ({ variant, label }) => (
                                                        <VariantRow
                                                            key={variant.id}
                                                            variant={variant}
                                                            label={label}
                                                            indented={
                                                                group.name !==
                                                                null
                                                            }
                                                            watched={watched}
                                                        />
                                                    ),
                                                )}
                                            </Fragment>
                                        ))}
                                    </tbody>
                                </table>
                            )}
                        </div>

                        <StockDialogFooter
                            info={
                                loaded
                                    ? [
                                          `Head Office delivers in ${details.lead_days} ${details.lead_days === 1 ? 'day' : 'days'}`,
                                          product.updated_at &&
                                              `Updated ${formatDateOrdered(product.updated_at)}`,
                                      ]
                                          .filter(Boolean)
                                          .join(' · ')
                                    : ''
                            }
                        >
                            <DialogClose className={secondaryButtonClassName}>
                                Close
                            </DialogClose>
                            {/* Opens the Stock History pop-up here, without leaving Products. */}
                            <button
                                type="button"
                                onClick={() => onShowHistory(product.id)}
                                className={secondaryButtonClassName}
                            >
                                <Boxes size={16} />
                                Stock History
                            </button>
                            {canSell && (
                                <button
                                    type="button"
                                    onClick={() => onPutOnSale(product.id)}
                                    className="inline-flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm font-black text-red-700 transition hover:bg-red-100"
                                >
                                    <Flame size={16} />
                                    {product.status === 'on_sale'
                                        ? 'Change Sale'
                                        : 'Put on Sale'}
                                </button>
                            )}
                            {product.status === 'on_sale' && (
                                <EndSaleButton
                                    productId={product.id}
                                    productName={product.name}
                                    onEnded={onClose}
                                    className="h-auto px-4 py-2.5"
                                />
                            )}
                            <Link
                                href={ProductController.edit(product.id)}
                                className={primaryButtonClassName}
                            >
                                <Pencil size={16} />
                                Edit
                            </Link>
                        </StockDialogFooter>
                    </>
                )}
            </DialogContent>
        </Dialog>
    );
}

/** A Draft is not sold yet, so it is never out of stock or low. */
function isOut(variant: DetailsVariant): boolean {
    return !variant.is_draft && variant.free_to_sell === 0;
}

function isLow(variant: DetailsVariant): boolean {
    return (
        variant.reorder !== null &&
        variant.free_to_sell > 0 &&
        variant.free_to_sell <= variant.reorder.reorder_point
    );
}

/** Whether a size belongs to the list the pop-up was opened from. */
function isInList(variant: DetailsVariant, only: OnlyList): boolean {
    if (only === 'draft') {
        return variant.is_draft;
    }

    if (only === 'low') {
        return isLow(variant);
    }

    return variant.status === 'available' && variant.free_to_sell === 0;
}

function listTitle(only: OnlyList | null, draftPart: boolean): string {
    if (draftPart || only === 'draft') {
        return 'Draft Sizes / Colors';
    }

    return only === 'out'
        ? 'Sizes / Colors Out of Stock'
        : 'Sizes / Colors to Reorder';
}

function switchLabel(only: OnlyList): string {
    return only === 'low'
        ? 'To Reorder'
        : only === 'out'
          ? 'Out of Stock'
          : 'Draft';
}

/**
 * One size or color: its stock (red out, amber low), its status (Draft and
 * Preorder as badges; otherwise its stock status in V1's colors), its
 * Reorder Point, the pieces to order and its price.
 */
function VariantRow({
    variant,
    label,
    indented,
    watched,
}: {
    variant: DetailsVariant;
    label: string;
    indented: boolean;
    watched: boolean;
}) {
    const out = watched && isOut(variant);
    const low = !out && isLow(variant);
    const stockStatus = out
        ? 'out_of_stock'
        : (variant.reorder?.status ?? null);

    return (
        <tr className="border-t border-slate-100">
            <td
                className={cn(
                    'py-2.5 pr-4 font-bold whitespace-nowrap text-slate-900',
                    indented ? 'pl-10' : 'pl-5',
                )}
            >
                {label}
            </td>
            <td className="px-3 py-2.5 font-mono text-xs whitespace-nowrap text-slate-600">
                {variant.item_code ?? 'Not linked'}
            </td>
            <NumberCell
                className={cn(
                    'font-black',
                    out
                        ? 'text-red-600'
                        : low
                          ? 'text-amber-700'
                          : 'text-slate-900',
                )}
            >
                {formatUnits(variant.stock_on_hand, 'Piece')}
                {/* Pieces kept for paid preorders are not for sale. */}
                {variant.held_pieces > 0 && (
                    <p className="text-xs font-semibold text-slate-500">
                        {variant.held_pieces.toLocaleString('en-PH')} held ·{' '}
                        {variant.free_to_sell.toLocaleString('en-PH')} to sell
                    </p>
                )}
            </NumberCell>
            <td className="px-3 py-2.5">
                {variant.is_draft || variant.status === 'preorder' ? (
                    <ProductStatusBadge
                        status={variant.status}
                        label={variant.status_label}
                    />
                ) : stockStatus === null ? (
                    <span className="text-xs text-slate-400">Not watched</span>
                ) : (
                    <span
                        className={cn(
                            'inline-flex rounded-full px-2.5 py-1 text-xs font-black whitespace-nowrap',
                            stockPillStyles[stockStatus],
                        )}
                    >
                        {stockStatus === 'out_of_stock'
                            ? 'Out of stock'
                            : variant.reorder?.status_label}
                    </span>
                )}
            </td>
            <NumberCell className="text-slate-600">
                {variant.reorder
                    ? formatUnits(variant.reorder.reorder_point, 'Piece')
                    : '—'}
            </NumberCell>
            <NumberCell>
                {variant.reorder && variant.reorder.suggested > 0 ? (
                    <>
                        <span className="font-black text-slate-900">
                            {formatUnits(variant.reorder.suggested, 'Piece')}
                        </span>
                        {variant.reorder.on_order > 0 && (
                            <p className="text-xs font-bold text-blue-700">
                                {formatUnits(variant.reorder.on_order, 'Piece')}{' '}
                                on order
                            </p>
                        )}
                    </>
                ) : (
                    <span className="text-slate-400">—</span>
                )}
            </NumberCell>
            <NumberCell>
                {variant.price_centavos === null ? (
                    '—'
                ) : variant.sale_price_centavos !== null ? (
                    <>
                        <span className="mr-1.5 text-xs text-red-600 line-through">
                            {formatPeso(variant.price_centavos)}
                        </span>
                        <span className="font-black text-slate-900">
                            {formatPeso(variant.sale_price_centavos)}
                        </span>
                    </>
                ) : (
                    formatPeso(variant.price_centavos)
                )}
            </NumberCell>
        </tr>
    );
}

/** The price per piece, with the sale price when On Sale. */
function Price({ product }: { product: ProductListItem }) {
    if (product.price_centavos === null) {
        return <>{product.packs_for_sale.length > 0 ? 'By the pack' : '—'}</>;
    }

    if (product.sale_price_centavos !== null) {
        return (
            <>
                {product.sale_by_variant ? (
                    <span className="mr-1 text-xs font-semibold text-slate-500">
                        from
                    </span>
                ) : (
                    <span className="mr-1.5 text-xs text-red-600 line-through">
                        {formatPeso(product.price_centavos)}
                    </span>
                )}
                <span className="text-slate-900">
                    {formatPeso(product.sale_price_centavos)}
                </span>
                <span className="text-xs font-semibold text-slate-500">
                    {' '}
                    / pc
                </span>
            </>
        );
    }

    return (
        <>
            {formatPeso(product.price_centavos)}
            <span className="text-xs font-semibold text-slate-500"> / pc</span>
        </>
    );
}

function SwitchButton({
    chosen,
    onClick,
    children,
}: {
    chosen: boolean;
    onClick: () => void;
    children: ReactNode;
}) {
    return (
        <button
            type="button"
            onClick={onClick}
            aria-pressed={chosen}
            className={cn(
                'rounded-lg px-3 py-1 text-xs font-black transition',
                chosen
                    ? 'bg-white text-blue-700 shadow-sm'
                    : 'text-slate-500 hover:text-slate-700',
            )}
        >
            {children}
        </button>
    );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div className="px-6 py-3">
            <dt className="text-[11px] font-black tracking-wide text-slate-400 uppercase">
                {label}
            </dt>
            <dd className="mt-0.5 text-[15px] font-black text-slate-900">
                {children}
            </dd>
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
                'px-3 py-2.5 text-xs font-black tracking-wide whitespace-nowrap text-slate-500 uppercase first:pl-5 last:pr-6',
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
                'px-3 py-2.5 text-right whitespace-nowrap tabular-nums last:pr-6',
                className,
            )}
        >
            {children}
        </td>
    );
}
