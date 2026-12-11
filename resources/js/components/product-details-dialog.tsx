import { Link } from '@inertiajs/react';
import { Flame, History, Package, Pencil } from 'lucide-react';
import { Fragment, useState } from 'react';
import type { ReactNode } from 'react';
import ProductController from '@/actions/App/Http/Controllers/ProductController';
import EndSaleButton from '@/components/end-sale-button';
import {
    LINE_BUTTON,
    SOLID_BUTTON,
    StatusTag,
    Tabs,
} from '@/components/new-look';
import type { StatusTone } from '@/components/new-look';
import {
    GroupRow,
    WINDOW,
    WindowFailed,
    WindowLoading,
    WindowTable,
    WindowTop,
} from '@/components/new-look-window';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/dialog';
import { formatDateOrdered, formatPeso } from '@/lib/format';
import { isOutOfStock } from '@/lib/product-stock';
import { counted, formatUnits } from '@/lib/units';
import { cn } from '@/lib/utils';
import { groupVariants } from '@/lib/variant-groups';
import type {
    ProductDetails,
    ProductListItem,
    ProductStatus,
    ReorderStatus,
} from '@/types';

type DetailsVariant = ProductDetails['variants'][number];

/** The sizes or colors a list opened the window for. */
type OnlyList = 'draft' | 'low' | 'out';

const statusTones: Record<ProductStatus, StatusTone> = {
    draft: 'grey',
    preorder: 'blue',
    available: 'green',
    on_sale: 'red',
};

const stockTones: Record<ReorderStatus, StatusTone> = {
    out_of_stock: 'red',
    reorder: 'amber',
    on_order: 'blue',
    ok: 'green',
};

/** The switch between the sizes of the list and all of them. */
const listLabels: Record<OnlyList, string> = {
    draft: 'Draft',
    low: 'To Reorder',
    out: 'Out of Stock',
};

const COLUMNS = 7;

/**
 * A product's status. From the Draft list, a product in the store shows the
 * Draft sizes or colors it is listed for; in the store with nothing left it
 * is "Out of stock", not "Available".
 */
export function ProductTag({
    product,
    draftPart,
}: {
    product: ProductListItem;
    draftPart: boolean;
}) {
    if (draftPart) {
        return <StatusTag tone="grey">Draft</StatusTag>;
    }

    if (isOutOfStock(product)) {
        return <StatusTag tone="red">Out of stock</StatusTag>;
    }

    return (
        <StatusTag tone={statusTones[product.status]}>
            {product.status_label}
        </StatusTag>
    );
}

/**
 * A product's View window on All Products (the new look, 11 Dec 2026, from
 * the approved pictures): the product with its status, 4 key numbers, each
 * size or color with its stock, Reorder Point, suggested order and price
 * (grouped by Program), and the buttons at the bottom. Opened from Reorder
 * now, Out of stock or Draft, it lists those sizes first, with a switch to
 * see all of them.
 */
export default function ProductDetailsDialog({
    open,
    product,
    details,
    failed,
    only = null,
    onRetry,
    onClose,
    onPutOnSale,
    onShowHistory,
}: {
    open: boolean;
    /** Kept while the window closes, so it does not go empty first. */
    product: ProductListItem | null;
    /** Undefined while loading, null if it could not be found. */
    details: ProductDetails | null | undefined;
    /** The details could not be loaded, e.g. without internet. */
    failed: boolean;
    /** Opened from the Draft, Reorder now or Out of stock list. */
    only?: OnlyList | null;
    onRetry: () => void;
    onClose: () => void;
    onPutOnSale: () => void;
    /** Opens the product's Stock History on this page. */
    onShowHistory: () => void;
}) {
    return (
        <Dialog open={open} onOpenChange={(isOpen) => !isOpen && onClose()}>
            <DialogContent className={cn(WINDOW, 'sm:max-w-240')}>
                {product && (
                    <ProductBody
                        // Another product opens on its list's sizes again.
                        key={product.id}
                        product={product}
                        details={details}
                        failed={failed}
                        only={only}
                        onRetry={onRetry}
                        onClose={onClose}
                        onPutOnSale={onPutOnSale}
                        onShowHistory={onShowHistory}
                    />
                )}
            </DialogContent>
        </Dialog>
    );
}

