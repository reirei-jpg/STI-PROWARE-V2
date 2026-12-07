import { Head, Link, router, usePage } from '@inertiajs/react';
import {
    AlarmClock,
    Boxes,
    ClipboardList,
    Eye,
    FileScan,
    PackageCheck,
    Search,
    SearchX,
    Truck,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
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
import StatusCard from '@/components/status-card';
import type { StatusCardTone } from '@/components/status-card';
import { formatDateOrdered, formatDateTime, formatPeso } from '@/lib/format';
import { managesStock } from '@/lib/roles';
import { formatUnits } from '@/lib/units';
import { isSameSearch } from '@/lib/utils';
import type {
    Auth,
    ItemOrdered,
    Paginated,
    PurchaseOrderCard,
    PurchaseOrderFilters,
    PurchaseOrderSummary,
    PurchaseOrderTotals,
} from '@/types';

const cardLabels: {
    value: PurchaseOrderCard;
    label: string;
    icon: LucideIcon;
    tone: StatusCardTone;
    /** The line above the table. */
    listNote: string;
}[] = [
    {
        value: 'all',
        label: 'All Orders',
        icon: ClipboardList,
        tone: 'blue',
        listNote:
            'Every order uploaded. The ones still waiting come first, the oldest at the top.',
    },
    {
        value: 'awaiting',
        label: 'Awaiting Delivery',
        icon: Truck,
        tone: 'amber',
        listNote: 'Orders with pieces still to come, the oldest at the top.',
    },
    {
        value: 'delayed',
        label: 'Delayed Deliveries',
        icon: AlarmClock,
        tone: 'red',
        listNote: 'Ask Head Office about these. The oldest is at the top.',
    },
    {
        value: 'completed',
        label: 'Completed',
        icon: PackageCheck,
        tone: 'emerald',
        listNote:
            'Orders that fully arrived, then the ones closed with some missing.',
    },
];

/**
 * Purchase Orders (laid out like Orders, 7 Dec 2026): search on top with See
 * the items on its right (which has the list's totals), four cards that
 * choose the list (All Orders by default, Awaiting Delivery, Delayed
 * Deliveries, Completed; chosen again = All Orders), the Date Ordered period
 * in its own card, and a table that fits the screen.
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
                scope={chosenCard.label}
                totals={summary}
                onClose={() => setShowingItems(false)}
            />

            <div className="space-y-4">
                <PageHeader
                    title="Purchase Orders"
                    description={
                        canUpload
                            ? 'eStore orders approved by the School Admin and uploaded to PROWARE.'
                            : 'The eStore orders the Specialist uploaded. View only.'
                    }
                />

                <section className="rounded-2xl border border-slate-200 bg-white p-2.5 shadow-sm">
                    <div className="flex flex-col gap-2.5 sm:flex-row">
                        <label className="flex h-11 flex-1 items-center gap-2 rounded-xl border border-slate-200 px-3 text-slate-400 focus-within:border-blue-400 focus-within:ring-2 focus-within:ring-blue-100">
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
                        <button
                            type="button"
                            onClick={openItems}
                            disabled={summary.orders_count === 0}
                            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-black text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400 disabled:shadow-none"
                        >
                            <Boxes size={16} />
                            See the items
                        </button>
                    </div>
                    {errors.search && (
                        <p className="mt-2 px-1 text-sm font-semibold text-red-600">
                            {errors.search}
                        </p>
                    )}
                </section>

                <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                    {cardLabels.map((card) => {
                        const active = filters.show === card.value;

                        return (
                            <StatusCard
                                key={card.value}
                                label={card.label}
                                value={`${cards[card.value].toLocaleString('en-PH')} ${cards[card.value] === 1 ? 'order' : 'orders'}`}
                                note={notes[card.value]}
                                icon={card.icon}
                                tone={card.tone}
                                active={active}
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
                </section>

                <Panel>
                    <ReportPeriodBar
                        filters={filters}
                        error={errors.date_from ?? errors.date_to}
                        onChange={show}
                    />
                </Panel>

                <Panel>
                    <p className="border-b border-slate-100 px-5 py-3 text-sm text-slate-500">
                        {chosenCard.listNote}
                    </p>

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
