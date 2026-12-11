import { Head, Link, router } from '@inertiajs/react';
import {
    Ban,
    Eye,
    Package,
    Plus,
    SearchX,
    TrendingDown,
    TriangleAlert,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import ProductController from '@/actions/App/Http/Controllers/ProductController';
import ChooseDates from '@/components/choose-dates';
import {
    BOX,
    NothingHere,
    PageTop,
    SearchBar,
    SOLID_BUTTON,
    TAB_ROW,
    tabClassName,
    Tabs,
} from '@/components/new-look';
import Pagination from '@/components/pagination';
import { TableScroll } from '@/components/panel';
import ProductDetailsDialog, {
    ProductTag,
} from '@/components/product-details-dialog';
import PutOnSaleDialog from '@/components/put-on-sale-dialog';
import StockHistoryDialog from '@/components/stock-history-dialog';
import { todayIso } from '@/lib/dates';
import { formatDateOrdered, formatPeso } from '@/lib/format';
import { isOutOfStock } from '@/lib/product-stock';
import { counted, formatUnits } from '@/lib/units';
import { cn, isSameSearch } from '@/lib/utils';
import type {
    Paginated,
    ProductDetails,
    ProductFilters,
    ProductListItem,
    ProductStatus,
    SlowMovingRule,
    VariantStatus,
} from '@/types';

type StockList = NonNullable<ProductFilters['stock']>;

const statusTabs: { value: ProductStatus | ''; label: string }[] = [
    { value: '', label: 'All' },
    { value: 'draft', label: 'Draft' },
    { value: 'preorder', label: 'Preorder' },
    { value: 'available', label: 'Available' },
    { value: 'on_sale', label: 'On Sale' },
];

const stockTabs: {
    value: StockList;
    label: string;
    icon: LucideIcon;
    color: string;
}[] = [
    {
        value: 'low',
        label: 'Reorder now',
        icon: TriangleAlert,
        color: 'text-amber-700',
    },
    { value: 'out', label: 'Out of stock', icon: Ban, color: 'text-red-700' },
    {
        value: 'slow',
        label: 'Slow-moving',
        icon: TrendingDown,
        color: 'text-red-700',
    },
];

const SEARCH_LABEL = 'Search by product name';

/** What an empty stock list means. */
const emptyStockLists: Record<
    Exclude<StockList, 'slow'>,
    { title: string; detail: string }
> = {
    low: {
        title: 'Nothing to reorder now',
        detail: 'A product appears here when a size or color is at or below its Reorder Point.',
    },
    out: {
        title: 'Nothing is out of stock',
        detail: 'A product appears here when a size or color has no pieces left to sell.',
    },
};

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

/**
 * All Products (the new look, 11 Dec 2026, from the approved pictures): in
 * one box the status tabs, the 3 stock lists with their counts, the search
 * on the left, and the list. Reorder now, Out of stock and Slow-moving have
 * their own columns, one short row per product. View opens the product, with
 * its Stock History, its sale and Edit.
 */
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
    lowStockCount: number;
    outOfStockCount: number;
    slowMovingCount: number;
    slowMoving: SlowMovingRule;
    /** The product opened in View, loaded when it opens. */
    details?: ProductDetails | null;
}) {
    const [search, setSearch] = useState(filters.search ?? '');
    const [loading, setLoading] = useState(false);
    // Kept while its window closes, so the window does not go empty first.
    const [viewing, setViewing] = useState<ProductListItem | null>(null);
    const [opened, setOpened] = useState<'view' | 'history' | 'sale' | null>(
        null,
    );
    const [detailsFailed, setDetailsFailed] = useState(false);
    const firstRender = useRef(true);

    const stockCounts: Record<StockList, number> = {
        low: lowStockCount,
        out: outOfStockCount,
        slow: slowMovingCount,
    };

    const showList = (next: Partial<ProductFilters>) =>
        router.get(
            ProductController.index().url,
            filterQuery({ ...filters, ...next }),
            {
                preserveState: true,
                preserveScroll: true,
                replace: true,
                onStart: () => setLoading(true),
                onFinish: () => setLoading(false),
            },
        );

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
                    search: search.trim() === '' ? null : search.trim(),
                }),
            400,
        );

        return () => window.clearTimeout(timer);
        // Only the typed text should trigger a search.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [search]);

    const loadDetails = (productId: number) => {
        const failed = () => {
            setDetailsFailed(true);

            return false;
        };

        setDetailsFailed(false);
        router.reload({
            data: { details: productId },
            only: ['details'],
            onHttpException: failed,
            onNetworkError: failed,
        });
    };

    // The window opens at once and fills in when its details arrive.
    const view = (product: ProductListItem) => {
        setViewing(product);
        setOpened('view');
        loadDetails(product.id);
    };

    const list = { products: products.data, onView: view };

    return (
        <>
            <Head title="All Products" />

            <ProductDetailsDialog
                open={opened === 'view'}
                product={viewing}
                // Another product's details (from before) count as loading.
                details={
                    details === null || details?.id === viewing?.id
                        ? details
                        : undefined
                }
                failed={detailsFailed}
                only={
                    filters.stock === 'low' || filters.stock === 'out'
                        ? filters.stock
                        : filters.status === 'draft'
                          ? 'draft'
                          : null
                }
                onRetry={() => viewing && loadDetails(viewing.id)}
                onClose={() => setOpened(null)}
                onPutOnSale={() => setOpened('sale')}
                onShowHistory={() => setOpened('history')}
            />

            {/* Closed again, it goes back to the product it was opened from. */}
            <StockHistoryDialog
                productId={opened === 'history' ? (viewing?.id ?? null) : null}
                onClose={() => setOpened('view')}
            />

            <PutOnSaleDialog
                product={opened === 'sale' ? viewing : null}
                onClose={() => setOpened(null)}
            />

            <div className="space-y-3.5">
                <PageTop title="All Products" />

                <section className={BOX}>
                    <div className="space-y-3 px-4.5 py-3">
                        <div className="flex flex-wrap items-center gap-2.5">
                            <Tabs
                                label="Status"
                                options={statusTabs}
                                // One choice at a time: a status turns off the
                                // stock lists, and the other way around.
                                value={
                                    filters.stock === null
                                        ? (filters.status ?? '')
                                        : null
                                }
                                testId="status"
                                onChange={(status) =>
                                    showList({
                                        status: status === '' ? null : status,
                                        stock: null,
                                    })
                                }
                            />
                            <div
                                role="group"
                                aria-label="Stock"
                                className={TAB_ROW}
                            >
                                {stockTabs.map((tab) => {
                                    const active = filters.stock === tab.value;

                                    return (
                                        <button
                                            key={tab.value}
                                            type="button"
                                            data-test={`stock-${tab.value}`}
                                            aria-pressed={active}
                                            // The chosen one clicked again shows every product.
                                            onClick={() =>
                                                showList({
                                                    status: null,
                                                    stock: active
                                                        ? null
                                                        : tab.value,
                                                })
                                            }
                                            className={tabClassName(active)}
                                        >
                                            <tab.icon
                                                size={15}
                                                className={tab.color}
                                            />
                                            {tab.label}
                                            <span
                                                className={cn(
                                                    'font-semibold tabular-nums',
                                                    tab.color,
                                                )}
                                            >
                                                {stockCounts[
                                                    tab.value
                                                ].toLocaleString('en-PH')}
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        <SearchBar
                            value={search}
                            onChange={setSearch}
                            loading={loading}
                            found={
                                isSameSearch(search, filters.search)
                                    ? products.total
                                    : null
                            }
                            maxLength={120}
                            placeholder={SEARCH_LABEL}
                            label={SEARCH_LABEL}
                        />

                        {filters.stock === 'slow' && (
                            <SlowChoices
                                filters={filters}
                                rule={slowMoving}
                                onChange={showList}
                            />
                        )}

                        {/* One line says what the chosen stock list shows. */}
                        {filters.stock !== null && (
                            <p
                                data-test="list-note"
                                className="text-sm text-slate-500"
                            >
                                {stockListNote(
                                    filters.stock,
                                    slowMoving.pieces,
                                )}
                            </p>
                        )}
                    </div>

                    <div
                        aria-busy={loading}
                        className={cn(
                            'overflow-hidden rounded-b-[21px] border-t border-slate-200 transition-opacity',
                            loading && 'pointer-events-none opacity-50',
                        )}
                    >
                        {products.data.length === 0 ? (
                            <EmptyList
                                filters={filters}
                                onClearSearch={() => {
                                    setSearch('');
                                    showList({ search: null });
                                }}
                                onShowAll={() =>
                                    showList({ status: null, stock: null })
                                }
                            />
                        ) : filters.stock === 'low' ||
                          filters.stock === 'out' ? (
                            <StockSizesTable
                                {...list}
                                out={filters.stock === 'out'}
                            />
                        ) : filters.stock === 'slow' ? (
                            <SlowMovingTable {...list} />
                        ) : (
                            <ProductsTable
                                {...list}
                                draftList={filters.status === 'draft'}
                            />
                        )}
                        <Pagination pagination={products} itemName="products" />
                    </div>
                </section>
            </div>
        </>
    );
}

ProductsIndex.layout = { newLook: true };

/** Slow-moving: the period looked at, and how many pieces were sold in it. */
function SlowChoices({
    filters,
    rule,
    onChange,
}: {
    filters: ProductFilters;
    rule: SlowMovingRule;
    onChange: (next: Partial<ProductFilters>) => void;
}) {
    return (
        <div className="relative flex flex-wrap items-center gap-x-6 gap-y-2.5">
            <div className="flex flex-wrap items-center gap-2.5">
                <span className="text-sm font-medium text-slate-700">
                    Period
                </span>
                <Tabs
                    label="Period"
                    options={[
                        {
                            value: 'review',
                            label: counted(rule.days, 'day', 'days'),
                        },
                        { value: 'week', label: '1 week' },
                        { value: 'month', label: '1 month' },
                        { value: 'year', label: '1 year' },
                    ]}
                    value={
                        filters.slow === 'range' || filters.slow === 'days'
                            ? null
                            : (filters.slow ?? 'review')
                    }
                    testId="period"
                    onChange={(slow) =>
                        onChange({ slow, slow_from: null, slow_to: null })
                    }
                />
                <ChooseDates
                    filters={{
                        period: filters.slow === 'range' ? 'custom' : '',
                        date_from: filters.slow_from ?? '',
                        date_to: filters.slow_to ?? todayIso(),
                    }}
                    maxDays={null}
                    onChange={({ date_from, date_to }) =>
                        onChange({
                            slow: 'range',
                            slow_from: date_from,
                            slow_to: date_to,
                        })
                    }
                />
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
                <span className="text-sm font-medium text-slate-700">Sold</span>
                <Tabs
                    label="Sold"
                    options={soldChoices(rule)}
                    value={filters.sold ?? 'all'}
                    testId="sold"
                    onChange={(sold) => onChange({ sold })}
                />
            </div>
        </div>
    );
}

/** The Sold tabs: "5 or fewer", "None", "1–2" and "3–5" with a rule of 5 pieces. */
function soldChoices({ pieces, steps }: SlowMovingRule): {
    value: NonNullable<ProductFilters['sold']>;
    label: string;
}[] {
    const range = ([from, to]: [number, number]) =>
        from === to ? `${from}` : `${from}–${to}`;

    return [
        { value: 'all', label: `${pieces} or fewer` },
        { value: 'none', label: 'None' },
        ...(steps.few
            ? [{ value: 'few' as const, label: range(steps.few) }]
            : []),
        { value: 'some', label: range(steps.some) },
    ];
}

/** What each stock list shows, in one line under the filters (6 Dec 2026). */
function stockListNote(list: StockList, slowPieces: number): string {
    return {
        low: 'Sizes or colors at or below their Reorder Point. The Suggested Order is enough to stay above it for the next 30 days, after what is already on order.',
        out: 'Sizes or colors with no pieces left to sell.',
        slow: `In stock but sold ${counted(slowPieces, 'piece', 'pieces')} or fewer in the period, the fewest first. Put them on sale to clear them.`,
    }[list];
}

/** The message shown when the list is empty. */
function EmptyList({
    filters,
    onClearSearch,
    onShowAll,
}: {
    filters: ProductFilters;
    onClearSearch: () => void;
    onShowAll: () => void;
}) {
    const buttonClassName = cn(SOLID_BUTTON, 'mt-4 h-9 px-3.75 text-sm');

    if (filters.search) {
        return (
            <NothingHere
                icon={SearchX}
                title={`No products match "${filters.search}"`}
                detail="Check the name typed, or choose another list."
            >
                <button
                    type="button"
                    data-test="clear-search"
                    onClick={onClearSearch}
                    className={buttonClassName}
                >
                    Clear search
                </button>
            </NothingHere>
        );
    }

    if (filters.stock === null && filters.status === null) {
        return (
            <NothingHere
                icon={Package}
                title="No products yet"
                detail="Add the first product, e.g. the 42nd Anniversary Shirt, with its photo and price."
            >
                <Link
                    href={ProductController.create()}
                    className={buttonClassName}
                >
                    <Plus size={16} />
                    Add Product
                </Link>
            </NothingHere>
        );
    }

    const { title, detail } =
        filters.stock === 'slow'
            ? {
                  title: 'No slow-moving products in this time',
                  detail: `A product counts only when it was already in stock on the first day${filters.slow === 'range' && filters.slow_from ? ` (${formatDateOrdered(filters.slow_from)})` : ''}, so it had the whole time to sell. Choose a shorter time, or a later first day.`,
              }
            : filters.stock !== null
              ? emptyStockLists[filters.stock]
              : {
                    title: `No ${statusTabs.find((tab) => tab.value === filters.status)?.label ?? ''} products`,
                    detail: 'Choose another status, or see all products.',
                };

    return (
        <NothingHere icon={Package} title={title} detail={detail}>
            <button
                type="button"
                data-test="show-all"
                onClick={onShowAll}
                className={buttonClassName}
            >
                Show all products
            </button>
        </NothingHere>
    );
}

type ListProps = {
    products: ProductListItem[];
    onView: (product: ProductListItem) => void;
};

/** The table of every list: its headings, and View at the end of each row. */
function ProductRows({
    headings,
    products,
    onView,
    children,
}: ListProps & {
    headings: ReactNode;
    /** The cells of one product. */
    children: (product: ProductListItem) => ReactNode;
}) {
    return (
        <TableScroll
            stickyActions
            className="max-h-none [&_tbody_td:last-child]:shadow-none [&_tbody_tr:hover_td:last-child]:bg-slate-50 [&_thead_th]:shadow-none"
        >
            <table className="w-full min-w-200 text-sm tabular-nums">
                <thead>
                    <tr className="text-left text-[13px] text-slate-500 [&>th]:px-3.5 [&>th]:py-2.25 [&>th]:font-medium [&>th]:whitespace-nowrap [&>th:first-child]:pl-4.5 [&>th:last-child]:pr-4.5">
                        {headings}
                        <th>
                            <span className="sr-only">View</span>
                        </th>
                    </tr>
                </thead>
                <tbody>
                    {products.map((product) => (
                        <tr
                            key={product.id}
                            data-test="product-row"
                            onClick={() => onView(product)}
                            className="cursor-pointer border-t border-slate-200 transition hover:bg-slate-50 [&>td]:px-3.5 [&>td]:py-2.25 [&>td:first-child]:pl-4.5 [&>td:last-child]:pr-4.5"
                        >
                            {children(product)}
                            <td className="text-right">
                                <button
                                    type="button"
                                    data-test="view-product"
                                    onClick={(event) => {
                                        event.stopPropagation();
                                        onView(product);
                                    }}
                                    aria-label={`View ${product.name}`}
                                    className={cn(
                                        SOLID_BUTTON,
                                        'h-8 px-3 text-[13px]',
                                    )}
                                >
                                    <Eye size={14} />
                                    <span className="hidden sm:inline">
                                        View
                                    </span>
                                </button>
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </TableScroll>
    );
}

/** The product's name, with its category (and more about it) under it. */
function ProductCell({
    product,
    more,
}: {
    product: ProductListItem;
    more?: string;
}) {
    return (
        <td className="min-w-56">
            <span className="block font-semibold">{product.name}</span>
            <span className="block text-[13px] text-slate-500">
                {[product.category_label, more].filter(Boolean).join(' · ')}
            </span>
        </td>
    );
}

/** All, Draft, Preorder, Available and On Sale. */
function ProductsTable({
    draftList,
    ...list
}: ListProps & { draftList: boolean }) {
    return (
        <ProductRows
            {...list}
            headings={
                <>
                    <th>Product</th>
                    <th>Status</th>
                    <th className="text-right">Student Price</th>
                    <th className="text-right">Stock on Hand</th>
                </>
            }
        >
            {(product) => {
                // The Draft list shows only the Draft part of a product whose
                // other sizes or colors are in the store.
                const draftPart = draftList && product.status !== 'draft';

                return (
                    <>
                        <ProductCell
                            product={product}
                            more={
                                draftPart
                                    ? counted(
                                          product.variant_statuses.draft,
                                          'Draft variant',
                                          'Draft variants',
                                      )
                                    : `${counted(product.variants_count, 'variant', 'variants')}${statusBreakdown(product.variant_statuses)}`
                            }
                        />
                        <td>
                            <ProductTag
                                product={product}
                                draftPart={draftPart}
                            />
                            {product.sale_ends_at && (
                                <span className="mt-0.5 block text-[13px] whitespace-nowrap text-slate-500">
                                    until{' '}
                                    {formatDateOrdered(product.sale_ends_at)}
                                </span>
                            )}
                        </td>
                        <td className="text-right">
                            <StudentPrice product={product} />
                            {product.below_cost && (
                                <span
                                    className="mt-0.5 flex items-center justify-end gap-1 text-[13px] font-medium whitespace-nowrap text-red-700"
                                    title={`Sells at ${formatPeso(product.below_cost.price_centavos)}${product.below_cost.variant_label ? ` (${product.below_cost.variant_label})` : ''} but cost ${formatPeso(product.below_cost.cost_centavos)} per piece${product.below_cost.order_number ? ` on Order #${product.below_cost.order_number}` : ''}.`}
                                >
                                    <TriangleAlert size={13} />
                                    Selling below cost
                                </span>
                            )}
                        </td>
                        <td className="text-right whitespace-nowrap">
                            <StockLeft
                                product={product}
                                draftPart={draftPart}
                            />
                        </td>
                    </>
                );
            }}
        </ProductRows>
    );
}

/**
 * The pieces in stock; in the Draft list only its Draft sizes or colors. In
 * the store with nothing left: "Out of stock", not "0 pcs" to reorder.
 */
function StockLeft({
    product,
    draftPart,
}: {
    product: ProductListItem;
    draftPart: boolean;
}) {
    if (!draftPart && isOutOfStock(product)) {
        return <span className="font-semibold text-red-700">Out of stock</span>;
    }

    const pieces = draftPart
        ? product.draft_stock_on_hand
        : product.stock_on_hand;

    return (
        <>
            <span
                className={cn(
                    pieces === 0 ? 'text-slate-500' : 'font-semibold',
                )}
            >
                {formatUnits(pieces, 'Piece')}
            </span>
            {!draftPart && product.low_stock && (
                <span
                    className="block text-[13px] font-medium text-amber-700"
                    title="A size or color is at or below its Reorder Point"
                >
                    Reorder
                </span>
            )}
        </>
    );
}

/**
 * The price per piece (after the crossed-out normal price when On Sale), and
 * the price of each pack students can buy.
 */
function StudentPrice({ product }: { product: ProductListItem }) {
    return (
        <>
            {product.sold_by_piece && product.price_centavos !== null && (
                <PriceLine
                    normal={product.price_centavos}
                    sale={product.sale_price_centavos}
                    from={product.sale_by_variant}
                    unit="pc"
                />
            )}
            {product.packs_for_sale.map((pack) => (
                <PriceLine
                    key={pack.name}
                    normal={pack.price_centavos}
                    sale={pack.sale_price_centavos}
                    unit={`${pack.name} of ${pack.pieces}`}
                />
            ))}
        </>
    );
}

function PriceLine({
    normal,
    sale,
    from = false,
    unit,
}: {
    normal: number;
    sale: number | null;
    /** The sizes have their own sale prices: the lowest is shown. */
    from?: boolean;
    unit: string;
}) {
    return (
        <span className="block whitespace-nowrap">
            {sale !== null &&
                (from ? (
                    <span className="text-[13px] text-slate-500">
                        Sale from{' '}
                    </span>
                ) : (
                    <span className="mr-1.75 text-slate-400 line-through">
                        {formatPeso(normal)}
                    </span>
                ))}
            <span className="font-semibold">{formatPeso(sale ?? normal)}</span>{' '}
            <span className="text-[13px] text-slate-500">/ {unit}</span>
        </span>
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

/** Size or color tags shown on a row; View shows the rest. */
const SIZE_TAGS_SHOWN = 4;

type StockSize = NonNullable<ProductListItem['stock_sizes']>[number];

/**
 * The sizes or colors of a Reorder now ("S 2 left") or Out of stock ("S")
 * row, at most SIZE_TAGS_SHOWN, then "+N more".
 */
function SizeTags({ sizes, out }: { sizes: StockSize[]; out: boolean }) {
    const more = sizes.length - SIZE_TAGS_SHOWN;

    return (
        <div className="flex max-w-120 flex-wrap items-center gap-1.25">
            {sizes.slice(0, SIZE_TAGS_SHOWN).map((size, index) => (
                <span
                    key={`${size.label}-${index}`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.25 py-0.5 text-[13px] leading-4.75 font-medium whitespace-nowrap"
                >
                    {size.label ?? 'One size'}
                    {!out && (
                        <span className="font-semibold text-amber-700">
                            {size.free_to_sell.toLocaleString('en-PH')} left
                        </span>
                    )}
                </span>
            ))}
            {more > 0 && (
                <span className="text-[13px] whitespace-nowrap text-slate-500">
                    +{more} more
                </span>
            )}
        </div>
    );
}

const total = (
    sizes: StockSize[],
    count: (size: StockSize) => number,
): number => sizes.reduce((sum, size) => sum + count(size), 0);

/**
 * Reorder now and Out of stock: each product with its sizes or colors as
 * tags, the pieces left (or in its other sizes), and how many to order for
 * them, with what is already on order.
 */
function StockSizesTable({ out, ...list }: ListProps & { out: boolean }) {
    return (
        <ProductRows
            {...list}
            headings={
                <>
                    <th>Product</th>
                    <th>
                        {out
                            ? 'Sizes / Colors Out of Stock'
                            : 'Sizes / Colors to Reorder'}
                    </th>
                    <th className="text-right">
                        {out ? 'Other Sizes in Stock' : 'Pieces Left'}
                    </th>
                    <th className="text-right">Suggested Order</th>
                </>
            }
        >
            {(product) => {
                const sizes = product.stock_sizes ?? [];
                const left = out
                    ? product.stock_on_hand
                    : total(sizes, (size) => size.free_to_sell);
                const suggested = total(
                    sizes,
                    (size) => size.reorder?.suggested ?? 0,
                );
                const onOrder = total(
                    sizes,
                    (size) => size.reorder?.on_order ?? 0,
                );

                return (
                    <>
                        <ProductCell product={product} />
                        <td>
                            <SizeTags sizes={sizes} out={out} />
                        </td>
                        <td className="text-right font-semibold whitespace-nowrap">
                            {out && left === 0 ? (
                                <span className="font-normal text-slate-500">
                                    None
                                </span>
                            ) : (
                                formatUnits(left, 'Piece')
                            )}
                        </td>
                        <td className="text-right whitespace-nowrap">
                            <span className="font-semibold">
                                {formatUnits(suggested, 'Piece')}
                            </span>
                            {onOrder > 0 && (
                                <span className="block text-[13px] text-blue-700">
                                    {formatUnits(onOrder, 'Piece')} on order
                                </span>
                            )}
                        </td>
                    </>
                );
            }}
        </ProductRows>
    );
}

/**
 * Slow-moving: each product with the pieces sold in the period, its last
 * sale (or how long it has been in stock unsold), the pieces in stock and
 * the price to put on sale.
 */
function SlowMovingTable(list: ListProps) {
    return (
        <ProductRows
            {...list}
            headings={
                <>
                    <th>Product</th>
                    <th className="text-right">Sold</th>
                    <th>Last Sale</th>
                    <th className="text-right">Stock on Hand</th>
                    <th className="text-right">Student Price</th>
                </>
            }
        >
            {(product) => {
                const days =
                    product.days_without_sale === null
                        ? null
                        : counted(product.days_without_sale, 'day', 'days');

                return (
                    <>
                        <ProductCell
                            product={product}
                            more={counted(
                                product.variants_count,
                                'variant',
                                'variants',
                            )}
                        />
                        <td className="text-right font-semibold whitespace-nowrap">
                            {formatUnits(product.sold_in_period ?? 0, 'Piece')}
                        </td>
                        <td className="whitespace-nowrap">
                            <span className="block">
                                {product.last_sale_at
                                    ? formatDateOrdered(product.last_sale_at)
                                    : 'No sales yet'}
                            </span>
                            {days !== null && (
                                <span className="block text-[13px] text-slate-500">
                                    {product.last_sale_at
                                        ? `${days} ago`
                                        : `in stock for ${days}`}
                                </span>
                            )}
                        </td>
                        <td className="text-right font-semibold whitespace-nowrap">
                            {formatUnits(product.stock_on_hand, 'Piece')}
                        </td>
                        <td className="text-right">
                            <StudentPrice product={product} />
                        </td>
                    </>
                );
            }}
        </ProductRows>
    );
}