function ProductBody({
    product,
    details,
    failed,
    only,
    onRetry,
    onClose,
    onPutOnSale,
    onShowHistory,
}: {
    product: ProductListItem;
    details: ProductDetails | null | undefined;
    failed: boolean;
    only: OnlyList | null;
    onRetry: () => void;
    onClose: () => void;
    onPutOnSale: () => void;
    onShowHistory: () => void;
}) {
    const [allSizes, setAllSizes] = useState(false);

    // From the Draft list, a product in the store shows only its Draft part.
    const draftPart = only === 'draft' && product.status !== 'draft';
    const canSell =
        !draftPart &&
        (product.status === 'on_sale' ||
            (product.status === 'available' && product.stock_on_hand > 0));
    const variants = details?.variants ?? [];
    const listed =
        only === null || (only === 'draft' && !draftPart)
            ? variants
            : variants.filter((variant) => isInList(variant, only));
    const shown = allSizes ? variants : listed;
    const hasOptions = variants.some((variant) => variant.label !== null);
    const watched = details?.watched_for_low_stock ?? false;

    return (
        <>
            <WindowTop
                icon={Package}
                title={
                    <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                        {product.name}
                        <ProductTag product={product} draftPart={draftPart} />
                    </span>
                }
                detail={[
                    product.category_label,
                    counted(product.variants_count, 'variant', 'variants'),
                ]
                    .filter(Boolean)
                    .join(' · ')}
            />

            <div className="min-h-0 flex-1 overflow-y-auto">
                <dl
                    data-test="product-facts"
                    className="grid grid-cols-2 border-b border-slate-200 tabular-nums sm:grid-cols-4 sm:divide-x sm:divide-slate-200"
                >
                    <Fact
                        label="Student Price"
                        detail={
                            product.sale_ends_at &&
                            `On sale until ${formatDateOrdered(product.sale_ends_at)}`
                        }
                    >
                        <Price product={product} />
                    </Fact>
                    <Fact
                        label="Stock on Hand"
                        detail={
                            !draftPart &&
                            !isOutOfStock(product) && (
                                <StockNotes
                                    out={
                                        variants.filter(
                                            (variant) =>
                                                watched && isOut(variant),
                                        ).length
                                    }
                                    low={variants.filter(isLow).length}
                                />
                            )
                        }
                    >
                        {draftPart ? (
                            formatUnits(product.draft_stock_on_hand, 'Piece')
                        ) : isOutOfStock(product) ? (
                            <span className="text-red-700">Out of stock</span>
                        ) : (
                            formatUnits(product.stock_on_hand, 'Piece')
                        )}
                    </Fact>
                    <Fact
                        label="Safety Stock"
                        detail={watched && hasOptions && 'for each variant'}
                    >
                        {!details
                            ? '—'
                            : watched
                              ? formatUnits(details.low_stock_alert_at, 'Piece')
                              : 'Not watched'}
                    </Fact>
                    <Fact label="Most per Buyer">
                        {!details
                            ? '—'
                            : details.most_per_buyer === null
                              ? 'No limit'
                              : formatUnits(details.most_per_buyer, 'Piece')}
                    </Fact>
                </dl>

                {failed ? (
                    <WindowFailed
                        title="The sizes could not be loaded"
                        onRetry={onRetry}
                    />
                ) : details === undefined ? (
                    <WindowLoading text="Loading the sizes..." />
                ) : shown.length === 0 && listed.length === variants.length ? (
                    <p
                        data-test="no-sizes"
                        className="px-6 py-12 text-center text-sm text-slate-500"
                    >
                        {details === null
                            ? 'This product could not be found. It may have been removed.'
                            : 'No sizes or colors yet.'}
                    </p>
                ) : (
                    <div className="space-y-3 px-6 py-4">
                        {only !== null && listed.length < variants.length && (
                            <Tabs
                                label="Sizes shown"
                                options={[
                                    {
                                        value: 'list',
                                        label: listLabels[only],
                                        count: listed.length,
                                    },
                                    {
                                        value: 'all',
                                        label: 'All Sizes',
                                        count: variants.length,
                                    },
                                ]}
                                value={allSizes ? 'all' : 'list'}
                                testId="sizes"
                                onChange={(value) =>
                                    setAllSizes(value === 'all')
                                }
                            />
                        )}
                        <WindowTable
                            className="min-w-200"
                            headings={
                                <>
                                    <th>{hasOptions ? 'Variant' : 'Item'}</th>
                                    <th>Item Code</th>
                                    <th className="text-right">
                                        Stock on Hand
                                    </th>
                                    <th>Status</th>
                                    <th className="text-right">
                                        Reorder Point
                                    </th>
                                    <th className="text-right">
                                        Suggested Order
                                    </th>
                                    <th className="text-right">Price</th>
                                </>
                            }
                        >
                            {groupVariants(
                                shown.map((variant) => ({
                                    ...variant,
                                    label: variant.label ?? product.name,
                                })),
                            ).map((group) => (
                                <Fragment key={group.name ?? 'all'}>
                                    {group.name && (
                                        <GroupRow
                                            name={group.name}
                                            colSpan={COLUMNS}
                                        />
                                    )}
                                    {group.items.map(({ variant, label }) => (
                                        <VariantRow
                                            key={variant.id}
                                            variant={variant}
                                            label={label}
                                            watched={watched}
                                        />
                                    ))}
                                </Fragment>
                            ))}
                        </WindowTable>
                    </div>
                )}
            </div>

            <footer className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-t border-slate-200 px-6 py-3.5">
                <p className="text-[13px] text-slate-500">
                    {details && (
                        <span className="block">
                            Head Office delivers in{' '}
                            {counted(details.lead_days, 'day', 'days')}
                        </span>
                    )}
                    {product.updated_at && (
                        <span className="block">
                            Updated {formatDateOrdered(product.updated_at)}
                        </span>
                    )}
                </p>
                <div className="flex flex-wrap gap-2">
                    <DialogClose className={FOOT_BUTTON}>Close</DialogClose>
                    {/* Opens Stock History here, without leaving the page. */}
                    <button
                        type="button"
                        data-test="open-history"
                        onClick={onShowHistory}
                        className={FOOT_BUTTON}
                    >
                        <History size={16} />
                        Stock History
                    </button>
                    {product.status === 'on_sale' && (
                        <EndSaleButton
                            newLook
                            productId={product.id}
                            productName={product.name}
                            onEnded={onClose}
                        />
                    )}
                    {canSell && (
                        <button
                            type="button"
                            data-test="put-on-sale"
                            onClick={onPutOnSale}
                            className={FOOT_BUTTON}
                        >
                            <Flame size={16} />
                            {product.status === 'on_sale'
                                ? 'Change Sale'
                                : 'Put on Sale'}
                        </button>
                    )}
                    <Link
                        href={ProductController.edit(product.id)}
                        data-test="edit-product"
                        className={cn(SOLID_BUTTON, 'h-9.5 px-4 text-sm')}
                    >
                        <Pencil size={16} />
                        Edit
                    </Link>
                </div>
            </footer>
        </>
    );
}

