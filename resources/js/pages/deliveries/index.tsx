import { Head, router, usePage } from '@inertiajs/react';
import { AlarmClock, Eye, PackageCheck, SearchX, Truck } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import DeliveryController from '@/actions/App/Http/Controllers/DeliveryController';
import ChooseDates from '@/components/choose-dates';
import DeliveryDetailsDialog from '@/components/delivery-details-dialog';
import { DeliveryStatusTag, ReceivedBar } from '@/components/delivery-progress';
import InputError from '@/components/input-error';
import {
    BOX,
    Cards,
    FigureCard,
    LINE_BUTTON,
    NothingHere,
    PageTop,
    SearchBar,
    SOLID_BUTTON,
    Tabs,
} from '@/components/new-look';
import Pagination from '@/components/pagination';
import { TableScroll } from '@/components/panel';
import PurchaseOrderDetailsDialog from '@/components/purchase-order-details-dialog';
import RecordDeliveryDialog from '@/components/record-delivery-dialog';
import { formatDateOrdered } from '@/lib/format';
import { managesStock } from '@/lib/roles';
import { formatUnits } from '@/lib/units';
import { cn, isSameSearch } from '@/lib/utils';
import type {
    Auth,
    DeliveriesCards,
    DeliveriesShow,
    DeliveryDetails,
    DeliveryFilters,
    DeliveryListItem,
    Paginated,
    SalesPeriod,
    WaitingOrderRow,
} from '@/types';

const periods: { value: SalesPeriod; label: string }[] = [
    { value: 'today', label: 'Today' },
    { value: 'week', label: 'This Week' },
    { value: 'month', label: 'This Month' },
    { value: 'semester', label: 'This Semester' },
    { value: 'school_year', label: 'This School Year' },
    { value: 'all', label: 'All Time' },
];

/** "1 order", "6 orders", "61 deliveries". */
const counted = (count: number, one: string, many: string) =>
    `${count.toLocaleString('en-PH')} ${count === 1 ? one : many}`;

/**
 * Stock In > Receive Stock (the new look, 11 Dec 2026, from the approved
 * pictures): three cards that choose the list (Awaiting Delivery by default,
 * Delayed Deliveries, Received), then in one box the search and the list;
 * the received deliveries also have their period. Head Office gives no
 * delivery date, so the Date Ordered is what is known. The Specialist and
 * the School Admin both receive stock.
 */
