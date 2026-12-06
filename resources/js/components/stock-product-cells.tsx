import ProductStatusBadge from '@/components/product-status-badge';
import { formatUnits } from '@/lib/units';
import { cn } from '@/lib/utils';
import type { StockProductRow, StockVariant } from '@/types';

/**
 * A product's row on Stock Adjustments and Stock History (1 Dec 2026): the
 * name and item code, its status as a badge (Out of stock when nothing is
 * left), the variants as a chip, and the pieces on hand with how many sizes
 * are out (red) or low (amber).
 */
export function StockProductCells({ product }: { product: StockProductRow }) {
    const isOut = product.stock <= 0;

    return (
        <>
            <td className="w-full min-w-48 px-2.5 py-4">
                <p className="text-[15px] font-black text-slate-900">
                    {product.name}
                </p>
                {product.item_code && (
                    <p className="mt-0.5 font-mono text-xs font-bold whitespace-nowrap text-blue-700">
                        {product.item_code}
                    </p>
                )}
            </td>
            <td className="px-4 py-4">
                <ProductStatusBadge
                    status={isOut ? 'out_of_stock' : product.status}
                    label={isOut ? 'Out of stock' : product.status_label}
                />
            </td>
            <td className="px-4 py-4 text-right">
                <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-1 text-xs font-black whitespace-nowrap text-slate-700">
                    {product.variants_count}{' '}
                    {product.variants_count === 1 ? 'variant' : 'variants'}
                </span>
            </td>
            <td className="px-4 py-4 text-right whitespace-nowrap">
                <p
                    className={cn(
                        'text-base font-black',
                        isOut ? 'text-red-600' : 'text-slate-900',
                    )}
                >
                    {formatUnits(product.stock, 'Piece')}
                </p>
                {!isOut &&
                    (product.out_of_stock > 0 || product.reorder > 0) && (
                        <p className="mt-0.5 text-xs font-bold">
                            {product.out_of_stock > 0 && (
                                <span className="text-red-600">
                                    {product.out_of_stock} out
                                </span>
                            )}
                            {product.out_of_stock > 0 &&
                                product.reorder > 0 &&
                                ' · '}
                            {product.reorder > 0 && (
                                <span className="text-amber-700">
                                    {product.reorder} low
                                </span>
                            )}
                        </p>
                    )}
            </td>
        </>
    );
}

/** A size's stock status colours (V1's): red out, amber reorder, blue on order, green fine. */
export const stockPillStyles = {
    out_of_stock: 'bg-red-100 text-red-700',
    reorder: 'bg-amber-100 text-amber-800',
    on_order: 'bg-blue-100 text-blue-700',
    ok: 'bg-emerald-100 text-emerald-700',
} as const;

/**
 * A size's stock status as a coloured pill, in V1's colors: red out of
 * stock, amber to reorder, blue on order, green fine.
 */
export function StockPill({ variant }: { variant: StockVariant }) {
    const status =
        variant.stock_on_hand <= 0
            ? 'out_of_stock'
            : (variant.reorder?.status ?? null);

    if (status === null) {
        return <span className="text-slate-300">—</span>;
    }

    return (
        <span
            className={cn(
                'inline-flex rounded-full px-2.5 py-1 text-xs font-black whitespace-nowrap',
                stockPillStyles[status],
            )}
        >
            {status === 'out_of_stock'
                ? 'Out of stock'
                : variant.reorder?.status_label}
        </span>
    );
}

/** The text colour of a size's pieces: red out, amber low. */
export function stockTone(variant: StockVariant): string {
    if (variant.stock_on_hand <= 0) {
        return 'text-red-600';
    }

    return variant.reorder?.status === 'reorder'
        ? 'text-amber-700'
        : 'text-slate-900';
}
