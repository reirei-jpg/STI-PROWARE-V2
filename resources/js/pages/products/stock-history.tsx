import { Head, router } from '@inertiajs/react';
import { History, Search } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import ProductStockController from '@/actions/App/Http/Controllers/ProductStockController';
import PageHeader from '@/components/page-header';
import Pagination from '@/components/pagination';
import Panel, { TableHeading, TableScroll } from '@/components/panel';
import {
    StockDialogHeader,
    StockDialogLoading,
    stockDialogClassName,
} from '@/components/stock-dialog';
import { StockHistoryBody } from '@/components/stock-history-dialog';
import type { ProductHistory } from '@/components/stock-history-dialog';
import { StockProductCells } from '@/components/stock-product-cells';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { isSameSearch } from '@/lib/utils';
import type { Paginated, StockProductRow } from '@/types';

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
                        <StockHistoryBody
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