export default function DeliveriesIndex({
    deliveries,
    waitingOrders,
    cards,
    details,
    filters,
}: {
    deliveries: Paginated<DeliveryListItem> | null;
    waitingOrders: Paginated<WaitingOrderRow> | null;
    cards: DeliveriesCards;
    details?: DeliveryDetails | null;
    filters: DeliveryFilters;
}) {
    const { errors, auth } = usePage<{
        errors: Record<string, string>;
        auth: Auth;
    }>().props;
    const canRecord = managesStock(auth.user);
    const [search, setSearch] = useState(filters.search ?? '');
    const [loading, setLoading] = useState(false);
    const [viewingId, setViewingId] = useState<number | null>(null);
    const [detailsFailed, setDetailsFailed] = useState(false);
    const [recordingId, setRecordingId] = useState<number | null>(null);
    // The order opened with View order, shown here (not on Purchase Orders).
    const [viewingOrderId, setViewingOrderId] = useState<number | null>(null);
    const firstRender = useRef(true);
    const showingReceived = filters.show === 'received';

    const show = (next: Partial<DeliveryFilters>) => {
        const merged = { ...filters, ...next };
        const query: Record<string, string> = {};

        // Awaiting Delivery and All Time are the defaults, so they stay out of the address.
        if (merged.show !== 'awaiting') {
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

        router.get(DeliveryController.index().url, query, {
            preserveState: true,
            preserveScroll: true,
            replace: true,
            onStart: () => setLoading(true),
            onFinish: () => setLoading(false),
        });
    };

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
            () => show({ search: search.trim() === '' ? null : search.trim() }),
            400,
        );

        return () => window.clearTimeout(timer);
        // Only the typed text should trigger a search.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [search]);

    const openDetails = (deliveryId: number) => {
        const failed = () => {
            setDetailsFailed(true);

            return false;
        };

        setViewingId(deliveryId);
        setDetailsFailed(false);
        router.reload({
            data: { details: deliveryId },
            only: ['details'],
            onHttpException: failed,
            onNetworkError: failed,
        });
    };

    const clearSearch = () => {
        setSearch('');
        show({ search: null });
    };

    const cardList: {
        value: DeliveriesShow;
        label: string;
        figure: string;
        detail: string;
        icon: LucideIcon;
    }[] = [
        {
            value: 'awaiting',
            label: 'Awaiting Delivery',
            figure: counted(cards.awaiting, 'order', 'orders'),
            detail: `${formatUnits(cards.pieces_to_come, 'Piece')} still to come`,
            icon: Truck,
        },
        {
            value: 'delayed',
            label: 'Delayed Deliveries',
            figure: counted(cards.delayed, 'order', 'orders'),
            detail: `waiting ${cards.follow_up_days} days or more`,
            icon: AlarmClock,
        },
        {
            value: 'received',
            label: 'Received',
            figure: counted(cards.received, 'delivery', 'deliveries'),
            detail: cards.last_received_on
                ? `last one ${formatDateOrdered(cards.last_received_on)}`
                : filters.period === 'all'
                  ? 'none yet'
                  : 'none in this period',
            icon: PackageCheck,
        },
    ];

    const searchLabel = showingReceived
        ? 'Search Order #, SI # or DR #'
        : 'Search Order #';

    return (
        <>
            <Head title="Receive Stock" />

            <PurchaseOrderDetailsDialog
                purchaseOrderId={viewingOrderId}
                onClose={() => setViewingOrderId(null)}
            />
            <RecordDeliveryDialog
                purchaseOrderId={recordingId}
                onClose={() => setRecordingId(null)}
                onSaved={() => setRecordingId(null)}
            />
            <DeliveryDetailsDialog
                open={viewingId !== null}
                // Another delivery's details (from before) count as loading.
                details={
                    details === null || details?.id === viewingId
                        ? details
                        : undefined
                }
                failed={detailsFailed}
                canLink={canRecord}
                onRetry={() => viewingId !== null && openDetails(viewingId)}
                onClose={() => setViewingId(null)}
            />

            <div className="space-y-3.5">
                <PageTop title="Receive Stock" viewOnly={!canRecord} />

                <Cards three>
                    {cardList.map((card) => (
                        <FigureCard
                            key={card.value}
                            label={card.label}
                            value={card.figure}
                            detail={card.detail}
                            icon={card.icon}
                            active={filters.show === card.value}
                            testId={`card-${card.value}`}
                            onClick={() => {
                                setSearch('');
                                show({ show: card.value, search: null });
                            }}
                        />
                    ))}
                </Cards>

                <section className={BOX}>
                    <div className="space-y-3 px-4.5 py-3">
                        {showingReceived && (
                            <div className="relative flex max-w-full flex-wrap items-center gap-2">
                                <Tabs
                                    label="Date Received"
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
                        )}
                        <SearchBar
                            value={search}
                            onChange={setSearch}
                            loading={loading}
                            found={
                                isSameSearch(search, filters.search)
                                    ? ((deliveries ?? waitingOrders)?.total ??
                                      null)
                                    : null
                            }
                            maxLength={40}
                            placeholder={searchLabel}
                            label={searchLabel}
                        />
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
                        {deliveries && (
                            <ReceivedList
                                deliveries={deliveries}
                                search={filters.search}
                                allTime={filters.period === 'all'}
                                onView={openDetails}
                                onClearSearch={clearSearch}
                            />
                        )}
                        {waitingOrders && (
                            <WaitingList
                                orders={waitingOrders}
                                delayedOnly={filters.show === 'delayed'}
                                search={filters.search}
                                followUpDays={cards.follow_up_days}
                                canRecord={canRecord}
                                onReceive={setRecordingId}
                                onView={setViewingOrderId}
                                onClearSearch={clearSearch}
                            />
                        )}
                    </div>
                </section>
            </div>
        </>
    );
}

DeliveriesIndex.layout = { newLook: true };

const ROW =
    'border-t border-slate-200 transition hover:bg-slate-50 [&>td]:px-3.5 [&>td]:py-2.25 [&>td:first-child]:pl-4.5 [&>td:last-child]:pr-4.5';

/** A list with its headings; its buttons stay in view on a small screen. */
function ListTable({
    headings,
    children,
}: {
    headings: ReactNode;
    children: ReactNode;
}) {
    return (
        <TableScroll
            stickyActions
            className="max-h-none [&_tbody_td:last-child]:shadow-none [&_tbody_tr:hover_td:last-child]:bg-slate-50 [&_thead_th]:shadow-none"
        >
            <table className="w-full min-w-210 text-sm tabular-nums">
                <thead>
                    <tr className="text-left text-[13px] text-slate-500 [&>th]:px-3.5 [&>th]:py-2.25 [&>th]:font-medium [&>th]:whitespace-nowrap [&>th:first-child]:pl-4.5 [&>th:last-child]:pr-4.5">
                        {headings}
                        <th>
                            <span className="sr-only">Actions</span>
                        </th>
                    </tr>
                </thead>
                <tbody>{children}</tbody>
            </table>
        </TableScroll>
    );
}

