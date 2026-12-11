import { Head, Link, router, usePage } from '@inertiajs/react';
import {
    AlarmClock,
    Boxes,
    ClipboardList,
    Eye,
    FileScan,
    PackageCheck,
    SearchX,
    Truck,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import PurchaseOrderController from '@/actions/App/Http/Controllers/PurchaseOrderController';
import PurchaseOrderScanController from '@/actions/App/Http/Controllers/PurchaseOrderScanController';
import ChooseDates from '@/components/choose-dates';
import { DeliveryStatusTag, ReceivedBar } from '@/components/delivery-progress';
import InputError from '@/components/input-error';
import ItemsOrderedDialog from '@/components/items-ordered-dialog';
import {
    BOX,
    Cards,
    FigureCard,
    LINE_BUTTON,
    NothingHere,
    PageTop,
    SearchBar,
    SOLID_BUTTON,
    StatusTag,
    Tabs,
} from '@/components/new-look';
import Pagination from '@/components/pagination';
import { TableScroll } from '@/components/panel';
import PurchaseOrderDetailsDialog from '@/components/purchase-order-details-dialog';
import { formatDateOrdered, formatDateTime, formatPeso } from '@/lib/format';
import { managesStock } from '@/lib/roles';
import { formatUnits } from '@/lib/units';
import { cn, isSameSearch } from '@/lib/utils';
import type {
    Auth,
    ItemOrdered,
    Paginated,
    PurchaseOrderCard,
    PurchaseOrderFilters,
    PurchaseOrderSummary,
    PurchaseOrderTotals,
    SalesPeriod,
} from '@/types';

const cardLabels: {
    value: PurchaseOrderCard;
    label: string;
    icon: LucideIcon;
}[] = [
    { value: 'all', label: 'All Orders', icon: ClipboardList },
    { value: 'awaiting', label: 'Awaiting Delivery', icon: Truck },
    { value: 'delayed', label: 'Delayed Deliveries', icon: AlarmClock },
    { value: 'completed', label: 'Completed', icon: PackageCheck },
];

const periods: { value: SalesPeriod; label: string }[] = [
    { value: 'today', label: 'Today' },
    { value: 'week', label: 'This Week' },
    { value: 'month', label: 'This Month' },
    { value: 'semester', label: 'This Semester' },
    { value: 'school_year', label: 'This School Year' },
    { value: 'all', label: 'All Time' },
];

/**
 * Purchase Orders (the new look, 11 Dec 2026, from the approved pictures):
 * four cards that choose the list (All Orders by default, Awaiting Delivery,
 * Delayed Deliveries, Completed; chosen again = All Orders), then in one box
 * the Date Ordered period, the Order # search with See the items (which has
 * the list's totals) and the list. The orders still waiting come first, the
 * oldest at the top.
 */
export default function PurchaseOrdersIndex({
    purchaseOrders,
    summary,
    cards,
    cardNotes,
    filters,
    openPurchaseOrderId,
    followUpDays,
    itemsOrdered,
}: {
    purchaseOrders: Paginated<PurchaseOrderSummary>;
    summary: PurchaseOrderTotals;
    cards: Record<PurchaseOrderCard, number>;
    /** Pieces still to come, and orders completed with some missing. */
    cardNotes: { pieces_to_come: number; completed_short: number };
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
    const [itemsFailed, setItemsFailed] = useState(false);
    const [search, setSearch] = useState(filters.search ?? '');
    const [loading, setLoading] = useState(false);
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
            onStart: () => setLoading(true),
            onFinish: () => setLoading(false),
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
        const failed = () => {
            setItemsFailed(true);

            return false;
        };

        setShowingItems(true);
        setItemsFailed(false);
        router.reload({
            only: ['itemsOrdered'],
            onHttpException: failed,
            onNetworkError: failed,
        });
    };

    const chosenCard =
        cardLabels.find((card) => card.value === filters.show) ?? cardLabels[0];

    const notes: Record<PurchaseOrderCard, string> = {
        all: 'uploaded from the eStore',
        awaiting: `${formatUnits(cardNotes.pieces_to_come, 'Piece')} still to come`,
        delayed: `waiting ${followUpDays} days or more`,
        completed:
            cardNotes.completed_short > 0
                ? `${cardNotes.completed_short.toLocaleString('en-PH')} with some missing`
                : 'none with missing pieces',
    };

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
                failed={itemsFailed}
                scope={chosenCard.label}
                totals={summary}
                onRetry={openItems}
                onClose={() => setShowingItems(false)}
            />

            <div className="space-y-3.5">
                <PageTop title="Purchase Orders" viewOnly={!canUpload} />

                <Cards>
                    {cardLabels.map((card) => {
                        const active = filters.show === card.value;

                        return (
                            <FigureCard
                                key={card.value}
                                label={card.label}
                                value={`${cards[card.value].toLocaleString('en-PH')} ${cards[card.value] === 1 ? 'order' : 'orders'}`}
                                detail={notes[card.value]}
                                icon={card.icon}
                                active={active}
                                testId={`card-${card.value}`}
                                // The chosen card clicked again shows every order.
                                onClick={() => {
                                    setSearch('');
                                    show({
                                        show: active ? 'all' : card.value,
                                        search: null,
                                        category: null,
                                        status: null,
                                    });
                                }}
                            />
                        );
                    })}
                </Cards>

                <section className={BOX}>
                    <div className="space-y-3 px-4.5 py-3">
                        <div className="relative flex max-w-full flex-wrap items-center gap-2">
                            <Tabs
                                label="Date Ordered"
                                options={periods}
                                value={
                                    filters.period === 'custom'
                                        ? null
                                        : filters.period
                                }
                                testId="period"
                                onChange={(period) => show({ period })}
                            />
                            <ChooseDates
                                filters={filters}
                                maxDays={null}
                                onChange={show}
                            />
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <SearchBar
                                value={search}
                                onChange={setSearch}
                                loading={loading}
                                found={
                                    isSameSearch(search, filters.search)
                                        ? purchaseOrders.total
                                        : null
                                }
                                maxLength={40}
                                placeholder="Search Order #"
                                label="Search Order #"
                            />
                            <div className="flex items-center gap-3">
                                {summary.orders_count === 0 && (
                                    <span className="text-[13px] text-slate-500">
                                        No items in this list.
                                    </span>
                                )}
                                <button
                                    type="button"
                                    onClick={openItems}
                                    disabled={summary.orders_count === 0}
                                    data-test="see-items"
                                    className={cn(
                                        LINE_BUTTON,
                                        'h-9 px-3.75 text-sm disabled:pointer-events-none disabled:opacity-40',
                                    )}
                                >
                                    <Boxes size={16} />
                                    See the items
                                </button>
                            </div>
                        </div>
                        <InputError
                            message={
                                errors.search ??
                                errors.date_from ??
                                errors.date_to
                            }
                        />
                    </div>

                    <div
                        aria-busy={loading}
                        className={cn(
                            'overflow-hidden rounded-b-[21px] border-t border-slate-200 transition-opacity',
                            loading && 'pointer-events-none opacity-50',
                        )}
                    >
                        {purchaseOrders.data.length === 0 ? (
                            <EmptyList
                                search={filters.search}
                                canUpload={canUpload}
                                nothingYet={
                                    cards.all === 0 && filters.period === 'all'
                                }
                                onClearSearch={() => {
                                    setSearch('');
                                    show({ search: null });
                                }}
                            />
                        ) : (
                            <TableScroll
                                stickyActions
                                className="max-h-none [&_tbody_td:last-child]:shadow-none [&_tbody_tr:hover_td:last-child]:bg-slate-50 [&_thead_th]:shadow-none"
                            >
                                <table className="w-full min-w-230 text-sm tabular-nums">
                                    <thead>
                                        <tr className="text-left text-[13px] text-slate-500 [&>th]:px-3.5 [&>th]:py-2.25 [&>th]:font-medium [&>th]:whitespace-nowrap [&>th:first-child]:pl-4.5 [&>th:last-child]:pr-4.5">
                                            <th>Order #</th>
                                            <th>Date Ordered</th>
                                            <th>Category</th>
                                            <th>Delivery</th>
                                            <th className="text-right">
                                                Total Amount
                                            </th>
                                            <th>Uploaded By</th>
                                            <th>
                                                <span className="sr-only">
                                                    View
                                                </span>
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {purchaseOrders.data.map((order) => (
                                            <OrderLine
                                                key={order.id}
                                                order={order}
                                                followUpDays={followUpDays}
                                                onView={() =>
                                                    setViewingId(order.id)
                                                }
                                            />
                                        ))}
                                    </tbody>
                                </table>
                            </TableScroll>
                        )}
                        <Pagination
                            pagination={purchaseOrders}
                            itemName="purchase orders"
                        />
                    </div>
                </section>
            </div>
        </>
    );
}