const FOOT_BUTTON = cn(LINE_BUTTON, 'h-9.5 px-4 text-sm');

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

/** Whether a size belongs to the list the window was opened from. */
function isInList(variant: DetailsVariant, only: OnlyList): boolean {
    if (only === 'draft') {
        return variant.is_draft;
    }

    if (only === 'low') {
        return isLow(variant);
    }

    return variant.status === 'available' && variant.free_to_sell === 0;
}

/** "1 out of stock · 2 low", for the sizes of the product. */
function StockNotes({ out, low }: { out: number; low: number }) {
    return (
        <>
            {out > 0 && (
                <span className="text-red-700">{out} out of stock</span>
            )}
            {out > 0 && low > 0 && ' · '}
            {low > 0 && <span className="text-amber-700">{low} low</span>}
        </>
    );
}

/**
 * One size or color: its stock, its status (Draft or Preorder; otherwise how
 * its stock is), its Reorder Point, the pieces to order and its price.
 */
function VariantRow({
    variant,
    label,
    watched,
}: {
    variant: DetailsVariant;
    label: string;
    watched: boolean;
}) {
    const { reorder } = variant;
    const out = watched && isOut(variant);

    return (
        <tr
            data-test="variant-row"
            className="border-t border-slate-100 [&>td]:px-3.5 [&>td]:py-2.25"
        >
            <td className="font-semibold whitespace-nowrap">{label}</td>
            <td className="whitespace-nowrap">
                {variant.item_code ?? (
                    <span className="text-slate-500">Not linked</span>
                )}
            </td>
            <td className="text-right whitespace-nowrap">
                <span className="font-semibold">
                    {formatUnits(variant.stock_on_hand, 'Piece')}
                </span>
                {/* Pieces kept for paid preorders are not for sale. */}
                {variant.held_pieces > 0 && (
                    <span className="block text-[13px] text-slate-500">
                        {variant.held_pieces.toLocaleString('en-PH')} held ·{' '}
                        {variant.free_to_sell.toLocaleString('en-PH')} to sell
                    </span>
                )}
            </td>
            <td>
                {variant.is_draft || variant.status === 'preorder' ? (
                    <StatusTag tone={statusTones[variant.status]}>
                        {variant.status_label}
                    </StatusTag>
                ) : out ? (
                    <StatusTag tone="red">Out of stock</StatusTag>
                ) : reorder ? (
                    <StatusTag tone={stockTones[reorder.status]}>
                        {reorder.status_label}
                    </StatusTag>
                ) : (
                    <span className="text-slate-500">Not watched</span>
                )}
            </td>
            <td className="text-right whitespace-nowrap">
                {reorder ? formatUnits(reorder.reorder_point, 'Piece') : '—'}
            </td>
            <td className="text-right whitespace-nowrap">
                {reorder && reorder.suggested > 0 ? (
                    <span className="font-semibold">
                        {formatUnits(reorder.suggested, 'Piece')}
                    </span>
                ) : (
                    <span className="text-slate-400">—</span>
                )}
                {reorder && reorder.suggested > 0 && reorder.on_order > 0 && (
                    <span className="block text-[13px] text-blue-700">
                        {formatUnits(reorder.on_order, 'Piece')} on order
                    </span>
                )}
            </td>
            <td className="text-right whitespace-nowrap">
                {variant.sale_price_centavos !== null && (
                    <span className="mr-1.75 text-slate-400 line-through">
                        {formatPeso(variant.price_centavos)}
                    </span>
                )}
                <span className="font-semibold">
                    {formatPeso(
                        variant.sale_price_centavos ?? variant.price_centavos,
                    )}
                </span>
            </td>
        </tr>
    );
}