/** Nothing matches what was typed: say so, with a way to clear it. */
function NothingMatches({
    what,
    search,
    detail,
    onClear,
}: {
    what: string;
    search: string;
    detail: string;
    onClear: () => void;
}) {
    return (
        <NothingHere
            icon={SearchX}
            title={`No ${what} match "${search}"`}
            detail={detail}
        >
            <button
                type="button"
                data-test="clear-search"
                onClick={onClear}
                className={cn(SOLID_BUTTON, 'mt-4 h-9 px-3.75 text-sm')}
            >
                Clear search
            </button>
        </NothingHere>
    );
}

/** Purchase orders still to arrive, the oldest Date Ordered first. */
function WaitingList({
    orders,
    delayedOnly,
    search,
    followUpDays,
    canRecord,
    onReceive,
    onView,
    onClearSearch,
}: {
    orders: Paginated<WaitingOrderRow>;
    delayedOnly: boolean;
    search: string | null;
    followUpDays: number;
    canRecord: boolean;
    onReceive: (purchaseOrderId: number) => void;
    /** Opens the order's details here, without leaving Receive Stock. */
    onView: (purchaseOrderId: number) => void;
    onClearSearch: () => void;
}) {
    if (orders.data.length === 0) {
        return search ? (
            <NothingMatches
                what="orders"
                search={search}
                detail="Check the Order # typed. An order that has fully arrived is in Received."
                onClear={onClearSearch}
            />
        ) : (
            <NothingHere
                icon={PackageCheck}
                title={
                    delayedOnly
                        ? 'No delayed deliveries'
                        : 'No purchase orders awaiting delivery'
                }
                detail={
                    delayedOnly
                        ? `Every purchase order still awaiting delivery was ordered less than ${followUpDays} days ago.`
                        : 'Every purchase order has been delivered.'
                }
            />
        );
    }

    return (
        <>
            <ListTable
                headings={
                    <>
                        <th>Order #</th>
                        <th>Date Ordered</th>
                        <th>Days Waiting</th>
                        <th>Received So Far</th>
                        <th className="text-right">Still to Come</th>
                    </>
                }
            >
                {orders.data.map((order) => {
                    const name = order.order_number
                        ? `Order #${order.order_number}`
                        : 'this order';

                    return (
                        <tr
                            key={order.id}
                            data-test="waiting-row"
                            className={ROW}
                        >
                            <td className="whitespace-nowrap">
                                <span className="block font-semibold">
                                    {order.order_number
                                        ? `#${order.order_number}`
                                        : 'No order #'}
                                </span>
                                <span className="block text-[13px] text-slate-500">
                                    {counted(
                                        order.items_count,
                                        'item',
                                        'items',
                                    )}
                                </span>
                            </td>
                            <td className="whitespace-nowrap">
                                {formatDateOrdered(order.date_ordered)}
                            </td>
                            <td
                                className={cn(
                                    'font-semibold whitespace-nowrap',
                                    order.days_since_ordered >= followUpDays &&
                                        'text-red-700',
                                )}
                            >
                                {counted(
                                    order.days_since_ordered,
                                    'day',
                                    'days',
                                )}
                            </td>
                            <td>
                                <DeliveryStatusTag
                                    status={order.delivery_status}
                                    label={order.delivery_status_label}
                                />
                                <div className="mt-1.25 flex items-center gap-2.25 text-[13px] leading-4.25 whitespace-nowrap text-slate-500">
                                    <ReceivedBar
                                        progress={order}
                                        className="w-24"
                                    />
                                    {`${order.quantity_received_total.toLocaleString('en-PH')} of ${order.quantity_ordered_total.toLocaleString('en-PH')} received`}
                                </div>
                            </td>
                            <td className="text-right font-semibold">
                                {order.quantity_remaining.toLocaleString(
                                    'en-PH',
                                )}
                            </td>
                            <td>
                                <div className="flex justify-end gap-2">
                                    {canRecord && (
                                        <button
                                            type="button"
                                            data-test="receive"
                                            onClick={() => onReceive(order.id)}
                                            aria-label={`Receive ${name}`}
                                            className={cn(
                                                SOLID_BUTTON,
                                                'h-8 px-3 text-[13px]',
                                            )}
                                        >
                                            <Truck size={14} />
                                            Receive
                                        </button>
                                    )}
                                    <button
                                        type="button"
                                        data-test="view-order"
                                        onClick={() => onView(order.id)}
                                        aria-label={`View ${name}`}
                                        className={cn(
                                            LINE_BUTTON,
                                            'h-8 px-3 text-[13px]',
                                        )}
                                    >
                                        <Eye size={14} />
                                        <span className="hidden sm:inline">
                                            View order
                                        </span>
                                    </button>
                                </div>
                            </td>
                        </tr>
                    );
                })}
            </ListTable>
            <Pagination pagination={orders} itemName="orders" />
        </>
    );
}

