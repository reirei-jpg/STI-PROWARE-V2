import { Head, Link, router, usePage } from '@inertiajs/react';
import {
    Boxes,
    ChevronDown,
    ClipboardList,
    Eye,
    FileScan,
    Search,
    SearchX,
    SlidersHorizontal,
    Wallet,
    X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import PurchaseOrderController from '@/actions/App/Http/Controllers/PurchaseOrderController';
import PurchaseOrderScanController from '@/actions/App/Http/Controllers/PurchaseOrderScanController';
import SalesReportController from '@/actions/App/Http/Controllers/SalesReportController';
import DateRangeFilter from '@/components/date-range-filter';
import DeliveryProgress from '@/components/delivery-progress';
import ItemsOrderedDialog from '@/components/items-ordered-dialog';
import PageHeader from '@/components/page-header';
import Pagination from '@/components/pagination';
import Panel, { TableHeading, TableScroll } from '@/components/panel';
import PurchaseOrderDetailsDialog from '@/components/purchase-order-details-dialog';
import SummaryCard from '@/components/summary-card';
import { formatDateOrdered, formatDateTime, formatPeso } from '@/lib/format';
import { managesStock } from '@/lib/roles';
import { isSameSearch } from '@/lib/utils';
import type {
    Auth,
    DeliveryStatus,
    ItemOrdered,
    Paginated,
    PurchaseOrderFilters,
    PurchaseOrderSort,
    PurchaseOrderSummary,
    PurchaseOrderTotals,
} from '@/types';

const primaryButtonClasses =
    'inline-flex items-center justify-center gap-2 rounded-xl bg-[#0D6EFD] px-5 py-3 text-sm font-black text-white shadow-lg shadow-blue-500/20 transition hover:bg-blue-700';

const noFilters: PurchaseOrderFilters = {
    search: null,
    category: null,
    status: null,
    sort: 'oldest_waiting',
    date_from: null,
    date_to: null,
};

const statusChips: { value: DeliveryStatus | null; label: string }[] = [
    { value: null, label: 'All' },
    { value: 'awaiting', label: 'Awaiting Delivery' },
    { value: 'partially_received', label: 'Partially Received' },
    { value: 'completed', label: 'Completed' },
    { value: 'completed_short', label: 'Completed (some missing)' },
];

const sortOptions: { value: PurchaseOrderSort; label: string }[] = [
    {
        value: 'oldest_waiting',
        label: 'Awaiting → Partially Received → Completed, oldest first',
    },
    { value: 'newest', label: 'Newest Date Ordered first' },
];

/**
 * The filters as page-address parameters, leaving out empty ones and the
 * default sort.
 */
function filterQuery(filters: PurchaseOrderFilters): Record<string, string> {
    const query: Record<string, string> = {};

    for (const [key, value] of Object.entries(filters)) {
        if (value && !(key === 'sort' && value === 'oldest_waiting')) {
            query[key] = value;
        }
    }

    return query;
}

/** A short line under the cards when filters are on; null when they are not. */
function describeScope(filters: PurchaseOrderFilters): string | null {
    if (filters.search || filters.category || filters.status) {
        return 'Matching your filters';
    }

    if (filters.date_from && filters.date_to) {
        return `${formatDateOrdered(filters.date_from)} to ${formatDateOrdered(filters.date_to)}`;
    }

    if (filters.date_from) {
        return `From ${formatDateOrdered(filters.date_from)}`;
    }

    if (filters.date_to) {
        return `Up to ${formatDateOrdered(filters.date_to)}`;
    }

    return null;
}

export default function PurchaseOrdersIndex({
    purchaseOrders,
    summary,
    filters,
    categories,
    openPurchaseOrderId,
    followUpDays,
    itemsOrdered,
}: {
    purchaseOrders: Paginated<PurchaseOrderSummary>;
    summary: PurchaseOrderTotals;
    filters: PurchaseOrderFilters;
    categories: string[];
    openPurchaseOrderId: number | null;
    /** Days after the Date Ordered an order should be complete (Maintenance). */
    followUpDays: number;
    /** What Total QTY Ordered is made of; loaded when its card is opened. */
    itemsOrdered?: ItemOrdered[];
}) {
    const { auth, errors } = usePage<{
        auth: Auth;
        errors: Record<string, string>;
    }>().props;
    const isSpecialist = auth.user.role === 'specialist';
    // The Specialist and the School Admin both scan and upload eStore orders.
    const canUpload = managesStock(auth.user);
    const isFiltered = Boolean(
        filters.search ||
        filters.category ||
        filters.status ||
        filters.date_from ||
        filters.date_to,
    );
    const [viewingId, setViewingId] = useState<number | null>(
        openPurchaseOrderId,
    );
    const [showingItems, setShowingItems] = useState(false);
    const listRef = useRef<HTMLDivElement>(null);
    const [search, setSearch] = useState(filters.search ?? '');
    // Category and Sort are tucked away; they open when one is used.
    const moreFiltersInUse = [
        filters.category,
        filters.sort !== 'oldest_waiting',
    ].filter(Boolean).length;
    const [showMore, setShowMore] = useState(moreFiltersInUse > 0);
    const firstRender = useRef(true);

    const showList = (next: PurchaseOrderFilters) => {
        router.get(PurchaseOrderController.index().url, filterQuery(next), {
            preserveState: true,
            preserveScroll: true,
            replace: true,
        });
    };

    // Search by Order # as the Specialist types, after a short pause.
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

    const clearFilters = () => {
        setSearch('');
        showList({ ...noFilters, sort: filters.sort });
    };

    const closeDetails = () => {
        setViewingId(null);

        // Opened from a notification: drop "?view=" so a refresh does not reopen it.
        if (openPurchaseOrderId !== null) {
            showList(filters);
        }
    };

    const summaryScope = describeScope(filters);

    const scrollToList = () =>
        listRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });

    const openItems = () => {
        setShowingItems(true);
        router.reload({ only: ['itemsOrdered'] });
    };

    // The same dates on the Inventory Report's eStore Purchases; all time when no full date range is chosen.
    const openWhatWeSpent = () =>
        router.visit(
            SalesReportController.inventory({
                query:
                    filters.date_from && filters.date_to
                        ? {
                              tab: 'spent',
                              period: 'custom',
                              date_from: filters.date_from,
                              date_to: filters.date_to,
                          }
                        : { tab: 'spent', period: 'all' },
            }),
        );

    return (
        <>
            <Head title="Purchase Orders" />

            <PurchaseOrderDetailsDialog
                purchaseOrderId={viewingId}
                onClose={closeDetails}
            />
            <ItemsOrderedDialog
                open={showingItems}
                items={itemsOrdered}
                scope={summaryScope ?? 'All orders'}
                onClose={() => setShowingItems(false)}
            />

            <div className="space-y-7">
                <PageHeader
                    title="Purchase Orders"
                    description={
                        canUpload
                            ? 'eStore orders approved by the School Admin and uploaded to PROWARE.'
                            : 'The eStore orders the Specialist uploaded. View only.'
                    }
                    actions={
                        canUpload && (
                            <Link
                                href={PurchaseOrderScanController.create()}
                                className={primaryButtonClasses}
                            >
                                <FileScan size={18} />
                                Scan eStore PO
                            </Link>
                        )
                    }
                />

                <section className="grid gap-4 md:grid-cols-3">
                    <SummaryCard
                        label="Orders Uploaded"
                        value={String(summary.orders_count)}
                        description={summaryScope ?? 'From the eStore emails'}
                        icon={ClipboardList}
                        onClick={scrollToList}
                        actionLabel="See the list"
                    />
                    <SummaryCard
                        label="Total QTY Ordered"
                        value={summary.total_qty_ordered.toLocaleString(
                            'en-PH',
                        )}
                        description={summaryScope ?? 'Pieces ordered'}
                        icon={Boxes}
                        onClick={openItems}
                        actionLabel="See the items"
                    />
                    <SummaryCard
                        label="Total Amount (Ordered)"
                        value={formatPeso(summary.total_amount_centavos)}
                        description={summaryScope ?? 'At Head Office cost'}
                        icon={Wallet}
                        // Sales Reports are the Specialist's; the School Admin goes to the list.
                        onClick={isSpecialist ? openWhatWeSpent : scrollToList}
                        actionLabel={
                            isSpecialist ? 'Open Purchases' : 'See the list'
                        }
                    />
                </section>
                <section className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <label className="flex h-11 w-full items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-slate-400 shadow-sm focus-within:border-blue-400 focus-within:ring-2 focus-within:ring-blue-100 sm:max-w-xs">
                            <Search size={18} className="shrink-0" />
                            <input
                                type="search"
                                maxLength={40}
                                value={search}
                                onChange={(event) =>
                                    setSearch(event.target.value)
                                }
                                inputMode="numeric"
                                placeholder="Search by Order #"
                                className="w-full min-w-0 bg-transparent text-sm font-semibold text-slate-800 outline-none placeholder:font-normal placeholder:text-slate-400"
                                aria-label="Search by Order #"
                            />
                        </label>

                        <div className="flex flex-wrap items-center gap-2">
                            {isFiltered && (
                                <button
                                    type="button"
                                    onClick={clearFilters}
                                    className="inline-flex h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-black text-slate-700 shadow-sm transition hover:bg-slate-50"
                                >
                                    <X size={15} />
                                    Clear filters
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={() => setShowMore((shown) => !shown)}
                                aria-expanded={showMore}
                                className={`inline-flex h-11 items-center gap-2 rounded-xl border px-4 text-sm font-black shadow-sm transition ${
                                    showMore
                                        ? 'border-blue-300 bg-blue-50 text-blue-700'
                                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                                }`}
                            >
                                <SlidersHorizontal size={16} />
                                More filters
                                {moreFiltersInUse > 0 && (
                                    <span className="rounded-full bg-blue-600 px-2 py-0.5 text-xs text-white">
                                        {moreFiltersInUse}
                                    </span>
                                )}
                                <ChevronDown
                                    size={16}
                                    className={`transition ${showMore ? 'rotate-180' : ''}`}
                                />
                            </button>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-slate-500">
                            Delivery:
                        </span>
                        {statusChips.map((chip) => (
                            <button
                                key={chip.label}
                                type="button"
                                onClick={() =>
                                    showList({
                                        ...filters,
                                        status: chip.value,
                                    })
                                }
                                className={`rounded-xl px-4 py-2.5 text-xs font-bold transition ${
                                    filters.status === chip.value
                                        ? 'bg-blue-600 text-white'
                                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                                }`}
                            >
                                {chip.label}
                            </button>
                        ))}
                    </div>

                    <DateRangeFilter
                        label="Date Ordered"
                        dateFrom={filters.date_from}
                        dateTo={filters.date_to}
                        serverError={errors.date_from ?? errors.date_to}
                        onChange={(dateFrom, dateTo) =>
                            showList({
                                ...filters,
                                date_from: dateFrom,
                                date_to: dateTo,
                            })
                        }
                    />

                    {showMore && (
                        <div className="space-y-4 rounded-2xl border border-slate-100 bg-slate-50/60 p-4">
                            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                                {categories.length > 0 && (
                                    <div className="flex flex-wrap items-center gap-2">
                                        <span className="text-sm font-bold text-slate-500">
                                            Category:
                                        </span>
                                        {[null, ...categories].map(
                                            (category) => (
                                                <button
                                                    key={category ?? 'all'}
                                                    type="button"
                                                    onClick={() =>
                                                        showList({
                                                            ...filters,
                                                            category,
                                                        })
                                                    }
                                                    className={`rounded-xl px-4 py-2.5 text-xs font-bold transition ${
                                                        filters.category ===
                                                        category
                                                            ? 'bg-blue-600 text-white'
                                                            : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100'
                                                    }`}
                                                >
                                                    {category ?? 'All'}
                                                </button>
                                            ),
                                        )}
                                    </div>
                                )}

                                <label className="flex items-center gap-2 text-sm font-bold text-slate-500">
                                    Sort:
                                    <select
                                        value={filters.sort}
                                        onChange={(event) =>
                                            showList({
                                                ...filters,
                                                sort: event.target
                                                    .value as PurchaseOrderSort,
                                            })
                                        }
                                        className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-800 shadow-sm outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
                                    >
                                        {sortOptions.map((option) => (
                                            <option
                                                key={option.value}
                                                value={option.value}
                                            >
                                                {option.label}
                                            </option>
                                        ))}
                                    </select>
                                </label>
                            </div>
                        </div>
                    )}
                </section>

                <div ref={listRef} className="scroll-mt-24" />
                <Panel
                    title="Uploaded Purchase Orders"
                    description={`${sortOptions.find((option) => option.value === filters.sort)?.label ?? ''}. Open View Details for its items and deliveries.`}
                >
                    {purchaseOrders.data.length === 0 && isFiltered ? (
                        <div className="px-6 py-16 text-center">
                            <SearchX
                                size={44}
                                className="mx-auto text-slate-300"
                            />
                            <h3 className="mt-4 text-lg font-black text-slate-800">
                                No purchase orders match your search or filters
                            </h3>
                            <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-500">
                                Check the Order #, try other filters, or clear
                                them to see every purchase order.
                            </p>
                            <button
                                type="button"
                                onClick={clearFilters}
                                className={`mt-6 ${primaryButtonClasses}`}
                            >
                                Clear filters
                            </button>
                        </div>
                    ) : purchaseOrders.data.length === 0 ? (
                        <div className="px-6 py-16 text-center">
                            <ClipboardList
                                size={44}
                                className="mx-auto text-slate-300"
                            />
                            <h3 className="mt-4 text-lg font-black text-slate-800">
                                No purchase orders yet
                            </h3>
                            {canUpload ? (
                                <>
                                    <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-500">
                                        Paste the order details email from the
                                        eStore to add the first one.
                                    </p>
                                    <Link
                                        href={PurchaseOrderScanController.create()}
                                        className={`mt-6 ${primaryButtonClasses}`}
                                    >
                                        <FileScan size={17} />
                                        Scan eStore PO
                                    </Link>
                                </>
                            ) : (
                                <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-500">
                                    Purchase orders will appear here once the
                                    Specialist uploads them.
                                </p>
                            )}
                        </div>
                    ) : (
                        <>
                            <TableScroll stickyActions>
                                <table className="w-full min-w-220">
                                    <thead className="bg-slate-50">
                                        <tr>
                                            <TableHeading>Order #</TableHeading>
                                            <TableHeading>
                                                Category
                                            </TableHeading>
                                            <TableHeading>
                                                Delivery
                                            </TableHeading>
                                            <TableHeading align="right">
                                                Total Amount (Ordered)
                                            </TableHeading>
                                            <TableHeading>
                                                Uploaded By
                                            </TableHeading>
                                            <TableHeading align="right">
                                                Actions
                                            </TableHeading>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {purchaseOrders.data.map(
                                            (purchaseOrder) => (
                                                <tr
                                                    key={purchaseOrder.id}
                                                    className="border-t border-slate-100"
                                                >
                                                    <td className="px-5 py-4">
                                                        <p className="font-mono text-sm font-black text-blue-700">
                                                            {purchaseOrder.order_number
                                                                ? `#${purchaseOrder.order_number}`
                                                                : '—'}
                                                        </p>
                                                        <p className="mt-1 text-xs text-slate-500">
                                                            Ordered{' '}
                                                            {formatDateOrdered(
                                                                purchaseOrder.date_ordered,
                                                            )}
                                                            {purchaseOrder.ordered_by &&
                                                                ` by ${purchaseOrder.ordered_by}`}
                                                        </p>
                                                    </td>
                                                    <td className="px-5 py-4">
                                                        {purchaseOrder.category ? (
                                                            <span className="inline-flex rounded-full bg-blue-100 px-3 py-1.5 text-xs font-black text-blue-700">
                                                                {
                                                                    purchaseOrder.category
                                                                }
                                                            </span>
                                                        ) : (
                                                            <span className="text-sm text-slate-400">
                                                                —
                                                            </span>
                                                        )}
                                                    </td>
                                                    <td className="px-5 py-4">
                                                        <DeliveryProgress
                                                            progress={
                                                                purchaseOrder
                                                            }
                                                        />
                                                        {[
                                                            'awaiting',
                                                            'partially_received',
                                                        ].includes(
                                                            purchaseOrder.delivery_status,
                                                        ) &&
                                                            purchaseOrder.days_since_ordered >=
                                                                followUpDays && (
                                                                <p className="mt-2 inline-flex rounded-full bg-red-50 px-2.5 py-1 text-xs font-black text-red-700">
                                                                    Not complete
                                                                    after{' '}
                                                                    {
                                                                        followUpDays
                                                                    }{' '}
                                                                    days
                                                                </p>
                                                            )}
                                                    </td>
                                                    <td className="px-5 py-4 text-right">
                                                        <p className="text-base font-black text-blue-700">
                                                            {formatPeso(
                                                                purchaseOrder.total_amount_centavos,
                                                            )}
                                                        </p>
                                                        <p className="mt-1 text-xs text-slate-500">
                                                            No. of Items:{' '}
                                                            {
                                                                purchaseOrder.items_count
                                                            }
                                                        </p>
                                                    </td>
                                                    <td className="px-5 py-4">
                                                        <p className="text-sm font-semibold text-slate-700">
                                                            {
                                                                purchaseOrder.uploaded_by
                                                            }
                                                        </p>
                                                        <p className="mt-1 text-xs text-slate-400">
                                                            {formatDateTime(
                                                                purchaseOrder.uploaded_at,
                                                            )}
                                                        </p>
                                                    </td>
                                                    <td className="px-5 py-4 text-right">
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                setViewingId(
                                                                    purchaseOrder.id,
                                                                )
                                                            }
                                                            className="inline-flex h-10 items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3.5 text-sm font-black text-blue-700 transition hover:bg-blue-100"
                                                        >
                                                            <Eye size={15} />
                                                            View Details
                                                        </button>
                                                    </td>
                                                </tr>
                                            ),
                                        )}
                                    </tbody>
                                </table>
                            </TableScroll>

                            <Pagination
                                pagination={purchaseOrders}
                                itemName="purchase orders"
                            />
                        </>
                    )}
                </Panel>
            </div>
        </>
    );
}