/** The price per piece, after the crossed-out normal price when On Sale. */
function Price({ product }: { product: ProductListItem }) {
    const { price_centavos: normal, sale_price_centavos: sale } = product;

    if (normal === null) {
        return <>{product.packs_for_sale.length > 0 ? 'By the pack' : '—'}</>;
    }

    return (
        <>
            {sale !== null &&
                (product.sale_by_variant ? (
                    <span className="text-[13px] font-normal text-slate-500">
                        from{' '}
                    </span>
                ) : (
                    <span className="mr-1.75 font-medium text-slate-400 line-through">
                        {formatPeso(normal)}
                    </span>
                ))}
            {formatPeso(sale ?? normal)}
            <span className="text-[13px] font-normal text-slate-500">
                {' '}
                / pc
            </span>
        </>
    );
}

function Fact({
    label,
    detail,
    children,
}: {
    label: string;
    /** A small line under the figure. */
    detail?: ReactNode;
    children: ReactNode;
}) {
    return (
        <div className="min-w-0 px-6 py-2.75 sm:px-4.5 sm:first:pl-6">
            <dt className="text-[13px] text-slate-500">{label}</dt>
            <dd>
                <span className="block text-base font-semibold">
                    {children}
                </span>
                {detail && (
                    <span className="block text-[13px] text-slate-500">
                        {detail}
                    </span>
                )}
            </dd>
        </div>
    );
}