/** Received deliveries of the period, newest first. */
function ReceivedList({
    deliveries,
    search,
    allTime,
    onView,
    onClearSearch,
}: {
    deliveries: Paginated<DeliveryListItem>;
    search: string | null;
    allTime: boolean;
    onView: (deliveryId: number) => void;
    onClearSearch: () => void;
}) {
    if (deliveries.data.length === 0) {
        return search ? (
            <NothingMatches
                what="deliveries"
                search={search}
                detail="Check the number typed, or choose All Time."
                onClear={onClearSearch}
            />
        ) : (
            <NothingHere
                icon={PackageCheck}
                title={
                    allTime
                        ? 'No deliveries received yet'
                        : 'No deliveries received in this period'
                }
                detail={
                    allTime
                        ? 'A delivery appears here once its items are received.'
                        : 'Choose another period, or All Time.'
                }
            />
        );
    }

    return (
        <>
            <ListTable
                headings={
                    <>
                        <th>Date Received</th>
                        <th>Order #</th>
                        <th>SI # / DR #</th>
                        <th>Items</th>
                        <th className="text-right">Pieces Added</th>
                        <th>Recorded By</th>
                    </>
                }
            >
                {deliveries.data.map((delivery) => (
                    <DeliveryLine
                        key={delivery.id}
                        delivery={delivery}
                        onView={() => onView(delivery.id)}
                    />
                ))}
            </ListTable>
            <Pagination pagination={deliveries} itemName="deliveries" />
        </>
    );
}

/** One received delivery: its day, its orders and papers, what it added to stock, who recorded it and View. */
function DeliveryLine({
    delivery,
    onView,
}: {
    delivery: DeliveryListItem;
    onView: () => void;
}) {
    const papers = [
        delivery.sales_invoice_number && `SI ${delivery.sales_invoice_number}`,
        delivery.delivery_receipt_number &&
            `DR ${delivery.delivery_receipt_number}`,
    ].filter((paper): paper is string => Boolean(paper));
    const firstItem =
        delivery.first_item?.product ?? delivery.first_item?.description;

    return (
        <tr
            data-test="delivery-row"
            onClick={onView}
            className={cn(ROW, 'cursor-pointer')}
        >
            <td className="whitespace-nowrap">
                {formatDateOrdered(delivery.received_on)}
            </td>
            <td className="font-semibold whitespace-nowrap">
                {delivery.orders.map((order) => (
                    <span key={order.id} className="block">
                        {order.order_number
                            ? `#${order.order_number}`
                            : 'No order #'}
                    </span>
                ))}
            </td>
            <td className="whitespace-nowrap">
                {papers.length === 0 ? (
                    <span className="text-slate-400">—</span>
                ) : (
                    papers.map((paper) => (
                        <span
                            key={paper}
                            className="block text-[13px] text-slate-700"
                        >
                            {paper}
                        </span>
                    ))
                )}
            </td>
            <td>
                {firstItem && (
                    <span
                        className="block max-w-96 truncate font-medium"
                        title={firstItem}
                    >
                        {firstItem}
                    </span>
                )}
                {delivery.items_count > 1 && (
                    <span className="block text-[13px] text-slate-500">
                        {`+ ${counted(delivery.items_count - 1, 'more item', 'more items')}`}
                    </span>
                )}
            </td>
            <td className="text-right whitespace-nowrap">
                {delivery.pieces_added_to_stock > 0 ? (
                    <span className="block font-semibold text-green-700">
                        {`+${formatUnits(delivery.pieces_added_to_stock, 'Piece')}`}
                    </span>
                ) : (
                    <span className="block text-slate-400">—</span>
                )}
                {delivery.items_not_in_stock > 0 && (
                    <span className="block text-[13px] font-medium text-amber-700">
                        {`${counted(delivery.items_not_in_stock, 'item', 'items')} not linked`}
                    </span>
                )}
            </td>
            <td className="whitespace-nowrap">{delivery.recorded_by}</td>
            <td className="text-right">
                <button
                    type="button"
                    onClick={(event) => {
                        event.stopPropagation();
                        onView();
                    }}
                    aria-label={`View the delivery of ${formatDateOrdered(delivery.received_on)}`}
                    className={cn(SOLID_BUTTON, 'h-8 px-3 text-[13px]')}
                >
                    <Eye size={14} />
                    <span className="hidden sm:inline">View</span>
                </button>
            </td>
        </tr>
    );
}
