import { Head, router } from '@inertiajs/react';
import { History } from 'lucide-react';
import { useState } from 'react';
import ProductStockController from '@/actions/App/Http/Controllers/ProductStockController';
import { PageTop, SOLID_BUTTON } from '@/components/new-look';
import { StockHistoryWindow } from '@/components/stock-history-dialog';
import type {
    HistoryAsked,
    ProductHistory,
} from '@/components/stock-history-dialog';
import StockProductsBox from '@/components/stock-products-box';
import { cn } from '@/lib/utils';
import type { Paginated, StockProductRow } from '@/types';

/**
 * Stock In > Stock History (the new look, 11 Dec 2026, from the approved
 * pictures): the products with their stock; View History opens a window with
 * the product's sizes (each a filter) and every change to its stock, newest
 * first: received, sold, issued free and adjusted (with the reason), the
 * balance after it and who recorded it.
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
    // A link naming a product (notices, Products, reports) opens its window at once.
    const [opened, setOpened] = useState<StockProductRow | null>(
        history?.row ?? null,
    );
    const [asked, setAsked] = useState<HistoryAsked>({
        variant: history?.variant ?? null,
        page: history?.movements.current_page ?? 1,
    });
    const [loading, setLoading] = useState(false);
    const [failed, setFailed] = useState(false);

    const load = (productId: number, next: HistoryAsked) => {
        const failedToLoad = () => {
            setFailed(true);

            return false;
        };

        setAsked(next);
        setFailed(false);
        setLoading(true);
        router.reload({
            data: {
                product: productId,
                variant: next.variant ?? undefined,
                history_page: next.page > 1 ? next.page : undefined,
            },
            only: ['history'],
            onHttpException: failedToLoad,
            onNetworkError: failedToLoad,
            onFinish: () => setLoading(false),
        });
    };

    const open = (product: StockProductRow) => {
        setOpened(product);
        load(product.id, { variant: null, page: 1 });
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
            // Nothing is shown from it, so there is nothing to say if it fails.
            onHttpException: () => false,
            onNetworkError: () => false,
        });
    };

    return (
        <>
            <Head title="Stock History" />

            <div className="space-y-3.5">
                <PageTop title="Stock History" />

                <StockProductsBox
                    products={products}
                    search={filters.search}
                    address={ProductStockController.choose().url}
                    onRowClick={open}
                    buttons={(product) => (
                        <button
                            type="button"
                            data-test="view-history"
                            onClick={(event) => {
                                event.stopPropagation();
                                open(product);
                            }}
                            aria-label={`View the stock history of ${product.name}`}
                            className={cn(SOLID_BUTTON, 'h-8 px-3 text-[13px]')}
                        >
                            <History size={14} />
                            View History
                        </button>
                    )}
                />
            </div>

            <StockHistoryWindow
                open={opened !== null}
                row={opened}
                // Another product's history (from before) counts as loading.
                history={
                    opened && history?.product.id === opened.id ? history : null
                }
                asked={asked}
                loading={loading}
                failed={failed}
                onAsk={(next) => opened && load(opened.id, next)}
                onClose={close}
            />
        </>
    );
}

StockHistoryProducts.layout = { newLook: true };
