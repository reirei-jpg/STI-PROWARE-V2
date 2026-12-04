import { Head, Link, router, usePage } from '@inertiajs/react';
import {
    Boxes,
    ClipboardList,
    Eye,
    FileScan,
    Search,
    SearchX,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import PurchaseOrderController from '@/actions/App/Http/Controllers/PurchaseOrderController';
import PurchaseOrderScanController from '@/actions/App/Http/Controllers/PurchaseOrderScanController';
import DeliveryProgress from '@/components/delivery-progress';
import ItemsOrderedDialog from '@/components/items-ordered-dialog';
import PageHeader from '@/components/page-header';
import Pagination from '@/components/pagination';
import Panel, { TableHeading, TableScroll } from '@/components/panel';
import PurchaseOrderDetailsDialog from '@/components/purchase-order-details-dialog';
import ReportPeriodBar from '@/components/report-period-bar';
import { formatDateOrdered, formatDateTime, formatPeso } from '@/lib/format';
import { managesStock } from '@/lib/roles';
import { cn, isSameSearch } from '@/lib/utils';
import type {
    Auth,
    ItemOrdered,
    Paginated,
    PurchaseOrderCard,
    PurchaseOrderFilters,
    PurchaseOrderSummary,
    PurchaseOrderTotals,
} from '@/types';

const cardLabels: { value: PurchaseOrderCard; label: string }[] = [
    { value: 'all', label: 'All Orders' },
    { value: 'awaiting', label: 'Awaiting Delivery' },
    { value: 'delayed', label: 'Delayed Deliveries' },
    { value: 'completed', label: 'Completed' },
];

/**
 * Purchase Orders (redone 4 Dec 2026, like Receive Stock): four small cards
 * that choose the list (All Orders by default, Awaiting Delivery, Delayed
 * Deliveries, Completed), the Date Ordered period in its own card, search on
 * the left with the list's totals on the right, and a table that fits the
 * screen. Orders still waiting come first, the oldest at the top.
 */
export default function PurchaseOrdersIndex({
    purchaseOrders,
    summary,
    cards,
    filters,
    openPurchaseOrderId,
    followUpDays,
    itemsOrdered,
}: {
    purchaseOrders: Paginated<PurchaseOrderSummary>;
    summary: PurchaseOrderTotals;
    cards: Record<PurchaseOrderCard, number>;
    filters: PurchaseOrderFilters;
    openPurchaseOrderId: number | null;
    /** Days after the Date Ordered an order should be complete (Maintenance). */
    followUpDays: number;
    /** What the pieces ordered are made of; loaded when See the items is pressed. */
    itemsOrdered?: ItemOrdered[];
}) {
    const { auth, errors } = usePage<{
        auth: Auth;
        errors: Record<string, string>;
    }>().props;
    // The Specialist and the School Admin both scan and upload eStore orders.
    const canUpload = managesStock(auth.user);
    const [viewingId, setViewingId] = useState<number | null>(
        openPurchaseOrderId,
    );
    const [showingItems, setShowingItems] = useState(false);
    const [search, setSearch] = useState(filters.search ?? '');
    const firstRender = useRef(true);

    const show = (next: Partial<PurchaseOrderFilters>) => {
        const merged = { ...filters, ...next };
        const query: Record<string, string> = {};

        // All Orders, All Time and the waiting-first order are the defaults, so they stay out of the address.
        if (merged.show !== 'all') {
            query.show = merged.show;
        }

        if (merged.period !== 'all') {
            query.period = merged.period;
        }

        if (merged.period === 'custom') {
            query.date_from = merged.date_from;
            query.date_to = merged.date_to;
        }

        if (merged.search) {
            query.search = merged.search;
        }

        // From an older link; kept until the cards are used.
        if (merged.category) {
            query.category = merged.category;
        }

        if (merged.status) {
            query.status = merged.status;
        }

        if (merged.sort !== 'oldest_waiting') {
            query.sort = merged.sort;
        }

        router.get(PurchaseOrderController.index().url, query, {
            preserveState: true,
            preserveScroll: true,
            replace: true,
        });
    };

    // Search by Order # as the user types, after a short pause.
    useEffect(() => {
        if (firstRender.current) {
            firstRender.current = false;

            return;
        }

        if (isSameSearch(search, filters.search)) {
            return;
        }

        const timer = window.setTimeout(
            () => show({ search: search.trim() === '' ? null : search.trim() }),
            400,
        );

        return () => window.clearTimeout(timer);
        // Only the typed text should trigger a search.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [search]);

    const closeDetails = () => {
        setViewingId(null);

        // Opened from a notification: drop "?view=" so a refresh does not reopen it.
        if (openPurchaseOrderId !== null) {
            show({});
        }
    };

    const openItems = () => {
        setShowingItems(true);
        router.reload({ only: ['itemsOrdered'] });
    };

    const chosenCard =
        cardLabels.find((card) => card.value === filters.show)?.label ??
        'All Orders';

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
                scope={chosenCard}
                onClose={() => setShowingItems(false)}
            />

            <div className="space-y-6">
                <PageHeader
                    title="Purchase Orders"
                    description={
                        canUpload
                            ? 'eStore orders approved by the School Admin and uploaded to PROWARE.'
                            : 'The eStore orders the Specialist uploaded. View only.'
                    }
                />

                <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    {cardLabels.map((card) => {
                        const active = filters.show === card.value;
                        const alert =
                            card.value === 'delayed' && cards.delayed > 0;

                        return (
                            <button
                                key={card.value}
                                type="button"
                                onClick={() => {
                                    setSearch('');
                                    show({
                                        show: card.value,
                                        search: null,
                                        category: null,
                                        status: null,
                                    });
                                }}
                                aria-pressed={active}
                                className={cn(
                                    'flex flex-col rounded-2xl border bg-white px-5 py-4 text-left shadow-sm transition hover:bg-slate-50',
                                    active
                                        ? 'border-[#0D6EFD] bg-blue-50 ring-2 ring-blue-100 hover:bg-blue-50'
                                        : 'border-slate-200',
                                )}
                            >
                                <span
                                    className={cn(
                                        'text-xs font-black tracking-wide uppercase',
                                        active
                                            ? 'text-blue-700'
                                            : 'text-slate-500',
                                    )}
                                >
                                    {card.label}
                                </span>
                                <span
                                    className={cn(
                                        'mt-1 text-xl font-black tracking-tight',
                                        alert
                                            ? 'text-red-600'
                                            : 'text-slate-900',
                                    )}
                                >
                                    {cards[card.value].toLocaleString('en-PH')}
                                </span>
                            </button>
                        );
                    })}
                </section>

                <Panel>
                    <ReportPeriodBar
                        filters={filters}
                        error={errors.date_from ?? errors.date_to}
                        onChange={show}
                    />
                </Panel>

                <Panel>
                    <div className="flex flex-col gap-3 border-b border-slate-100 px-6 py-4 lg:flex-row lg:items-center lg:justify-between">
                        <div>
                            <label className="flex h-11 w-full items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-slate-400 shadow-sm focus-within:border-blue-400 focus-within:ring-2 focus-within:ring-blue-100 sm:w-72">
                                <Search size={18} className="shrink-0" />
                                <input
                                    type="search"
                                    maxLength={40}
                                    value={search}
                                    onChange={(event) =>
                                        setSearch(event.target.value)
                                    }
                                    inputMode="numeric"
                                    placeholder="Search Order #"
                                    className="w-full min-w-0 bg-transparent text-sm font-semibold text-slate-800 outline-none placeholder:font-normal placeholder:text-slate-400"
                                    aria-label="Search Order #"
                                />
                            </label>
                            {errors.search && (
                                <p className="mt-2 text-sm font-semibold text-red-600">
                                    {errors.search}
                                </p>
                            )}
                        </div>

                        {summary.orders_count > 0 && (
                            <div className="flex flex-wrap items-center gap-3">
                                <p className="text-sm text-slate-500">
                                    <b className="text-slate-900">
                                        {summary.total_qty_ordered.toLocaleString(
                                            'en-PH',
                                        )}
                                    </b>{' '}
                                    pcs ordered ·{' '}
                                    <b className="text-slate-900">
                                        {formatPeso(
                                            summary.total_amount_centavos,
                                        )}
                                    </b>{' '}
                                    at Head Office cost
                                </p>
                                <button
                                    type="button"
                                    onClick={openItems}
                                    className="inline-flex h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-black text-slate-700 shadow-sm transition hover:bg-slate-50"
                                >
                                    <Boxes size={16} />
                                    See the items
                                </button>
                            </div>
                        )}
                    </div>

                    {purchaseOrders.data.length === 0 ? (
                        <EmptyList
                            searched={Boolean(filters.search)}
                            canUpload={canUpload}
                            nothingYet={
                                cards.all === 0 && filters.period === 'all'
                            }
                        />
                    ) : (
                        <>
                            <TableScroll
                                stickyActions
                                className="max-h-none [&_th]:px-2.5"
                            >
                                <table className="w-full min-w-180">
                                    <thead className="bg-slate-50">
                                        <tr>
                                            <TableHeading>Order #</TableHeading>
                                            <TableHeading>
                                                Date Ordered
                                            </TableHeading>
                                            <TableHeading>
                                                Category
                                            </TableHeading>
                                            <TableHeading>
                                                Delivery
                                            </TableHeading>
                                            <TableHeading align="right">
                                                Total Amount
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
                                        {purchaseOrders.data.map((order) => {
                                            const delayed =
                                                (order.delivery_status ===
                                                    'awaiting' ||
                                                    order.delivery_status ===
                                                        'partially_received') &&
                                                order.days_since_ordered >=
                                                    followUpDays;

                                            return (
                                                <tr
                                                    key={order.id}
                                                    onClick={() =>
                                                        setViewingId(order.id)
                                                    }
                                                    className="cursor-pointer border-t border-slate-100 align-top text-sm transition hover:bg-slate-50"
                                                >
                                                    <td className="px-2.5 py-3 font-mono text-sm font-black whitespace-nowrap text-blue-700">
                                                        {order.order_number
                                                            ? `#${order.order_number}`
                                                            : '—'}
                                                    </td>
                                                    <td className="px-2.5 py-3">
                                                        <p className="font-bold whitespace-nowrap text-slate-900">
                                                            {formatDateOrdered(
                                                                order.date_ordered,
                                                            )}
                                                        </p>
                                                        {order.ordered_by && (
                                                            <p
                                                                className="max-w-40 truncate text-xs text-slate-500"
                                                                title={
                                                                    order.ordered_by
                                                                }
                                                            >
                                                                by{' '}
                                                                {
                                                                    order.ordered_by
                                                                }
                                                            </p>
                                                        )}
                                                    </td>
                                                    <td className="px-2.5 py-3">
                                                        {order.category ? (
                                                            <span className="inline-flex rounded-full bg-blue-50 px-2.5 py-1 text-xs font-black whitespace-nowrap text-blue-700 ring-1 ring-blue-100">
                                                                {order.category}
                                                            </span>
                                                        ) : (
                                                            <span className="text-slate-400">
                                                                —
                                                            </span>
                                                        )}
                                                    </td>
                                                    <td className="px-2.5 py-3">
                                                        <DeliveryProgress
                                                            progress={order}
                                                        />
                                                        {delayed && (
                                                            <p className="mt-1.5 inline-flex rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-black whitespace-nowrap text-red-700">
                                                                Delayed ·{' '}
                                                                {
                                                                    order.days_since_ordered
                                                                }{' '}
                                                                days
                                                            </p>
                                                        )}
                                                    </td>
                                                    <td className="px-2.5 py-3 text-right">
                                                        <p className="font-black whitespace-nowrap text-slate-900">
                                                            {formatPeso(
                                                                order.total_amount_centavos,
                                                            )}
                                                        </p>
                                                        <p className="text-xs whitespace-nowrap text-slate-500">
                                                            {order.items_count}{' '}
                                                            {order.items_count ===
                                                            1
                                                                ? 'item'
                                                                : 'items'}
                                                        </p>
                                                    </td>
                                                    <td className="px-2.5 py-3">
                                                        <p className="whitespace-nowrap text-slate-700">
                                                            {order.uploaded_by}
                                                        </p>
                                                        <p className="text-xs whitespace-nowrap text-slate-500">
                                                            {formatDateTime(
                                                                order.uploaded_at,
                                                            )}
                                                        </p>
                                                    </td>
                                                    <td className="px-2.5 py-3 text-right">
                                                        <button
                                                            type="button"
                                                            onClick={(
                                                                event,
                                                            ) => {
                                                                event.stopPropagation();
                                                                setViewingId(
                                                                    order.id,
                                                                );
                                                            }}
                                                            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 text-sm font-black whitespace-nowrap text-blue-700 transition hover:bg-blue-100"
                                                        >
                                                            <Eye size={15} />
                                                            View
                                                        </button>
                                                    </td>
                                                </tr>
                                            );
                                        })}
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

/** The message shown when the list is empty. */
function EmptyList({
    searched,
    canUpload,
    nothingYet,
}: {
    searched: boolean;
    canUpload: boolean;
    nothingYet: boolean;
}) {
    if (searched) {
        return (
            <div className="px-6 py-16 text-center">
                <SearchX size={44} className="mx-auto text-slate-300" />
                <h3 className="mt-4 text-lg font-black text-slate-800">
                    Nothing matches the search
                </h3>
                <p className="mt-2 text-sm text-slate-500">
                    Check the Order # typed.
                </p>
            </div>
        );
    }

    if (nothingYet) {
        return (
            <div className="px-6 py-16 text-center">
                <ClipboardList size={44} className="mx-auto text-slate-300" />
                <h3 className="mt-4 text-lg font-black text-slate-800">
                    No purchase orders yet
                </h3>
                {canUpload ? (
                    <>
                        <p className="mx-auto mt-2 max-w-md text-sm text-slate-500">
                            Paste the order details email from the eStore to add
                            the first one.
                        </p>
                        <Link
                            href={PurchaseOrderScanController.create()}
                            className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[#0D6EFD] px-5 py-3 text-sm font-black text-white shadow-sm transition hover:bg-blue-700"
                        >
                            <FileScan size={17} />
                            Scan eStore PO
                        </Link>
                    </>
                ) : (
                    <p className="mx-auto mt-2 max-w-md text-sm text-slate-500">
                        Purchase orders will appear here once the Specialist
                        uploads them.
                    </p>
                )}
            </div>
        );
    }

    return (
        <div className="px-6 py-16 text-center">
            <ClipboardList size={44} className="mx-auto text-slate-300" />
            <h3 className="mt-4 text-lg font-black text-slate-800">
                No purchase orders here
            </h3>
            <p className="mt-2 text-sm text-slate-500">
                Choose another card or period, or All Time.
            </p>
        </div>
    );
}
