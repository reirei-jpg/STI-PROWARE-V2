import { Head, Link, router } from '@inertiajs/react';
import { History, Search } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import ProductStockController from '@/actions/App/Http/Controllers/ProductStockController';
import PageHeader from '@/components/page-header';
import Pagination from '@/components/pagination';
import Panel, { TableHeading, TableScroll } from '@/components/panel';
import { formatUnits } from '@/lib/units';
import { cn, isSameSearch } from '@/lib/utils';
import type { Paginated } from '@/types';

type ProductStockRow = {
    id: number;
    name: string;
    item_code: string | null;
    status_label: string;
    variants_count: number;
    stock: number;
    out_of_stock: number;
    reorder: number;
};

/**
 * Stock In > Stock History (1 Dec 2026): choose a product to see its stock
 * by size or color and every stock entry. Search by name or item code; each
 * row shows the stock on hand and how many sizes or colors are out of stock
 * or at their reorder point.
 */
export default function StockHistoryProducts({
    products,
    filters,
}: {
    products: Paginated<ProductStockRow>;
    filters: { search: string | null };
}) {
    const [search, setSearch] = useState(filters.search ?? '');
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

    return (
        <>
            <Head title="Stock History" />

            <div className="space-y-6">
                <PageHeader
                    title="Stock History"
                    description="Choose a product to see its stock by size or color and every stock entry."
                />

                <Panel>
                    <div className="border-b border-slate-100 px-6 py-4">
                        <label className="flex h-11 w-full items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-slate-400 shadow-sm focus-within:border-blue-400 focus-within:ring-2 focus-within:ring-blue-100 sm:w-72">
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
                            className="max-h-none [&_th]:px-2.5"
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
                                            Out of Stock
                                        </TableHeading>
                                        <TableHeading align="right">
                                            Low Stock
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
                                            onClick={() =>
                                                router.visit(
                                                    ProductStockController.index(
                                                        product.id,
                                                    ),
                                                )
                                            }
                                            className="cursor-pointer border-t border-slate-100 text-sm transition hover:bg-slate-50"
                                        >
                                            <td className="min-w-40 px-2.5 py-4">
                                                <p className="font-black text-slate-900">
                                                    {product.name}
                                                </p>
                                                {product.item_code && (
                                                    <p className="font-mono text-xs font-black whitespace-nowrap text-blue-700">
                                                        {product.item_code}
                                                    </p>
                                                )}
                                            </td>
                                            <td className="px-3 py-4 whitespace-nowrap text-slate-700">
                                                {product.status_label}
                                            </td>
                                            <td className="px-3 py-4 text-right text-slate-700">
                                                {product.variants_count}
                                            </td>
                                            <td className="px-3 py-4 text-right font-black whitespace-nowrap text-slate-900">
                                                {formatUnits(
                                                    product.stock,
                                                    'Piece',
                                                )}
                                            </td>
                                            <td
                                                className={cn(
                                                    'px-2.5 py-4 text-right font-bold',
                                                    product.out_of_stock > 0
                                                        ? 'text-red-600'
                                                        : 'text-slate-300',
                                                )}
                                            >
                                                {product.out_of_stock > 0
                                                    ? product.out_of_stock
                                                    : '—'}
                                            </td>
                                            <td
                                                className={cn(
                                                    'px-2.5 py-4 text-right font-bold',
                                                    product.reorder > 0
                                                        ? 'text-amber-700'
                                                        : 'text-slate-300',
                                                )}
                                            >
                                                {product.reorder > 0
                                                    ? product.reorder
                                                    : '—'}
                                            </td>
                                            <td className="px-3 py-4 text-right">
                                                <Link
                                                    href={ProductStockController.index(
                                                        product.id,
                                                    )}
                                                    onClick={(event) =>
                                                        event.stopPropagation()
                                                    }
                                                    className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 text-sm font-black whitespace-nowrap text-blue-700 transition hover:bg-blue-100"
                                                >
                                                    <History size={15} />
                                                    View History
                                                </Link>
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
        </>
    );
}
