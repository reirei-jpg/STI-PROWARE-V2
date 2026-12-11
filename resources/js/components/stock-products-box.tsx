import { router, usePage } from '@inertiajs/react';
import { Boxes, SearchX } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import InputError from '@/components/input-error';
import {
    BOX,
    NothingHere,
    SearchBar,
    SOLID_BUTTON,
    StatusTag,
} from '@/components/new-look';
import type { StatusTone } from '@/components/new-look';
import Pagination from '@/components/pagination';
import { TableScroll } from '@/components/panel';
import { counted, formatUnits } from '@/lib/units';
import { cn, isSameSearch } from '@/lib/utils';
import type { Paginated, ProductStatus, StockProductRow } from '@/types';

const SEARCH_LABEL = 'Search product or item code';

const productTones: Record<ProductStatus, StatusTone> = {
    draft: 'grey',
    preorder: 'amber',
    available: 'green',
    on_sale: 'red',
};

/** "PR43S01-01 · 11 pcs on hand · 3 variants", under a window's title. */
export function productSummary(product: StockProductRow): string {
    return [
        product.item_code,
        `${formatUnits(product.stock, 'Piece')} on hand`,
        counted(product.variants_count, 'variant', 'variants'),
    ]
        .filter(Boolean)
        .join(' · ');
}

/**
 * The products with their stock in one box, with the search on top: Stock
 * Adjustments and Stock History (the new look, 11 Dec 2026).
 */
export default function StockProductsBox({
    products,
    search: shownSearch,
    address,
    buttons,
    onRowClick,
}: {
    products: Paginated<StockProductRow>;
    /** What the products shown were searched by. */
    search: string | null;
    /** The page's own address, to search on. */
    address: string;
    /** The buttons of a product, at the end of its row. */
    buttons: (product: StockProductRow) => ReactNode;
    /** When the whole row can be clicked. */
    onRowClick?: (product: StockProductRow) => void;
}) {
    const { errors } = usePage<{ errors: Record<string, string> }>().props;
    const [search, setSearch] = useState(shownSearch ?? '');
    const [loading, setLoading] = useState(false);
    const firstRender = useRef(true);

    const show = (typed: string) =>
        router.get(
            address,
            typed.trim() === '' ? {} : { search: typed.trim() },
            {
                preserveState: true,
                preserveScroll: true,
                replace: true,
                onStart: () => setLoading(true),
                onFinish: () => setLoading(false),
            },
        );

    // Search as the user types, after a short pause.
    useEffect(() => {
        if (firstRender.current) {
            firstRender.current = false;

            return;
        }

        if (isSameSearch(search, shownSearch)) {
            return;
        }

        const timer = window.setTimeout(() => show(search), 400);

        return () => window.clearTimeout(timer);
        // Only the typed search starts a new search.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [search]);

    return (
        <section className={BOX}>
            <div className="space-y-3 px-4.5 py-3">
                <SearchBar
                    value={search}
                    onChange={setSearch}
                    loading={loading}
                    found={
                        isSameSearch(search, shownSearch)
                            ? products.total
                            : null
                    }
                    maxLength={120}
                    placeholder={SEARCH_LABEL}
                    label={SEARCH_LABEL}
                />
                <InputError message={errors.search} />
            </div>

            <div
                aria-busy={loading}
                className={cn(
                    'overflow-hidden rounded-b-[21px] border-t border-slate-200 transition-opacity',
                    loading && 'pointer-events-none opacity-50',
                )}
            >
                {products.data.length > 0 ? (
                    <>
                        <TableScroll
                            stickyActions
                            className="max-h-none [&_tbody_td:last-child]:shadow-none [&_tbody_tr:hover_td:last-child]:bg-slate-50 [&_thead_th]:shadow-none"
                        >
                            <table className="w-full min-w-180 text-sm tabular-nums">
                                <thead>
                                    <tr className="text-left text-[13px] text-slate-500 [&>th]:px-3.5 [&>th]:py-2.25 [&>th]:font-medium [&>th]:whitespace-nowrap [&>th:first-child]:pl-4.5 [&>th:last-child]:pr-4.5">
                                        <th>Product</th>
                                        <th>Status</th>
                                        <th>Variants</th>
                                        <th className="text-right">
                                            Stock on Hand
                                        </th>
                                        <th>
                                            <span className="sr-only">
                                                Actions
                                            </span>
                                        </th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {products.data.map((product) => (
                                        <ProductLine
                                            key={product.id}
                                            product={product}
                                            onClick={
                                                onRowClick &&
                                                (() => onRowClick(product))
                                            }
                                        >
                                            {buttons(product)}
                                        </ProductLine>
                                    ))}
                                </tbody>
                            </table>
                        </TableScroll>
                        <Pagination pagination={products} itemName="products" />
                    </>
                ) : shownSearch ? (
                    <NothingHere
                        icon={SearchX}
                        title={`No products match "${shownSearch}"`}
                        detail="Check the product name or item code typed."
                    >
                        <button
                            type="button"
                            data-test="clear-search"
                            onClick={() => {
                                setSearch('');
                                show('');
                            }}
                            className={cn(
                                SOLID_BUTTON,
                                'mt-4 h-9 px-3.75 text-sm',
                            )}
                        >
                            Clear search
                        </button>
                    </NothingHere>
                ) : (
                    <NothingHere
                        icon={Boxes}
                        title="No products yet"
                        detail="A product appears here once it is added in All Products."
                    />
                )}
            </div>
        </section>
    );
}

/** One product: its name and code, status, variants, pieces, and its buttons. */
function ProductLine({
    product,
    onClick,
    children,
}: {
    product: StockProductRow;
    onClick?: () => void;
    children: ReactNode;
}) {
    const isOut = product.stock <= 0;

    return (
        <tr
            data-test="product-row"
            onClick={onClick}
            className={cn(
                'border-t border-slate-200 transition hover:bg-slate-50 [&>td]:px-3.5 [&>td]:py-2.25 [&>td:first-child]:pl-4.5 [&>td:last-child]:pr-4.5',
                onClick && 'cursor-pointer',
            )}
        >
            <td>
                <span className="block font-semibold">{product.name}</span>
                {product.item_code && (
                    <span className="block text-[13px] whitespace-nowrap text-slate-500">
                        {product.item_code}
                    </span>
                )}
            </td>
            <td>
                <StatusTag tone={isOut ? 'red' : productTones[product.status]}>
                    {isOut ? 'Out of stock' : product.status_label}
                </StatusTag>
            </td>
            <td className="whitespace-nowrap">
                {counted(product.variants_count, 'variant', 'variants')}
            </td>
            <td className="text-right whitespace-nowrap">
                <span
                    className={cn(
                        'block font-semibold',
                        isOut && 'text-red-700',
                    )}
                >
                    {formatUnits(product.stock, 'Piece')}
                </span>
                {!isOut &&
                    (product.out_of_stock > 0 || product.reorder > 0) && (
                        <span className="block text-[13px] font-medium">
                            {product.out_of_stock > 0 && (
                                <span className="text-red-700">
                                    {product.out_of_stock} out
                                </span>
                            )}
                            {product.out_of_stock > 0 &&
                                product.reorder > 0 && (
                                    <span className="text-slate-400"> · </span>
                                )}
                            {product.reorder > 0 && (
                                <span className="text-amber-700">
                                    {product.reorder} low
                                </span>
                            )}
                        </span>
                    )}
            </td>
            <td>
                <div className="flex justify-end gap-2">{children}</div>
            </td>
        </tr>
    );
}
