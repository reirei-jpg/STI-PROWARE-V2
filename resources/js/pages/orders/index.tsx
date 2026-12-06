import { Head, router, usePage, usePoll } from '@inertiajs/react';
import {
    Ban,
    Eye,
    Hourglass,
    Package,
    Search,
    ShoppingBag,
    X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import OrderController from '@/actions/App/Http/Controllers/OrderController';
import OrderDetailsDialog from '@/components/order-details-dialog';
import { orderCardLabels, OrderStatusBadge } from '@/components/order-items';
import PageHeader from '@/components/page-header';
import Pagination from '@/components/pagination';
import Panel, { TableHeading, TableScroll } from '@/components/panel';
import ReportPeriodBar from '@/components/report-period-bar';
import type { ReportPeriod } from '@/components/report-period-bar';
import SlipScanBox from '@/components/slip-scan-box';
import StaffTag from '@/components/staff-tag';
import { formatDateOrdered, formatDateTime, formatPeso } from '@/lib/format';
import { formatUnits } from '@/lib/units';
import { cn, isSameSearch } from '@/lib/utils';
import type { Paginated, SpecialistOrderRow as SpecialistOrder } from '@/types';

type Show = 'paid' | 'placed' | 'picked_up' | 'cancelled' | 'all';

type OrderFilters = ReportPeriod & {
    show: Show;
    search: string | null;
};

/**
 * The cards, which choose the list; the chosen one clicked again shows All.
 * Each has its status colour (V1's, as the badges) and its own icon, so they
 * are told apart at a glance (6 Dec 2026); the chosen one is tinted in its
 * colour. No coloured edge: the user finds it weird.
 */
const cards: {
    value: Exclude<Show, 'all'>;
    label: string;
    icon: LucideIcon;
    /** Label and icon colours. */
    tone: string;
    iconBox: string;
    /** The chosen card. */
    chosen: string;
}[] = [
    {
        value: 'paid',
        label: 'Ready to Release',
        icon: Package,
        tone: 'text-blue-700',
        iconBox: 'bg-blue-100',
        chosen: 'border-blue-500 bg-blue-50 ring-2 ring-blue-100 hover:bg-blue-50',
    },
    {
        value: 'placed',
        label: 'Awaiting Payment',
        icon: Hourglass,
        tone: 'text-amber-700',
        iconBox: 'bg-amber-100',
        chosen: 'border-amber-500 bg-amber-50 ring-2 ring-amber-100 hover:bg-amber-50',
    },
    {
        value: 'picked_up',
        label: 'Released',
        icon: ShoppingBag,
        tone: 'text-emerald-700',
        iconBox: 'bg-emerald-100',
        chosen: 'border-emerald-500 bg-emerald-50 ring-2 ring-emerald-100 hover:bg-emerald-50',
    },
    {
        value: 'cancelled',
        label: 'Cancelled',
        icon: Ban,
        tone: 'text-red-700',
        iconBox: 'bg-red-100',
        chosen: 'border-red-500 bg-red-50 ring-2 ring-red-100 hover:bg-red-50',
    },
];

/** Released and Cancelled keep growing, so they follow the period. */
const dated: Show[] = ['picked_up', 'cancelled'];

const notes: Record<Show, string> = {
    paid: 'Paid at the cashier. Hand over the items, then release them. Earliest payment first.',
    placed: 'Awaiting payment at the cashier. First to pay, first served. Oldest first.',
    picked_up: 'Paid and handed over in the period. Newest first.',
    cancelled: 'Cancelled by the buyer in the period. Newest first.',
    all: 'Every order, newest first.',
};

const dateHeadings: Record<Show, string> = {
    paid: 'Paid',
    placed: 'Waiting',
    picked_up: 'Released',
    cancelled: 'Cancelled',
    all: 'Status',
};

/**
 * The Specialist's Orders page (new look, 6 Dec 2026, from the approved
 * picture): one search box on top (typing searches the list by order #,
 * OR# or buyer name; Enter, Search, a USB scanner or the camera opens the
 * slip of an exact PW-0042, PR-0007, slip QR or OR#), 4 coloured cards that
 * choose the list (Ready to Release by default, Awaiting Payment, Released,
 * Cancelled; the chosen card clicked again shows All), the period for
 * Released and Cancelled, one line on what the list shows, and a short
 * table whose View opens the order. Orders hold no stock: whoever pays first gets the
 * items. Only the buyer can cancel an order.
 */
export default function OrdersIndex({
    orders,
    filters,
    counts,
    viewing: viewingAfterStep = null,
}: {
    orders: Paginated<SpecialistOrder>;
    filters: OrderFilters;
    counts: Record<Exclude<Show, 'all'>, number>;
    /** The open order asked for again after a step, once it left this list. */
    viewing?: SpecialistOrder | null;
}) {
    const { errors } = usePage<{ errors: Record<string, string> }>().props;
    const [search, setSearch] = useState(filters.search ?? '');
    const [viewingId, setViewingId] = useState<number | null>(null);
    // Not searched as typed: the first render, and a code sent with find.
    const skipSearch = useRef(true);
    const searchTimer = useRef<number | undefined>(undefined);
    // The open order follows the list, so it updates after each step. When
    // it moves to another card (e.g. released), it is asked for again, and
    // the popup stays open on it until closed; meanwhile the last version
    // seen is kept, so the popup does not blink.
    const lastSeen = useRef<SpecialistOrder | null>(null);
    const viewing =
        viewingId === null
            ? null
            : (orders.data.find((order) => order.id === viewingId) ??
              (viewingAfterStep?.id === viewingId ? viewingAfterStep : null) ??
              (lastSeen.current?.id === viewingId ? lastSeen.current : null));
    lastSeen.current = viewing;
    const showsPeriod = dated.includes(filters.show);

    const showOrderAfterStep = (orderId: number) =>
        router.reload({ only: ['viewing'], data: { viewing: orderId } });

    // The list checks every 10 seconds, so an order paid, released or
    // cancelled elsewhere (the cashier, the phone, the buyer) changes by
    // itself: its Release button goes away, also in an open popup.
    const watchedId = viewingId;
    usePoll(
        10000,
        () =>
            watchedId === null
                ? { only: ['orders', 'counts'] }
                : {
                      only: ['orders', 'counts', 'viewing'],
                      data: { viewing: watchedId },
                  },
        { mode: 'rest' },
    );

    const show = (next: Partial<OrderFilters>, find = false) => {
        const merged = { ...filters, ...next };
        const query: Record<string, string> = {};

        // Ready to Release and All Time are the defaults, so they stay out of the address.
        if (merged.show !== 'paid') {
            query.show = merged.show;
        }

        // Only Released and Cancelled have a period.
        if (dated.includes(merged.show) && merged.period !== 'all') {
            query.period = merged.period;

            if (merged.period === 'custom') {
                query.date_from = merged.date_from;
                query.date_to = merged.date_to;
            }
        }

        if (merged.search) {
            query.search = merged.search;
        }

        // Sent with Enter, Search or the camera: an exact slip, order number
        // or OR# opens its slip; anything else is searched in the list.
        if (find) {
            query.find = '1';
        }

        router.get(OrderController.index().url, query, {
            preserveState: true,
            preserveScroll: true,
            replace: true,
        });
    };

    // Search as the Specialist types, after a short pause.
    useEffect(() => {
        if (skipSearch.current) {
            skipSearch.current = false;

            return;
        }

        if (isSameSearch(search, filters.search)) {
            return;
        }

        searchTimer.current = window.setTimeout(
            () => show({ search: search.trim() === '' ? null : search.trim() }),
            400,
        );

        return () => window.clearTimeout(searchTimer.current);
        // Only the typed search starts a new search.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [search]);

    // Enter, Search or the camera: the search waiting to start is dropped,
    // so it cannot cut off the slip being opened.
    const find = (code: string) => {
        window.clearTimeout(searchTimer.current);

        if (code !== search) {
            skipSearch.current = true;
            setSearch(code);
        }

        show({ search: code }, true);
    };

    return (
        <>
            <Head title="Orders" />

            <div className="space-y-4">
                <PageHeader
                    title="Orders"
                    description="Orders from the storefront. The cashier records each payment; release the items once paid. First to pay, first served."
                />

                <SlipScanBox
                    compact
                    value={search}
                    onValueChange={setSearch}
                    onOpen={find}
                    openLabel="Search"
                    openIcon={Search}
                    title="Search orders or scan a slip"
                    placeholder="Scan a slip or type an order #, OR# or name"
                />

                <section className="grid gap-3 sm:grid-cols-4">
                    {cards.map((card) => {
                        const active = filters.show === card.value;
                        const Icon = card.icon;

                        return (
                            <button
                                key={card.value}
                                type="button"
                                // The chosen card clicked again shows every order.
                                onClick={() =>
                                    show({ show: active ? 'all' : card.value })
                                }
                                aria-pressed={active}
                                className={cn(
                                    'flex items-center justify-between gap-3 rounded-2xl border bg-white px-5 py-3 text-left shadow-sm transition hover:bg-slate-50',
                                    active ? card.chosen : 'border-slate-200',
                                )}
                            >
                                <span className="flex flex-col">
                                    <span
                                        className={cn(
                                            'text-xs font-black tracking-wide uppercase',
                                            card.tone,
                                        )}
                                    >
                                        {card.label}
                                    </span>
                                    <span className="mt-0.5 text-xl font-black tracking-tight text-slate-900">
                                        {counts[card.value].toLocaleString(
                                            'en-PH',
                                        )}
                                    </span>
                                </span>
                                <span
                                    className={cn(
                                        'flex size-10 shrink-0 items-center justify-center rounded-xl',
                                        card.iconBox,
                                        card.tone,
                                    )}
                                >
                                    <Icon size={20} />
                                </span>
                            </button>
                        );
                    })}
                </section>

                {showsPeriod && (
                    <Panel>
                        <ReportPeriodBar
                            filters={filters}
                            error={errors.date_from ?? errors.date_to}
                            onChange={show}
                        />
                    </Panel>
                )}

                <Panel>
                    <p className="border-b border-slate-100 px-5 py-3 text-sm text-slate-500">
                        {notes[filters.show]}
                    </p>

                    {orders.data.length === 0 ? (
                        <EmptyList
                            filters={filters}
                            onSearchAll={() => show({ show: 'all' })}
                            onClear={() => {
                                setSearch('');
                                show({ search: null });
                            }}
                        />
                    ) : (
                        <>
                            <TableScroll stickyActions>
                                <table className="w-full">
                                    <thead className="bg-slate-50">
                                        <tr>
                                            <TableHeading>Order #</TableHeading>
                                            <TableHeading>Buyer</TableHeading>
                                            <TableHeading>Items</TableHeading>
                                            <TableHeading align="right">
                                                Total
                                            </TableHeading>
                                            <TableHeading>
                                                {dateHeadings[filters.show]}
                                            </TableHeading>
                                            <TableHeading align="right">
                                                Actions
                                            </TableHeading>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {orders.data.map((order) => (
                                            <OrderTableRow
                                                key={order.id}
                                                order={order}
                                                showsStatus={
                                                    filters.show === 'all'
                                                }
                                                onView={() =>
                                                    setViewingId(order.id)
                                                }
                                            />
                                        ))}
                                    </tbody>
                                </table>
                            </TableScroll>

                            <Pagination pagination={orders} itemName="orders" />
                        </>
                    )}
                </Panel>
            </div>

            <OrderDetailsDialog
                order={viewing}
                onClose={() => setViewingId(null)}
                onActed={showOrderAfterStep}
            />
        </>
    );
}

function EmptyList({
    filters,
    onSearchAll,
    onClear,
}: {
    filters: OrderFilters;
    onSearchAll: () => void;
    onClear: () => void;
}) {
    const card = cards.find((item) => item.value === filters.show)?.label;

    return (
        <div className="px-6 py-14 text-center">
            <ShoppingBag size={44} className="mx-auto text-slate-300" />
            <h3 className="mt-4 text-lg font-black text-slate-800">
                {filters.search
                    ? 'No order matches your search'
                    : 'No orders here'}
            </h3>
            <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-500">
                {filters.search
                    ? `Nothing matches "${filters.search}"${card ? ` in ${card}` : ''}. Check the order number (e.g. PW-0042), the OR# or the buyer's name${card ? ', or search all orders' : ''}.`
                    : dated.includes(filters.show) && filters.period !== 'all'
                      ? 'No orders in this period. Choose another period, or All Time.'
                      : 'Orders appear here when buyers place them from their cart. You are also notified in the bell.'}
            </p>
            {filters.search && (
                <div className="mt-6 flex flex-wrap justify-center gap-2">
                    {card && (
                        <button
                            type="button"
                            onClick={onSearchAll}
                            className="inline-flex items-center gap-2 rounded-xl bg-[#0D6EFD] px-5 py-3 text-sm font-black text-white shadow-sm transition hover:bg-blue-700"
                        >
                            <Search size={17} />
                            Search all orders
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={onClear}
                        className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-black text-slate-700 shadow-sm transition hover:bg-slate-50"
                    >
                        <X size={17} />
                        Clear search
                    </button>
                </div>
            )}
        </div>
    );
}

/** One order: number and when placed, buyer, first item, total, its date, View. */
function OrderTableRow({
    order,
    showsStatus,
    onView,
}: {
    order: SpecialistOrder;
    showsStatus: boolean;
    onView: () => void;
}) {
    const [first, ...rest] = order.items;
    const pieces = order.items.reduce(
        (sum, item) => sum + item.quantity * item.pieces_per_unit,
        0,
    );

    return (
        <tr className="border-t border-slate-100 align-top transition hover:bg-slate-50/70">
            <td className="px-4 py-2.5 whitespace-nowrap">
                <p className="font-mono text-sm font-black text-blue-700">
                    {order.number}
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                    Placed {formatDateOrdered(order.placed_at)}
                </p>
            </td>
            <td className="px-4 py-2.5">
                <p className="flex flex-wrap items-center gap-1.5 text-sm font-bold text-slate-800">
                    {order.student_name}
                    {order.is_staff && <StaffTag />}
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                    {order.student_section ?? '—'}
                </p>
            </td>
            <td className="px-4 py-2.5">
                {first && (
                    <p className="max-w-64 truncate text-sm text-slate-800">
                        {first.product_name}
                        {first.variant_label && (
                            <span className="text-slate-500">
                                {' '}
                                · {first.variant_label}
                            </span>
                        )}
                    </p>
                )}
                <p className="mt-0.5 text-xs text-slate-500">
                    {rest.length > 0
                        ? `+ ${rest.length} more ${rest.length === 1 ? 'item' : 'items'} · ${formatUnits(pieces, 'Piece')}`
                        : formatUnits(pieces, 'Piece')}
                </p>
            </td>
            <td className="px-4 py-2.5 text-right text-sm font-black whitespace-nowrap text-slate-900">
                {formatPeso(order.total_centavos)}
            </td>
            <td className="px-4 py-2.5">
                {/* All: the status (as its card names it) above its date. */}
                {showsStatus && (
                    <div className="mb-1">
                        <OrderStatusBadge
                            order={order}
                            label={
                                order.expired
                                    ? 'Expired'
                                    : orderCardLabels[order.status]
                            }
                        />
                    </div>
                )}
                <OrderDate order={order} />
            </td>
            <td className="px-4 py-2.5 text-right">
                <button
                    type="button"
                    onClick={onView}
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 text-sm font-black whitespace-nowrap text-blue-700 transition hover:bg-blue-100"
                >
                    <Eye size={15} />
                    View
                </button>
            </td>
        </tr>
    );
}

/**
 * Awaiting payment: how long it has waited, in V1's waiting amber. Paid:
 * when, with the OR# (or the old receipt number). Others: when they were
 * released or cancelled, and by whom.
 */
function OrderDate({ order }: { order: SpecialistOrder }) {
    if (order.status === 'placed') {
        const placed = new Date(order.placed_at ?? Date.now());
        const days = Math.max(
            0,
            Math.floor((Date.now() - placed.getTime()) / 86_400_000),
        );

        return (
            <p className="text-sm font-black whitespace-nowrap text-amber-600">
                {days === 0
                    ? 'Today'
                    : `${days} ${days === 1 ? 'day' : 'days'}`}
            </p>
        );
    }

    if (order.status === 'paid') {
        return (
            <div className="text-sm whitespace-nowrap text-slate-800">
                <p>{formatDateOrdered(order.paid_at)}</p>
                {order.payment_reference && (
                    <p className="mt-0.5 text-xs text-slate-500">
                        {order.payment_reference}
                    </p>
                )}
            </div>
        );
    }

    if (order.status === 'picked_up') {
        return (
            <p className="text-sm whitespace-nowrap text-slate-800">
                {formatDateTime(order.picked_up_at)}
                {order.handled_by && (
                    <span className="mt-0.5 block text-xs text-slate-500">
                        by {order.handled_by}
                    </span>
                )}
            </p>
        );
    }

    return (
        <p className="text-sm whitespace-nowrap text-slate-800">
            {formatDateTime(order.cancelled_at)}
            <span className="mt-0.5 block text-xs text-slate-500">
                {order.expired ? 'Expired' : (order.handled_by ?? '')}
            </span>
        </p>
    );
}
