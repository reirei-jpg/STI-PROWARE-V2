import { Head, Link, router, usePage } from '@inertiajs/react';
import { Eye, PackageCheck, Plus, Search, SearchX, Truck } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import DeliveryController from '@/actions/App/Http/Controllers/DeliveryController';
import DeliveryDetailsDialog from '@/components/delivery-details-dialog';
import DeliveryProgress from '@/components/delivery-progress';
import PageHeader from '@/components/page-header';
import Pagination from '@/components/pagination';
import Panel, { TableHeading, TableScroll } from '@/components/panel';
import PurchaseOrderDetailsDialog from '@/components/purchase-order-details-dialog';
import RecordDeliveryDialog from '@/components/record-delivery-dialog';
import ReportPeriodBar from '@/components/report-period-bar';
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
    WaitingOrderRow,
} from '@/types';

const primaryButtonClasses =
    'inline-flex items-center justify-center gap-2 rounded-xl bg-[#0D6EFD] px-5 py-3 text-sm font-black text-white shadow-lg shadow-blue-500/20 transition hover:bg-blue-700';

/**
 * Stock In > Receive Stock (cleaned up 1 Dec 2026), like the reports: three
 * small cards that choose the list (Awaiting Delivery by default, Delayed
 * Deliveries, Received), the period of the received deliveries in its own
 * card, search on the left, and tables that fit the screen. Head Office
 * gives no delivery date, so the Date Ordered is what is known. The
 * Specialist and the School Admin both receive stock.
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
    const [viewingId, setViewingId] = useState<number | null>(null);
    const [recordingId, setRecordingId] = useState<number | null>(null);
    // The order opened with View Order, shown here (not on Purchase Orders).
    const [viewingOrderId, setViewingOrderId] = useState<number | null>(null);
    const firstRender = useRef(true);
    const showingReceived = filters.show === 'received';

    const show = (next: Partial<DeliveryFilters>) => {
        const merged = { ...filters, ...next };
        const query: Record<string, string> = {};

        // Awaiting Delivery and This Month are the defaults, so they stay out of the address.
        if (merged.show !== 'awaiting') {
            query.show = merged.show;
        }

        if (merged.period !== 'month') {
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

    const openDetails = (delivery: DeliveryListItem) => {
        setViewingId(delivery.id);
        router.reload({ data: { details: delivery.id }, only: ['details'] });
    };

    const cardList: {
        value: DeliveriesShow;
        label: string;
        count: number;
        detail: string;
        alert?: boolean;
    }[] = [
        {
            value: 'awaiting',
            label: 'Awaiting Delivery',
            count: cards.awaiting,
            detail: `${cards.awaiting_items.toLocaleString('en-PH')} ${cards.awaiting_items === 1 ? 'item' : 'items'} still to come`,
        },
        {
            value: 'delayed',
            label: 'Delayed Deliveries',
            count: cards.delayed,
            detail: `${cards.follow_up_days}+ days since ordered`,
            alert: cards.delayed > 0,
        },
        {
            value: 'received',
            label: 'Received',
            count: cards.received,
            detail: `${formatUnits(cards.received_pieces, 'Piece')} added to stock`,
        },
    ];

    return (
        <>
            <Head title="Receive Stock" />

            <div className="space-y-6">
                <PageHeader
                    title="Receive Stock"
                    description={
                        canRecord
                            ? 'Purchase orders still to arrive from Head Office, and the deliveries received. Receiving a delivery adds its items to stock.'
                            : 'Purchase orders still to arrive from Head Office, and the deliveries received. View only.'
                    }
                    actions={
                        canRecord && (
                            <Link
                                href={DeliveryController.create()}
                                className={primaryButtonClasses}
                            >
                                <Plus size={18} />
                                Receive Stock
                            </Link>
                        )
                    }
                />

                <section className="grid gap-4 sm:grid-cols-3">
                    {cardList.map((card) => {
                        const active = filters.show === card.value;

                        return (
                            <button
                                key={card.value}
                                type="button"
                                onClick={() => {
                                    setSearch('');
                                    show({ show: card.value, search: null });
                                }}
                                aria-pressed={active}
                                className={cn(
                                    'flex flex-col rounded-2xl border bg-white px-5 py-4 text-left shadow-sm transition hover:bg-slate-50',
                                    active
                                        ? 'border-[#0D6EFD] ring-2 ring-blue-100'
                                        : 'border-slate-200',
                                )}
                            >
                                <span className="text-xs font-black tracking-wide text-slate-500 uppercase">
                                    {card.label}
                                </span>
                                <span className="mt-1 flex items-baseline gap-2">
                                    <span
                                        className={cn(
                                            'text-xl font-black tracking-tight',
                                            card.alert
                                                ? 'text-red-600'
                                                : 'text-slate-900',
                                        )}
                                    >
                                        {card.count.toLocaleString('en-PH')}
                                    </span>
                                    <span className="text-xs font-bold text-slate-500">
                                        · {card.detail}
                                    </span>
                                </span>
                            </button>
                        );
                    })}
                </section>

                {showingReceived && (
                    <Panel>
                        <ReportPeriodBar
                            filters={filters}
                            error={errors.date_from ?? errors.date_to}
                            onChange={show}
                        />
                    </Panel>
                )}

                <Panel>
                    <div className="border-b border-slate-100 px-6 py-4">
                        <label className="flex h-11 w-full items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-slate-400 shadow-sm focus-within:border-blue-400 focus-within:ring-2 focus-within:ring-blue-100 sm:w-80">
                            <Search size={18} className="shrink-0" />
                            <input
                                type="search"
                                maxLength={40}
                                value={search}
                                onChange={(event) =>
                                    setSearch(event.target.value)
                                }
                                placeholder={
                                    showingReceived
                                        ? 'Search Order #, SI # or DR #'
                                        : 'Search Order #'
                                }
                                className="w-full min-w-0 bg-transparent text-sm font-semibold text-slate-800 outline-none placeholder:font-normal placeholder:text-slate-400"
                                aria-label={
                                    showingReceived
                                        ? 'Search Order #, SI # or DR #'
                                        : 'Search Order #'
                                }
                            />
                        </label>
                        {errors.search && (
                            <p className="mt-2 text-sm font-semibold text-red-600">
                                {errors.search}
                            </p>
                        )}
                    </div>

                    {deliveries && (
                        <ReceivedTable
                            deliveries={deliveries}
                            searched={Boolean(filters.search)}
                            onView={openDetails}
                        />
                    )}
                    {waitingOrders && (
                        <WaitingTable
                            orders={waitingOrders}
                            delayedOnly={filters.show === 'delayed'}
                            searched={Boolean(filters.search)}
                            followUpDays={cards.follow_up_days}
                            canRecord={canRecord}
                            onRecord={setRecordingId}
                            onOpen={setViewingOrderId}
                        />
                    )}
                </Panel>
            </div>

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
                canLink={canRecord}
                onClose={() => setViewingId(null)}
            />
        </>
    );
}

/** The message shown when a list is empty. */
function EmptyList({
    searched,
    title,
    text,
}: {
    searched: boolean;
    title: string;
    text: string;
}) {
    return (
        <div className="px-6 py-16 text-center">
            {searched ? (
                <SearchX size={44} className="mx-auto text-slate-300" />
            ) : (
                <PackageCheck size={44} className="mx-auto text-slate-300" />
            )}
            <h3 className="mt-4 text-lg font-black text-slate-800">
                {searched ? 'Nothing matches the search' : title}
            </h3>
            <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-500">
                {searched ? 'Check the number typed.' : text}
            </p>
        </div>
    );
}