PurchaseOrdersIndex.layout = { newLook: true };

/** One order: its number, when and by whom, the category, how much has arrived, the amount, who uploaded it and View. */
function OrderLine({
    order,
    followUpDays,
    onView,
}: {
    order: PurchaseOrderSummary;
    followUpDays: number;
    onView: () => void;
}) {
    const delayed =
        (order.delivery_status === 'awaiting' ||
            order.delivery_status === 'partially_received') &&
        order.days_since_ordered >= followUpDays;

    return (
        <tr
            data-test="order-row"
            onClick={onView}
            className="cursor-pointer border-t border-slate-200 transition hover:bg-slate-50 [&>td]:px-3.5 [&>td]:py-2.25 [&>td:first-child]:pl-4.5 [&>td:last-child]:pr-4.5"
        >
            <td className="font-semibold whitespace-nowrap">
                {order.order_number ? `#${order.order_number}` : '—'}
            </td>
            <td className="whitespace-nowrap">
                <span className="block">
                    {formatDateOrdered(order.date_ordered)}
                </span>
                {order.ordered_by && (
                    <span
                        className="block max-w-40 truncate text-[13px] text-slate-500"
                        title={order.ordered_by}
                    >
                        by {order.ordered_by}
                    </span>
                )}
            </td>
            <td>
                {order.category ?? <span className="text-slate-400">—</span>}
            </td>
            <td>
                <div className="flex gap-1.5">
                    <DeliveryStatusTag
                        status={order.delivery_status}
                        label={order.delivery_status_label}
                    />
                    {delayed && (
                        <StatusTag tone="red">
                            Delayed {order.days_since_ordered} days
                        </StatusTag>
                    )}
                </div>
                <div className="mt-1.25 flex items-center gap-2.25 text-[13px] leading-4.25 whitespace-nowrap text-slate-500">
                    <ReceivedBar progress={order} className="w-24" />
                    {`${order.quantity_received_total.toLocaleString('en-PH')} of ${order.quantity_ordered_total.toLocaleString('en-PH')} received`}
                </div>
            </td>
            <td className="text-right whitespace-nowrap">
                <span className="block font-semibold">
                    {formatPeso(order.total_amount_centavos)}
                </span>
                <span className="block text-[13px] text-slate-500">
                    {order.items_count}{' '}
                    {order.items_count === 1 ? 'item' : 'items'}
                </span>
            </td>
            <td className="whitespace-nowrap">
                <span className="block">{order.uploaded_by}</span>
                <span className="block text-[13px] text-slate-500">
                    {formatDateTime(order.uploaded_at)}
                </span>
            </td>
            <td className="text-right">
                <button
                    type="button"
                    onClick={(event) => {
                        event.stopPropagation();
                        onView();
                    }}
                    aria-label={`View ${order.order_number ? `Order #${order.order_number}` : 'this order'}`}
                    className={cn(SOLID_BUTTON, 'h-8 px-3 text-[13px]')}
                >
                    <Eye size={14} />
                    <span className="hidden sm:inline">View</span>
                </button>
            </td>
        </tr>
    );
}

/** The message shown when the list is empty. */
function EmptyList({
    search,
    canUpload,
    nothingYet,
    onClearSearch,
}: {
    search: string | null;
    canUpload: boolean;
    nothingYet: boolean;
    onClearSearch: () => void;
}) {
    const button = cn(SOLID_BUTTON, 'mt-4 h-9 px-3.75 text-sm');

    if (search) {
        return (
            <NothingHere
                icon={SearchX}
                title={`No orders match "${search}"`}
                detail="Check the Order # typed, or choose All Orders and All Time."
            >
                <button
                    type="button"
                    data-test="clear-search"
                    onClick={onClearSearch}
                    className={button}
                >
                    Clear search
                </button>
            </NothingHere>
        );
    }

    if (nothingYet) {
        return canUpload ? (
            <NothingHere
                icon={ClipboardList}
                title="No purchase orders yet"
                detail="Paste the order details email from the eStore to add the first one."
            >
                <Link
                    href={PurchaseOrderScanController.create()}
                    className={button}
                >
                    <FileScan size={16} />
                    Scan eStore PO
                </Link>
            </NothingHere>
        ) : (
            <NothingHere
                icon={ClipboardList}
                title="No purchase orders yet"
                detail="Purchase orders will appear here once the Specialist uploads them."
            />
        );
    }

    return (
        <NothingHere
            icon={ClipboardList}
            title="No purchase orders here"
            detail="Choose another card or period, or All Time."
        />
    );
}
