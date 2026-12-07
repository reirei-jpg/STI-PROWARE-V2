import { Head, Link, router } from '@inertiajs/react';
import {
    CalendarDays,
    Eye,
    Hourglass,
    PackageX,
    Package,
    Plus,
    Search,
    TriangleAlert,
    X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import ProductController from '@/actions/App/Http/Controllers/ProductController';
import PageHeader from '@/components/page-header';
import Pagination from '@/components/pagination';
import Panel, { TableHeading, TableScroll } from '@/components/panel';
import ProductDetailsDialog from '@/components/product-details-dialog';
import StockHistoryDialog from '@/components/stock-history-dialog';
import ProductStatusBadge from '@/components/product-status-badge';
import { isOutOfStock } from '@/lib/product-stock';
import { openCalendar } from '@/lib/open-calendar';
import { monthBefore } from '@/lib/dates';
import PutOnSaleDialog from '@/components/put-on-sale-dialog';
import { formatDateOrdered, formatPeso } from '@/lib/format';
import { isSameSearch } from '@/lib/utils';
import type {
    Paginated,
    ProductDetails,
    ProductFilters,
    ProductListItem,
    ProductStatus,
    SlowMovingRule,
    VariantStatus,
} from '@/types';

const primaryButtonClasses =
    'inline-flex items-center justify-center gap-2 rounded-xl bg-[#0D6EFD] px-5 py-3 text-sm font-black text-white shadow-lg shadow-blue-500/20 transition hover:bg-blue-700';

const statusChips: { value: ProductStatus | null; label: string }[] = [
    { value: null, label: 'All' },
    { value: 'draft', label: 'Draft' },
    { value: 'preorder', label: 'Preorder' },
    { value: 'available', label: 'Available' },
    { value: 'on_sale', label: 'On Sale' },
];

function filterQuery(filters: ProductFilters): Record<string, string> {
    const query: Record<string, string> = {};

    if (filters.search) {
        query.search = filters.search;
    }

    if (filters.status) {
        query.status = filters.status;
    }

    if (filters.stock) {
        query.stock = filters.stock;
    }

    // Slow-moving starts at the review period and All slow; other choices are kept in the address.
    if (filters.stock === 'slow') {
        if (filters.slow === 'days') {
            query.slow_days = String(filters.slow_days);
        } else if (filters.slow && filters.slow !== 'review') {
            query.slow = filters.slow;
        }

        if (filters.slow === 'range' && filters.slow_from) {
            query.slow_from = filters.slow_from;

            if (filters.slow_to) {
                query.slow_to = filters.slow_to;
            }
        }

        if (filters.sold && filters.sold !== 'all') {
            query.sold = filters.sold;
        }
    }

    return query;
}

export default function ProductsIndex({
    products,
    filters,
    lowStockCount,
    outOfStockCount,
    slowMovingCount,
    slowMoving,
    details,
}: {
    products: Paginated<ProductListItem>;
    filters: ProductFilters;
    /** Shared codes that arrived but are not split by variant yet. */
    lowStockCount: number;
    outOfStockCount: number;
    slowMovingCount: number;
    slowMoving: SlowMovingRule;
    /** The product opened in View Details, loaded when it opens. */
    details?: ProductDetails | null;
}) {
    const [search, setSearch] = useState(filters.search ?? '');

    // The Draft list shows only the Draft part of a product whose other
    // sizes or colors are in the store.
    const showsDraftPart = (product: ProductListItem): boolean =>
        filters.status === 'draft' && product.status !== 'draft';
    const [selling, setSelling] = useState<number | null>(null);
    const [viewingId, setViewingId] = useState<number | null>(null);
    // The product whose Stock History pop-up is open.
    const [historyId, setHistoryId] = useState<number | null>(null);
    const viewing =
        products.data.find((product) => product.id === viewingId) ?? null;
    const isFiltered =
        filters.search !== null ||
        filters.status !== null ||
        filters.stock !== null;
    const firstRender = useRef(true);

    const showList = (next: ProductFilters) => {
        router.get(ProductController.index().url, filterQuery(next), {
            preserveState: true,
            preserveScroll: true,
            replace: true,
        });
    };

    // Search as the Specialist types, after a short pause.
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
                showList({
                    ...filters,
                    search: search.trim() === '' ? null : search.trim(),
                }),
            400,
        );

        return () => window.clearTimeout(timer);
        // Only the typed text should trigger a search.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [search]);

    // The popup opens at once and fills in when its details arrive.
    const openDetails = (productId: number) => {
        setViewingId(productId);
        router.reload({ data: { details: productId }, only: ['details'] });
    };

    return (
        <>
            <Head title="All Products" />

            <div className="space-y-7">
                <PageHeader
                    title="All Products"
                    description="Merchandise students see on the storefront. Set each product as Draft, Preorder, Available or On Sale."
                />

                <Panel>
                    <div className="space-y-4 border-b border-slate-100 px-6 py-5">
                        <div className="flex flex-wrap items-center gap-2">
                            {statusChips.map((chip) => (
                                <button
                                    key={chip.label}
                                    type="button"
                                    // One button at a time: a status turns off
                                    // Low stock, Out of stock and Slow-moving.
                                    onClick={() =>
                                        showList({
                                            ...filters,
                                            status: chip.value,
                                            stock: null,
                                        })
                                    }
                                    className={`rounded-xl px-4 py-2.5 text-xs font-bold transition ${
                                        filters.status === chip.value &&
                                        filters.stock === null
                                            ? 'bg-blue-600 text-white'
                                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                                    }`}
                                >
                                    {chip.label}
                                </button>
                            ))}
                            <span className="mx-1 hidden h-6 w-px bg-slate-200 sm:block" />
                            <button
                                type="button"
                                onClick={() =>
                                    showList({
                                        ...filters,
                                        status: null,
                                        stock:
                                            filters.stock === 'low'
                                                ? null
                                                : 'low',
                                    })
                                }
                                aria-pressed={filters.stock === 'low'}
                                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold transition ${
                                    filters.stock === 'low'
                                        ? 'bg-amber-500 text-white'
                                        : 'bg-amber-50 text-amber-800 hover:bg-amber-100'
                                }`}
                            >
                                <TriangleAlert size={14} />
                                Reorder now
                                <span
                                    className={`rounded-full px-1.5 text-[11px] font-black ${
                                        filters.stock === 'low'
                                            ? 'bg-white/25'
                                            : 'bg-amber-100'
                                    }`}
                                >
                                    {lowStockCount.toLocaleString('en-PH')}
                                </span>
                            </button>
                            <button
                                type="button"
                                onClick={() =>
                                    showList({
                                        ...filters,
                                        status: null,
                                        stock:
                                            filters.stock === 'out'
                                                ? null
                                                : 'out',
                                    })
                                }
                                aria-pressed={filters.stock === 'out'}
                                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold transition ${
                                    filters.stock === 'out'
                                        ? 'bg-red-600 text-white'
                                        : 'bg-red-50 text-red-700 hover:bg-red-100'
                                }`}
                            >
                                <PackageX size={14} />
                                Out of stock
                                <span
                                    className={`rounded-full px-1.5 text-[11px] font-black ${
                                        filters.stock === 'out'
                                            ? 'bg-white/25'
                                            : 'bg-red-100'
                                    }`}
                                >
                                    {outOfStockCount.toLocaleString('en-PH')}
                                </span>
                            </button>
                            <button
                                type="button"
                                onClick={() =>
                                    showList({
                                        ...filters,
                                        status: null,
                                        stock:
                                            filters.stock === 'slow'
                                                ? null
                                                : 'slow',
                                    })
                                }
                                aria-pressed={filters.stock === 'slow'}
                                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold transition ${
                                    filters.stock === 'slow'
                                        ? 'bg-red-500 text-white'
                                        : 'bg-red-50 text-red-700 hover:bg-red-100'
                                }`}
                            >
                                <Hourglass size={14} />
                                Slow-moving
                                <span
                                    className={`rounded-full px-1.5 text-[11px] font-black ${
                                        filters.stock === 'slow'
                                            ? 'bg-white/25'
                                            : 'bg-red-100'
                                    }`}
                                >
                                    {slowMovingCount.toLocaleString('en-PH')}
                                </span>
                            </button>
                        </div>
                        {/* The search under the filter buttons, on the left (1 Dec 2026). */}
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                            <label className="flex h-11 w-full items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-slate-400 shadow-sm focus-within:border-blue-400 focus-within:ring-2 focus-within:ring-blue-100 sm:w-80">
                                <Search size={18} className="shrink-0" />
                                <input
                                    type="search"
                                    maxLength={120}
                                    value={search}
                                    onChange={(event) =>
                                        setSearch(event.target.value)
                                    }
                                    placeholder="Search by product name"
                                    className="w-full min-w-0 bg-transparent text-sm font-semibold text-slate-800 outline-none placeholder:font-normal placeholder:text-slate-400"
                                    aria-label="Search by product name"
                                />
                            </label>
                        </div>
                    </div>
                    {/* Slow-moving: Period and Sold on one thin bar (6 Dec 2026). */}
                    {filters.stock === 'slow' && (
                        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-red-100 bg-red-50 px-6 py-2.5 text-xs text-red-900">
                            <div className="flex flex-wrap items-center gap-1.5">
                                <span className="mr-1 font-black">Period:</span>
                                {(
                                    [
                                        [
                                            'review',
                                            counted(slowMoving.days, 'day'),
                                        ],
                                        ['week', '1 week'],
                                        ['month', '1 month'],
                                        ['year', '1 year'],
                                    ] as const
                                ).map(([value, label]) => (
                                    <button
                                        key={value}
                                        type="button"
                                        onClick={() =>
                                            showList({
                                                ...filters,
                                                slow: value,
                                                slow_from: null,
                                                slow_to: null,
                                            })
                                        }
                                        aria-pressed={filters.slow === value}
                                        className={chipClasses(
                                            filters.slow === value,
                                        )}
                                    >
                                        {label}
                                    </button>
                                ))}
                                <span
                                    className={`inline-flex flex-wrap items-center gap-2 rounded-lg px-2.5 py-1 text-xs font-black ${
                                        filters.slow === 'range'
                                            ? 'bg-red-600 text-white'
                                            : 'border border-red-200 bg-white text-red-700'
                                    }`}
                                >
                                    <CalendarDays size={14} />
                                    {/* Clicking the word or the box opens the calendar. */}
                                    <label className="inline-flex cursor-pointer items-center gap-2">
                                        From
                                        <input
                                            type="date"
                                            onClick={openCalendar}
                                            value={filters.slow_from ?? ''}
                                            max={today}
                                            onChange={(event) =>
                                                event.target.value !== '' &&
                                                showList({
                                                    ...filters,
                                                    slow: 'range',
                                                    slow_from:
                                                        event.target.value,
                                                    // A To day before the new From day is cleared.
                                                    slow_to:
                                                        filters.slow_to &&
                                                        filters.slow_to >=
                                                            event.target.value
                                                            ? filters.slow_to
                                                            : null,
                                                })
                                            }
                                            aria-label="From this day"
                                            className="cursor-pointer rounded-md border border-red-200 bg-white px-2 py-0.5 text-xs font-bold text-slate-800 outline-none"
                                        />
                                    </label>
                                    <label className="inline-flex cursor-pointer items-center gap-2">
                                        To
                                        <input
                                            type="date"
                                            onClick={openCalendar}
                                            value={filters.slow_to ?? ''}
                                            min={filters.slow_from ?? undefined}
                                            max={today}
                                            onChange={(event) =>
                                                event.target.value !== '' &&
                                                showList({
                                                    ...filters,
                                                    slow: 'range',
                                                    // Picked first: From is one month before, to change if needed.
                                                    slow_from:
                                                        filters.slow_from &&
                                                        filters.slow_from <=
                                                            event.target.value
                                                            ? filters.slow_from
                                                            : monthBefore(
                                                                  event.target
                                                                      .value,
                                                              ),
                                                    slow_to: event.target.value,
                                                })
                                            }
                                            aria-label="To this day"
                                            className="cursor-pointer rounded-md border border-red-200 bg-white px-2 py-0.5 text-xs font-bold text-slate-800 outline-none"
                                        />
                                    </label>
                                </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                                <span className="mr-1 font-black">Sold:</span>
                                {soldChoices(slowMoving).map(
                                    ([value, label]) => (
                                        <button
                                            key={value}
                                            type="button"
                                            onClick={() =>
                                                showList({
                                                    ...filters,
                                                    sold: value,
                                                })
                                            }
                                            aria-pressed={
                                                (filters.sold ?? 'all') ===
                                                value
                                            }
                                            className={chipClasses(
                                                (filters.sold ?? 'all') ===
                                                    value,
                                            )}
                                        >
                                            {label}
                                        </button>
                                    ),
                                )}
                            </div>
                        </div>
                    )}
                    {/* One line under the filters says what the chosen stock list shows. */}
                    {filters.stock !== null && (
                        <p className="border-b border-slate-100 px-6 py-2 text-xs text-slate-500">
                            {stockListNote(filters.stock, slowMoving.pieces)}
                        </p>
                    )}
                    {products.data.length === 0 ? (
                        <div className="px-6 py-16 text-center">
                            <Package
                                size={44}
                                className="mx-auto text-slate-300"
                            />
                            <h3 className="mt-4 text-lg font-black text-slate-800">
                                {filters.stock === 'slow'
                                    ? 'No slow-moving products in this time'
                                    : isFiltered
                                      ? 'No products match your search or filter'
                                      : 'No products yet'}
                            </h3>
                            <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-500">
                                {filters.stock === 'slow'
                                    ? `A product counts only when it was already in stock on the first day${filters.slow === 'range' && filters.slow_from ? ` (${formatDateOrdered(filters.slow_from)})` : ''}, so it had the whole time to sell. Choose an earlier day or another time.`
                                    : isFiltered
                                      ? 'Try another name or status, or clear the filters.'
                                      : 'Add the first product, e.g. the 42nd Anniversary Shirt, with its photo and price.'}
                            </p>
                            {isFiltered ? (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setSearch('');
                                        showList({
                                            search: null,
                                            status: null,
                                            stock: null,
                                            slow_days: filters.slow_days,
                                            slow: 'review',
                                            slow_from: null,
                                            slow_to: null,
                                            sold: 'all',
                                        });
                                    }}
                                    className={`mt-6 ${primaryButtonClasses}`}
                                >
                                    <X size={17} />
                                    Clear filters
                                </button>
                            ) : (
                                <Link
                                    href={ProductController.create()}
                                    className={`mt-6 ${primaryButtonClasses}`}
                                >
                                    <Plus size={17} />
                                    Add Product
                                </Link>
                            )}
                        </div>
                    ) : (
                        <>
                            {/* Reorder now, Out of stock and Slow-moving each have their own
                                columns, one short row per product (6 Dec 2026). */}
                            {filters.stock === 'low' ||
                            filters.stock === 'out' ? (
                                <StockSizesTable
                                    products={products.data}
                                    out={filters.stock === 'out'}
                                    onView={openDetails}
                                />
                            ) : filters.stock === 'slow' ? (
                                <SlowMovingTable
                                    products={products.data}
                                    onView={openDetails}
                                />
                            ) : (
                                <TableScroll stickyActions>
                                    <table className="w-full min-w-200">
                                        <thead className="bg-slate-50">
                                            <tr>
                                                <TableHeading>
                                                    Product
                                                </TableHeading>
                                                <TableHeading>
                                                    Status
                                                </TableHeading>
                                                <TableHeading align="right">
                                                    Student Price
                                                </TableHeading>
                                                <TableHeading align="right">
                                                    Stock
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
                                                    className="border-t border-slate-100"
                                                >
                                                    <td className="px-5 py-3.5">
                                                        <p className="font-black text-slate-900">
                                                            {product.name}
                                                        </p>
                                                        {product.category_label && (
                                                            <p className="text-[11px] font-bold tracking-wide text-slate-400 uppercase">
                                                                {
                                                                    product.category_label
                                                                }
                                                            </p>
                                                        )}
                                                        <p className="mt-0.5 text-xs text-slate-500">
                                                            {/* The Draft list shows only those sizes or colors. */}
                                                            {showsDraftPart(
                                                                product,
                                                            )
                                                                ? `${product.variant_statuses.draft} Draft ${product.variant_statuses.draft === 1 ? 'variant' : 'variants'}`
                                                                : `${product.variants_count} ${product.variants_count === 1 ? 'variant' : 'variants'}${statusBreakdown(product.variant_statuses)}`}
                                                            {product.updated_at &&
                                                                ` · updated ${formatDateOrdered(product.updated_at)}`}
                                                        </p>
                                                    </td>
                                                    <td className="px-5 py-3.5">
                                                        {/* In the Draft list, a product in the store
                                                        shows the Draft sizes or colors it is listed for. */}
                                                        {showsDraftPart(
                                                            product,
                                                        ) ? (
                                                            <ProductStatusBadge
                                                                status="draft"
                                                                label="Draft"
                                                            />
                                                        ) : isOutOfStock(
                                                              product,
                                                          ) ? (
                                                            // In the store with nothing left: not "Available".
                                                            <ProductStatusBadge
                                                                status="out_of_stock"
                                                                label="Out of stock"
                                                            />
                                                        ) : (
                                                            <ProductStatusBadge
                                                                status={
                                                                    product.status
                                                                }
                                                                label={
                                                                    product.status_label
                                                                }
                                                            />
                                                        )}
                                                        {product.sale_ends_at && (
                                                            <p className="mt-1 text-xs font-bold whitespace-nowrap text-red-700">
                                                                until{' '}
                                                                {formatDateOrdered(
                                                                    product.sale_ends_at,
                                                                )}
                                                            </p>
                                                        )}
                                                    </td>
                                                    <td className="px-5 py-3.5 text-right">
                                                        <StudentPrice
                                                            product={product}
                                                        />
                                                        {product.below_cost && (
                                                            <p
                                                                className="mt-1 inline-flex items-center gap-1 rounded-lg bg-red-50 px-2 py-0.5 text-xs font-black whitespace-nowrap text-red-700"
                                                                title={`Sells at ${formatPeso(product.below_cost.price_centavos)}${product.below_cost.variant_label ? ` (${product.below_cost.variant_label})` : ''} but cost ${formatPeso(product.below_cost.cost_centavos)} per piece${product.below_cost.order_number ? ` on Order #${product.below_cost.order_number}` : ''}.`}
                                                            >
                                                                <TriangleAlert
                                                                    size={12}
                                                                />
                                                                Selling below
                                                                cost
                                                            </p>
                                                        )}
                                                    </td>
                                                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                                                        {/* In the Draft list, a product in the store shows the
                                                        pieces of its Draft sizes or colors. In the store with
                                                        nothing left: Out of stock, not "0 pcs Low". */}
                                                        {showsDraftPart(
                                                            product,
                                                        ) ? (
                                                            <>
                                                                <span className="text-base font-black text-slate-400">
                                                                    {product.draft_stock_on_hand.toLocaleString(
                                                                        'en-PH',
                                                                    )}
                                                                </span>{' '}
                                                                <span className="text-xs text-slate-500">
                                                                    pcs
                                                                </span>
                                                            </>
                                                        ) : isOutOfStock(
                                                              product,
                                                          ) ? (
                                                            <span className="text-sm font-black text-red-600">
                                                                Out of stock
                                                            </span>
                                                        ) : (
                                                            <>
                                                                <span
                                                                    className={`text-base font-black ${
                                                                        product.low_stock
                                                                            ? 'text-amber-700'
                                                                            : product.stock_on_hand >
                                                                                0
                                                                              ? 'text-slate-900'
                                                                              : 'text-slate-400'
                                                                    }`}
                                                                >
                                                                    {product.stock_on_hand.toLocaleString(
                                                                        'en-PH',
                                                                    )}
                                                                </span>{' '}
                                                                <span className="text-xs text-slate-500">
                                                                    pcs
                                                                </span>
                                                                {product.low_stock && (
                                                                    <p
                                                                        className="mt-0.5 flex items-center justify-end gap-1 text-xs font-black text-amber-700"
                                                                        title="A size or color is at or below its Reorder Point"
                                                                    >
                                                                        <span className="h-2 w-2 rounded-full bg-amber-500" />
                                                                        Reorder
                                                                    </p>
                                                                )}
                                                            </>
                                                        )}
                                                    </td>
                                                    <td className="px-5 py-3.5 text-right">
                                                        <ViewButton
                                                            onClick={() =>
                                                                openDetails(
                                                                    product.id,
                                                                )
                                                            }
                                                        />
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </TableScroll>
                            )}

                            <Pagination
                                pagination={products}
                                itemName="products"
                            />
                        </>
                    )}
                </Panel>
            </div>

            <ProductDetailsDialog
                product={viewing}
                // Another product's details (from before) count as loading.
                details={
                    details === null || details?.id === viewingId
                        ? details
                        : undefined
                }
                onClose={() => setViewingId(null)}
                only={
                    filters.stock === 'low' || filters.stock === 'out'
                        ? filters.stock
                        : filters.status === 'draft'
                          ? 'draft'
                          : null
                }
                onPutOnSale={(productId) => {
                    setViewingId(null);
                    setSelling(productId);
                }}
                onShowHistory={(productId) => {
                    setViewingId(null);
                    setHistoryId(productId);
                }}
            />

            {/* Stock History opens here (1 Dec 2026); closing it goes back to the product's details. */}
            <StockHistoryDialog
                productId={historyId}
                onClose={() => {
                    setViewingId(historyId);
                    setHistoryId(null);
                }}
            />

            <PutOnSaleDialog
                productId={selling}
                onClose={() => setSelling(null)}
            />
        </>
    );
}

/**
 * The price per piece (crossed out with the sale price when On Sale), and
 * the price of each pack students can buy.
 */
function StudentPrice({ product }: { product: ProductListItem }) {
    return (
        <div className="grid justify-items-end gap-1">
            {product.sold_by_piece &&
                product.price_centavos !== null &&
                (product.sale_price_centavos !== null &&
                product.sale_by_variant ? (
                    <span className="inline-flex items-baseline gap-1">
                        <span className="text-xs text-slate-500">
                            Sale from
                        </span>
                        <span className="text-base font-black text-slate-900">
                            {formatPeso(product.sale_price_centavos)}
                        </span>
                        <span className="text-xs text-slate-500">/ pc</span>
                    </span>
                ) : product.sale_price_centavos !== null ? (
                    <span className="inline-flex items-baseline gap-2">
                        <span className="text-sm text-red-600 line-through">
                            {formatPeso(product.price_centavos)}
                        </span>
                        <span className="text-base font-black text-slate-900">
                            {formatPeso(product.sale_price_centavos)}
                        </span>
                        <span className="text-xs text-slate-500">/ pc</span>
                    </span>
                ) : (
                    <span className="inline-flex items-baseline gap-1">
                        <span className="text-base font-black text-blue-700">
                            {formatPeso(product.price_centavos)}
                        </span>
                        <span className="text-xs text-slate-500">/ pc</span>
                    </span>
                ))}
            {product.packs_for_sale.map((pack) => (
                <span
                    key={pack.name}
                    className="inline-flex items-baseline gap-1"
                >
                    {pack.sale_price_centavos !== null ? (
                        <>
                            <span className="text-xs text-red-600 line-through">
                                {formatPeso(pack.price_centavos)}
                            </span>
                            <span className="text-sm font-black text-slate-900">
                                {formatPeso(pack.sale_price_centavos)}
                            </span>
                        </>
                    ) : (
                        <span className="text-sm font-black text-blue-700">
                            {formatPeso(pack.price_centavos)}
                        </span>
                    )}
                    <span className="text-xs text-slate-500">
                        / {pack.name} of {pack.pieces}
                    </span>
                </span>
            ))}
        </div>
    );
}

/**
 * " · 12 Available · 6 Draft" when a product's sizes or colors do not all
 * have the same status; nothing when they do.
 */
function statusBreakdown(
    counts: Record<VariantStatus | 'out_of_stock', number>,
): string {
    const parts = (
        [
            ['available', 'Available'],
            ['out_of_stock', 'Out of stock'],
            ['preorder', 'Preorder'],
            ['draft', 'Draft'],
        ] as const
    )
        .filter(([status]) => counts[status] > 0)
        .map(([status, label]) => `${counts[status]} ${label}`);

    return parts.length > 1 ? ` · ${parts.join(' · ')}` : '';
}

/** "1 day", "18 days". */
function counted(count: number, unit: string): string {
    return `${count} ${unit}${count === 1 ? '' : 's'}`;
}

/** The Sold buttons: "5 or fewer", "None", "1–2" and "3–5" with a rule of 5 pieces. */
function soldChoices({
    pieces,
    steps,
}: SlowMovingRule): ['all' | 'none' | 'few' | 'some', string][] {
    const range = ([from, to]: [number, number]) =>
        from === to ? `${from}` : `${from}–${to}`;

    return [
        ['all', `${pieces} or fewer`],
        ['none', 'None'],
        ...(steps.few ? [['few', range(steps.few)] as ['few', string]] : []),
        ['some', range(steps.some)],
    ];
}

/** Today on this computer, "YYYY-MM-DD", the latest day the calendars allow. */
const today = new Date().toLocaleDateString('en-CA');

/** A Slow-moving choice button, red while chosen. */
function chipClasses(chosen: boolean): string {
    return `rounded-lg px-2.5 py-1 text-xs font-black transition ${
        chosen
            ? 'bg-red-600 text-white'
            : 'border border-red-200 bg-white text-red-700 hover:bg-red-50'
    }`;
}

/** What each stock list shows, in one line under the filters (6 Dec 2026). */
function stockListNote(list: 'low' | 'out' | 'slow', slowPieces: number) {
    return {
        low: 'Sizes or colors at or below their Reorder Point. The Suggested Order is enough to stay above it for the next 30 days, after what is already on order.',
        out: 'Sizes or colors with no pieces left to sell.',
        slow: `In stock but sold ${counted(slowPieces, 'piece')} or fewer in the period, the fewest first. Put them on sale to clear them.`,
    }[list];
}

/** Size or color tags shown on a row; View shows the rest. */
const SIZE_TAGS_SHOWN = 4;

type StockSize = NonNullable<ProductListItem['stock_sizes']>[number];

/** The button on each row that opens the product's View pop-up. */
function ViewButton({ onClick }: { onClick: () => void }) {
    return (
        <button
            type="button"
            onClick={onClick}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 text-sm font-black text-blue-700 transition hover:bg-blue-100"
        >
            <Eye size={15} />
            View
        </button>
    );
}

/** The product's name with its category under it. */
function ProductCell({ product }: { product: ProductListItem }) {
    return (
        <td className="min-w-64 px-5 py-2.5">
            <p className="font-black text-slate-900">{product.name}</p>
            {product.category_label && (
                <p className="text-[11px] font-bold tracking-wide text-slate-400 uppercase">
                    {product.category_label}
                </p>
            )}
        </td>
    );
}

/** "N pcs" with the number in bold. */
function Pieces({
    count,
    tone = 'text-slate-900',
}: {
    count: number;
    tone?: string;
}) {
    return (
        <>
            <span className={`text-base font-black ${tone}`}>
                {count.toLocaleString('en-PH')}
            </span>{' '}
            <span className="text-xs text-slate-500">pcs</span>
        </>
    );
}

/**
 * The sizes or colors of a Reorder now (amber, "S · 2 left") or Out of stock
 * (red, "S") row, at most SIZE_TAGS_SHOWN, then "+N more".
 */
function SizeTags({ sizes, out }: { sizes: StockSize[]; out: boolean }) {
    const more = sizes.length - SIZE_TAGS_SHOWN;

    return (
        <div className="flex flex-wrap items-center gap-1.5">
            {sizes.slice(0, SIZE_TAGS_SHOWN).map((size, index) => (
                <span
                    key={`${size.label}-${index}`}
                    className={`inline-flex items-center rounded-lg border px-2 py-0.5 text-xs font-black whitespace-nowrap ${
                        out
                            ? 'border-red-200 bg-red-50 text-red-700'
                            : 'border-amber-200 bg-amber-50 text-amber-900'
                    }`}
                >
                    {size.label ?? 'One size'}
                    {!out && (
                        <span className="ml-1 font-semibold text-amber-700">
                            · {size.free_to_sell.toLocaleString('en-PH')} left
                        </span>
                    )}
                </span>
            ))}
            {more > 0 && (
                <span className="text-xs font-bold whitespace-nowrap text-slate-500">
                    +{more} more
                </span>
            )}
        </div>
    );
}

/** The pieces to order for the listed sizes, and how many are already on order. */
function SuggestedOrder({ sizes }: { sizes: StockSize[] }) {
    const suggested = sizes.reduce(
        (sum, size) => sum + (size.reorder?.suggested ?? 0),
        0,
    );
    const onOrder = sizes.reduce(
        (sum, size) => sum + (size.reorder?.on_order ?? 0),
        0,
    );

    return (
        <td className="px-5 py-2.5 text-right whitespace-nowrap">
            <Pieces count={suggested} />
            {onOrder > 0 && (
                <p className="text-xs font-bold text-blue-700">
                    {onOrder.toLocaleString('en-PH')} pcs on order
                </p>
            )}
        </td>
    );
}

/**
 * Reorder now and Out of stock: one row per product with its sizes or
 * colors as tags, the pieces left (or in its other sizes) and the
 * suggested order.
 */
function StockSizesTable({
    products,
    out,
    onView,
}: {
    products: ProductListItem[];
    out: boolean;
    onView: (productId: number) => void;
}) {
    return (
        <TableScroll stickyActions>
            <table className="w-full min-w-200">
                <thead className="bg-slate-50">
                    <tr>
                        <TableHeading>Product</TableHeading>
                        <TableHeading>
                            {out
                                ? 'Sizes / Colors Out of Stock'
                                : 'Sizes / Colors to Reorder'}
                        </TableHeading>
                        <TableHeading align="right">
                            {out ? 'Other Sizes in Stock' : 'Pcs Left'}
                        </TableHeading>
                        <TableHeading align="right">
                            Suggested Order
                        </TableHeading>
                        <TableHeading align="right">Actions</TableHeading>
                    </tr>
                </thead>
                <tbody>
                    {products.map((product) => {
                        const sizes = product.stock_sizes ?? [];
                        const left = sizes.reduce(
                            (sum, size) => sum + size.free_to_sell,
                            0,
                        );

                        return (
                            <tr
                                key={product.id}
                                className="border-t border-slate-100"
                            >
                                <ProductCell product={product} />
                                <td className="px-5 py-2.5">
                                    <SizeTags sizes={sizes} out={out} />
                                </td>
                                <td className="px-5 py-2.5 text-right whitespace-nowrap">
                                    {out ? (
                                        product.stock_on_hand > 0 ? (
                                            <Pieces
                                                count={product.stock_on_hand}
                                            />
                                        ) : (
                                            <span className="text-sm font-bold text-slate-400">
                                                None
                                            </span>
                                        )
                                    ) : (
                                        <Pieces
                                            count={left}
                                            tone="text-amber-700"
                                        />
                                    )}
                                </td>
                                <SuggestedOrder sizes={sizes} />
                                <td className="px-5 py-2.5 text-right">
                                    <ViewButton
                                        onClick={() => onView(product.id)}
                                    />
                                </td>
                            </tr>
                        );
                    })}
                </tbody>
            </table>
        </TableScroll>
    );
}

/**
 * Slow-moving: one row per product with the pieces sold in the period, its
 * last sale (or how long it has been in stock unsold), the pieces in stock
 * and the price to put on sale.
 */
function SlowMovingTable({
    products,
    onView,
}: {
    products: ProductListItem[];
    onView: (productId: number) => void;
}) {
    return (
        <TableScroll stickyActions>
            <table className="w-full min-w-200">
                <thead className="bg-slate-50">
                    <tr>
                        <TableHeading>Product</TableHeading>
                        <TableHeading>Sold</TableHeading>
                        <TableHeading>Last Sale</TableHeading>
                        <TableHeading align="right">In Stock</TableHeading>
                        <TableHeading align="right">Student Price</TableHeading>
                        <TableHeading align="right">Actions</TableHeading>
                    </tr>
                </thead>
                <tbody>
                    {products.map((product) => {
                        const sold = product.sold_in_period ?? 0;
                        const days = product.days_without_sale;

                        return (
                            <tr
                                key={product.id}
                                className="border-t border-slate-100"
                            >
                                <ProductCell product={product} />
                                <td className="px-5 py-2.5">
                                    <span
                                        className={`rounded-full px-2.5 py-0.5 text-xs font-black whitespace-nowrap ${
                                            sold === 0
                                                ? 'bg-red-100 text-red-700'
                                                : sold <= 2
                                                  ? 'bg-amber-100 text-amber-800'
                                                  : 'bg-slate-100 text-slate-700'
                                        }`}
                                    >
                                        {sold.toLocaleString('en-PH')} sold
                                    </span>
                                </td>
                                <td className="px-5 py-2.5 whitespace-nowrap">
                                    {product.last_sale_at ? (
                                        <>
                                            <p className="text-sm font-black text-slate-900">
                                                {formatDateOrdered(
                                                    product.last_sale_at,
                                                )}
                                            </p>
                                            {days !== null && (
                                                <p className="text-xs text-slate-500">
                                                    {days.toLocaleString(
                                                        'en-PH',
                                                    )}{' '}
                                                    {days === 1
                                                        ? 'day'
                                                        : 'days'}{' '}
                                                    ago
                                                </p>
                                            )}
                                        </>
                                    ) : (
                                        <>
                                            <p className="text-sm font-black text-red-700">
                                                No sales yet
                                            </p>
                                            {days !== null && (
                                                <p className="text-xs text-slate-500">
                                                    in stock{' '}
                                                    {days.toLocaleString(
                                                        'en-PH',
                                                    )}{' '}
                                                    {days === 1
                                                        ? 'day'
                                                        : 'days'}
                                                </p>
                                            )}
                                        </>
                                    )}
                                </td>
                                <td className="px-5 py-2.5 text-right whitespace-nowrap">
                                    <Pieces count={product.stock_on_hand} />
                                </td>
                                <td className="px-5 py-2.5 text-right">
                                    <StudentPrice product={product} />
                                </td>
                                <td className="px-5 py-2.5 text-right">
                                    <ViewButton
                                        onClick={() => onView(product.id)}
                                    />
                                </td>
                            </tr>
                        );
                    })}
                </tbody>
            </table>
        </TableScroll>
    );
}