/** Received deliveries of the period, newest first. */
function ReceivedTable({
    deliveries,
    searched,
    onView,
}: {
    deliveries: Paginated<DeliveryListItem>;
    searched: boolean;
    onView: (delivery: DeliveryListItem) => void;
}) {
    if (deliveries.data.length === 0) {
        return (
            <EmptyList
                searched={searched}
                title="No deliveries received in this period"
                text="Choose another period, or All Time."
            />
        );
    }

    return (
        <>
            <TableScroll stickyActions className="max-h-none [&_th]:px-2.5">
                <table className="w-full min-w-180">
                    <thead className="bg-slate-50">
                        <tr>
                            <TableHeading>Date Received</TableHeading>
                            <TableHeading>Order #</TableHeading>
                            <TableHeading>SI # / DR #</TableHeading>
                            <TableHeading>Items</TableHeading>
                            <TableHeading align="right">
                                Pieces Added
                            </TableHeading>
                            <TableHeading>Recorded By</TableHeading>
                            <TableHeading align="right">Actions</TableHeading>
                        </tr>
                    </thead>
                    <tbody>
                        {deliveries.data.map((delivery) => (
                            <tr
                                key={delivery.id}
                                onClick={() => onView(delivery)}
                                className="cursor-pointer border-t border-slate-100 align-top text-sm transition hover:bg-slate-50"
                            >
                                <td className="px-2.5 py-4 font-black whitespace-nowrap text-slate-900">
                                    {formatDateOrdered(delivery.received_on)}
                                </td>
                                <td className="px-2.5 py-4 font-mono text-xs font-black text-blue-700">
                                    {delivery.orders.map((order) => (
                                        <p
                                            key={order.id}
                                            className={cn(
                                                'whitespace-nowrap',
                                                !order.order_number &&
                                                    'font-normal text-slate-400',
                                            )}
                                        >
                                            {order.order_number
                                                ? `#${order.order_number}`
                                                : 'No order #'}
                                        </p>
                                    ))}
                                </td>
                                <td className="px-2.5 py-4 font-mono text-xs text-slate-700">
                                    {delivery.sales_invoice_number ||
                                    delivery.delivery_receipt_number ? (
                                        <>
                                            {delivery.sales_invoice_number && (
                                                <p className="whitespace-nowrap">
                                                    SI{' '}
                                                    {
                                                        delivery.sales_invoice_number
                                                    }
                                                </p>
                                            )}
                                            {delivery.delivery_receipt_number && (
                                                <p className="whitespace-nowrap">
                                                    DR{' '}
                                                    {
                                                        delivery.delivery_receipt_number
                                                    }
                                                </p>
                                            )}
                                        </>
                                    ) : (
                                        <span className="font-sans text-slate-400">
                                            —
                                        </span>
                                    )}
                                </td>
                                <td className="min-w-40 px-2.5 py-4">
                                    {delivery.first_item && (
                                        <p className="max-w-56 truncate font-bold text-slate-800">
                                            {delivery.first_item.product ??
                                                delivery.first_item.description}
                                        </p>
                                    )}
                                    {delivery.items_count > 1 && (
                                        <p className="mt-0.5 text-xs text-slate-500">
                                            + {delivery.items_count - 1} more{' '}
                                            {delivery.items_count === 2
                                                ? 'item'
                                                : 'items'}
                                        </p>
                                    )}
                                </td>
                                <td className="px-2.5 py-4 text-right">
                                    <p className="font-black whitespace-nowrap text-emerald-700">
                                        {delivery.pieces_added_to_stock > 0
                                            ? `+${formatUnits(delivery.pieces_added_to_stock, 'Piece')}`
                                            : '—'}
                                    </p>
                                    {delivery.items_not_in_stock > 0 && (
                                        <p className="mt-1 text-xs font-bold whitespace-nowrap text-amber-700">
                                            {delivery.items_not_in_stock === 1
                                                ? '1 item not linked'
                                                : `${delivery.items_not_in_stock} items not linked`}
                                        </p>
                                    )}
                                </td>
                                <td className="px-2.5 py-4 text-slate-700">
                                    {delivery.recorded_by}
                                </td>
                                <td className="px-2.5 py-4 text-right">
                                    <button
                                        type="button"
                                        onClick={(event) => {
                                            event.stopPropagation();
                                            onView(delivery);
                                        }}
                                        className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 text-sm font-black whitespace-nowrap text-blue-700 transition hover:bg-blue-100"
                                    >
                                        <Eye size={15} />
                                        View Details
                                    </button>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </TableScroll>

            <Pagination pagination={deliveries} itemName="deliveries" />
        </>
    );
}

/** Purchase orders still to arrive, the oldest Date Ordered first. */
function WaitingTable({
    orders,
    delayedOnly,
    searched,
    followUpDays,
    canRecord,
    onRecord,
    onOpen,
}: {
    orders: Paginated<WaitingOrderRow>;
    delayedOnly: boolean;
    searched: boolean;
    followUpDays: number;
    canRecord: boolean;
    onRecord: (purchaseOrderId: number) => void;
    /** Opens the order's details here, without leaving Receive Stock. */
    onOpen: (purchaseOrderId: number) => void;
}) {
    if (orders.data.length === 0) {
        return (
            <EmptyList
                searched={searched}
                title={
                    delayedOnly
                        ? 'No delayed deliveries'
                        : 'No purchase orders awaiting delivery'
                }
                text={
                    delayedOnly
                        ? `Every purchase order still awaiting delivery was ordered less than ${followUpDays} days ago.`
                        : 'Every purchase order has been delivered.'
                }
            />
        );
    }

    return (
        <>
            <TableScroll stickyActions className="max-h-none [&_th]:px-2.5">
                <table className="w-full min-w-180">
                    <thead className="bg-slate-50">
                        <tr>
                            <TableHeading>Order #</TableHeading>
                            <TableHeading>Date Ordered</TableHeading>
                            <TableHeading>Days Waiting</TableHeading>
                            <TableHeading>Received So Far</TableHeading>
                            <TableHeading align="right">
                                Still to Come
                            </TableHeading>
                            <TableHeading align="right">Actions</TableHeading>
                        </tr>
                    </thead>
                    <tbody>
                        {orders.data.map((order) => (
                            <tr
                                key={order.id}
                                className="border-t border-slate-100 align-top text-sm transition hover:bg-slate-50"
                            >
                                <td className="px-2.5 py-4">
                                    <p
                                        className={cn(
                                            'font-mono font-black whitespace-nowrap',
                                            order.order_number
                                                ? 'text-blue-700'
                                                : 'text-slate-400',
                                        )}
                                    >
                                        {order.order_number
                                            ? `#${order.order_number}`
                                            : 'No order #'}
                                    </p>
                                    <p className="mt-0.5 text-xs text-slate-500">
                                        {order.items_count}{' '}
                                        {order.items_count === 1
                                            ? 'item'
                                            : 'items'}
                                    </p>
                                </td>
                                <td className="px-2.5 py-4 whitespace-nowrap text-slate-700">
                                    {formatDateOrdered(order.date_ordered)}
                                </td>
                                <td
                                    className={cn(
                                        'px-2.5 py-4 font-black whitespace-nowrap',
                                        order.days_since_ordered >= followUpDays
                                            ? 'text-red-600'
                                            : 'text-blue-700',
                                    )}
                                >
                                    {order.days_since_ordered}{' '}
                                    {order.days_since_ordered === 1
                                        ? 'day'
                                        : 'days'}
                                </td>
                                <td className="min-w-40 px-2.5 py-4">
                                    <DeliveryProgress progress={order} />
                                </td>
                                <td className="px-2.5 py-4 text-right font-black text-slate-900">
                                    {order.quantity_remaining.toLocaleString(
                                        'en-PH',
                                    )}
                                    <span className="block text-xs font-normal text-slate-500">
                                        as ordered
                                    </span>
                                </td>
                                <td className="px-2.5 py-4 text-right">
                                    <div className="flex justify-end gap-2">
                                        {canRecord && (
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    onRecord(order.id)
                                                }
                                                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#0D6EFD] px-3 text-sm font-black whitespace-nowrap text-white transition hover:bg-blue-700"
                                            >
                                                <Truck size={15} />
                                                Receive
                                            </button>
                                        )}
                                        <button
                                            type="button"
                                            onClick={() => onOpen(order.id)}
                                            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 text-sm font-black whitespace-nowrap text-blue-700 transition hover:bg-blue-100"
                                        >
                                            <Eye size={15} />
                                            View Order
                                        </button>
                                    </div>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </TableScroll>

            <Pagination pagination={orders} itemName="orders" />
        </>
    );
}
