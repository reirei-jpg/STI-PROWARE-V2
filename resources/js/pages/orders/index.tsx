import { Head, router, usePage, usePoll } from '@inertiajs/react';
import {
    Ban,
    Eye,
    Hourglass,
    Package,
    Search,
    SearchX,
    ShoppingBag,
    X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import OrderController from '@/actions/App/Http/Controllers/OrderController';
import BuyerCircle from '@/components/buyer-circle';
import ChooseDates from '@/components/choose-dates';
import InputError from '@/components/input-error';
import {
    BOX,
    Cards,
    FigureCard,
    LINE_BUTTON,
    NothingHere,
    PageTop,
    SOLID_BUTTON,
    Tabs,
} from '@/components/new-look';
import OrderDetailsDialog, {
    OrderTag,
} from '@/components/order-details-dialog';
import Pagination from '@/components/pagination';
import { TableScroll } from '@/components/panel';
import { reportPeriods } from '@/components/report-period-bar';
import type { ReportPeriod } from '@/components/report-period-bar';
import SlipScanBox from '@/components/slip-scan-box';
import StaffTag from '@/components/staff-tag';
import { daysWaiting } from '@/lib/dates';
import { formatDateOrdered, formatDateTime, formatPeso } from '@/lib/format';
import { formatUnits } from '@/lib/units';
import { cn, isSameSearch } from '@/lib/utils';
import type { Paginated, SpecialistOrderRow as SpecialistOrder } from '@/types';

type Show = 'paid' | 'placed' | 'picked_up' | 'cancelled' | 'all';

type OrderFilters = ReportPeriod & {
    show: Show;
    search: string | null;
};

/** The cards, which choose the list; the chosen one clicked again shows All. */
const cards: {
    value: Exclude<Show, 'all'>;
    label: string;
    detail: string;
    icon: LucideIcon;
}[] = [
    {
        value: 'paid',
        label: 'Ready to Release',
        detail: 'Paid, hand over the items',
        icon: Package,
    },
    {
        value: 'placed',
        label: 'Pending Payment',
        detail: 'Not yet paid at the cashier',
        icon: Hourglass,
    },
    {
        value: 'picked_up',
        label: 'Released',
        detail: 'Handed over to the buyers',
        icon: ShoppingBag,
    },
    {
        value: 'cancelled',
        label: 'Cancelled',
        detail: 'Cancelled or expired',
        icon: Ban,
    },
];

/** Released and Cancelled keep growing, so they follow the period. */
const dated: Show[] = ['picked_up', 'cancelled'];

const notes: Record<Show, string> = {
    paid: 'Hand over the items, then release them. Earliest payment first.',
    placed: 'First to pay, first served. Oldest order first.',
    picked_up: 'Paid and handed over. Newest first.',
    cancelled: 'Cancelled or expired. Newest first.',
    all: 'Every order, newest first.',
};

const dateHeadings: Record<Show, string> = {
    paid: 'Paid',
    placed: 'Waiting',
    picked_up: 'Released',
    cancelled: 'Cancelled',
    all: 'Last update',
};

/**
 * The Specialist's Orders page (the new look, 11 Dec 2026, from the approved
 * pictures): one search bar on top (typing searches the list by order #,
 * OR# or buyer name; Enter, a USB scanner or the camera opens the slip of an
 * exact PW-0042, PR-0007, slip QR or OR#), 4 cards that choose the list
 * (Ready to Release by default, Pending Payment, Released, Cancelled; the
 * chosen card clicked again shows All), and in one box a line on what the
 * list shows, the period for Released and Cancelled, and a short table whose
 * View opens the order. Orders hold no stock: whoever pays first gets the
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
    const [loading, setLoading] = useState(false);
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
    const card = cards.find((item) => item.value === filters.show);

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

        // Sent with Enter or the camera: an exact slip, order number
        // or OR# opens its slip; anything else is searched in the list.
        if (find) {
            query.find = '1';
        }

        router.get(OrderController.index().url, query, {
            preserveState: true,
            preserveScroll: true,
            replace: true,
            onStart: () => setLoading(true),
            onFinish: () => setLoading(false),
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

    // Enter or the camera: the search waiting to start is dropped,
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

            <div className="space-y-3.5">
                <PageTop title="Orders" />

                <SlipScanBox
                    value={search}
                    onValueChange={setSearch}
                    onOpen={find}
                    openLabel={null}
                    clearable
                    loading={loading}
                    title="Search orders or scan a slip"
                    placeholder="Scan a slip or type an order #, OR# or name"
                />

                <Cards>
                    {cards.map((card) => {
                        const active = filters.show === card.value;

                        return (
                            <FigureCard
                                key={card.value}
                                label={card.label}
                                value={counts[card.value].toLocaleString(
                                    'en-PH',
                                )}
                                detail={card.detail}
                                icon={card.icon}
                                active={active}
                                testId={`card-${card.value}`}
                                // The chosen card clicked again shows every order.
                                onClick={() =>
                                    show({ show: active ? 'all' : card.value })
                                }
                            />
                        );
                    })}
                </Cards>

                <section className={BOX}>
                    <div className="flex min-h-13.5 flex-wrap items-center justify-between gap-x-4 gap-y-2.5 px-4.5 py-2.5">
                        <p
                            data-test="list-note"
                            className="text-sm text-slate-500"
                        >
                            {filters.search
                                ? `Orders that match "${filters.search}"${card ? ` in ${card.label}` : ''}.`
                                : notes[filters.show]}
                        </p>
                        {showsPeriod && (
                            <div className="relative flex max-w-full flex-wrap items-center gap-2">
                                <Tabs
                                    label="Period"
                                    options={reportPeriods}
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
                        {filters.show === 'all' && (
                            <p className="text-sm text-slate-500">
                                Select a card to see one list only.
                            </p>
                        )}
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
                                <TableScroll
                                    stickyActions
                                    className="max-h-none [&_tbody_td:last-child]:shadow-none [&_tbody_tr:hover_td:last-child]:bg-slate-50 [&_thead_th]:shadow-none"
                                >
                                    <table className="w-full min-w-220 text-sm tabular-nums">
                                        <thead>
                                            <tr className="text-left text-[13px] text-slate-500 [&>th]:px-3.5 [&>th]:py-2.25 [&>th]:font-medium [&>th]:whitespace-nowrap [&>th:first-child]:pl-4.5 [&>th:last-child]:pr-4.5">
                                                <th>Order #</th>
                                                <th>Buyer</th>
                                                <th>Items</th>
                                                <th className="text-right">
                                                    Total
                                                </th>
                                                {filters.show === 'all' && (
                                                    <th>Status</th>
                                                )}
                                                <th
                                                    className={cn(
                                                        filters.show ===
                                                            'all' &&
                                                            'hidden 2xl:table-cell',
                                                    )}
                                                >
                                                    {dateHeadings[filters.show]}
                                                </th>
                                                <th>
                                                    <span className="sr-only">
                                                        View
                                                    </span>
                                                </th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {orders.data.map((order) => (
                                                <OrderLine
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
                                {orders.last_page <= 1 && (
                                    <p className="border-t border-slate-200 px-4.5 py-2.75 text-sm text-slate-500">
                                        Showing {orders.from ?? 0} to{' '}
                                        {orders.to ?? 0} of {orders.total}{' '}
                                        {orders.total === 1
                                            ? 'order'
                                            : 'orders'}
                                    </p>
                                )}
                            </>
                        )}
                        <Pagination pagination={orders} itemName="orders" />
                    </div>
                </section>
            </div>

            <OrderDetailsDialog
                order={viewing}
                onClose={() => setViewingId(null)}
                onActed={showOrderAfterStep}
            />
        </>
    );
}

OrdersIndex.layout = { newLook: true };

/** What is shown in place of an empty list, and what to do about it. */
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
    const button = 'h-9 px-3.75 text-sm';

    if (filters.search) {
        return (
            <NothingHere
                icon={SearchX}
                title="No order found"
                detail={
                    card
                        ? `Nothing in ${card} matches "${filters.search}". It may be in another list.`
                        : `Nothing matches "${filters.search}". Check the order # (e.g. PW-0042), the OR# or the buyer's name.`
                }
            >
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                    <button
                        type="button"
                        data-test="clear-search"
                        onClick={onClear}
                        className={cn(LINE_BUTTON, button)}
                    >
                        <X size={16} />
                        Clear search
                    </button>
                    {card && (
                        <button
                            type="button"
                            data-test="search-all"
                            onClick={onSearchAll}
                            className={cn(SOLID_BUTTON, button)}
                        >
                            <Search size={16} />
                            Search all orders
                        </button>
                    )}
                </div>
            </NothingHere>
        );
    }

    if (dated.includes(filters.show) && filters.period !== 'all') {
        return (
            <NothingHere
                icon={ShoppingBag}
                title="No orders in this period"
                detail="Choose another period, or All Time."
            />
        );
    }

    return filters.show === 'paid' ? (
        <NothingHere
            icon={Package}
            title="Nothing to release"
            detail="Orders appear here once the cashier records the payment."
        />
    ) : filters.show === 'placed' ? (
        <NothingHere
            icon={Hourglass}
            title="No orders are pending payment"
            detail="Orders appear here when buyers place them from their cart. You are also notified in the bell."
        />
    ) : (
        <NothingHere
            icon={ShoppingBag}
            title="No orders here"
            detail="Orders appear here when buyers place them from their cart."
        />
    );
}

/** One order: number and when placed, buyer, first item, total, its date, View. */
function OrderLine({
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
        <tr
            data-test="order-row"
            onClick={onView}
            className="cursor-pointer border-t border-slate-200 transition hover:bg-slate-50 [&>td]:px-3.5 [&>td]:py-2.25 [&>td:first-child]:pl-4.5 [&>td:last-child]:pr-4.5"
        >
            <td className="whitespace-nowrap">
                <span className="block font-semibold">{order.number}</span>
                <span className="block text-[13px] text-slate-500">
                    Placed {formatDateOrdered(order.placed_at)}
                </span>
            </td>
            <td>
                <div className="flex items-center gap-2.75">
                    <BuyerCircle name={order.student_name} />
                    <div className="min-w-0">
                        <p className="flex items-center gap-1.5 font-semibold whitespace-nowrap">
                            {order.student_name}
                            {order.is_staff && <StaffTag />}
                        </p>
                        <p className="text-[13px] text-slate-500">
                            {order.student_section ?? '—'}
                        </p>
                    </div>
                </div>
            </td>
            <td>
                {first && (
                    <span
                        className="block max-w-34 truncate font-medium min-[1350px]:max-w-46 2xl:max-w-64"
                        title={[first.product_name, first.variant_label]
                            .filter(Boolean)
                            .join(' · ')}
                    >
                        {first.product_name}
                        {first.variant_label && ` · ${first.variant_label}`}
                    </span>
                )}
                <span className="block text-[13px] text-slate-500">
                    {rest.length > 0 &&
                        `+ ${rest.length} more ${rest.length === 1 ? 'item' : 'items'} · `}
                    {formatUnits(pieces, 'Piece')}
                </span>
            </td>
            <td className="text-right font-semibold whitespace-nowrap">
                {formatPeso(order.total_centavos)}
            </td>
            {/* All: on a narrower screen the date is under the status, so nothing is cut off. */}
            {showsStatus && (
                <td className="whitespace-nowrap">
                    <OrderTag order={order} />
                    <div className="mt-1 2xl:hidden">
                        <OrderDate order={order} short />
                    </div>
                </td>
            )}
            <td
                className={cn(
                    'whitespace-nowrap',
                    showsStatus && 'hidden 2xl:table-cell',
                )}
            >
                <OrderDate order={order} />
            </td>
            <td className="text-right">
                <button
                    type="button"
                    onClick={(event) => {
                        event.stopPropagation();
                        onView();
                    }}
                    aria-label={`View ${order.number ?? 'this order'}`}
                    className={cn(SOLID_BUTTON, 'h-8 px-3 text-[13px]')}
                >
                    <Eye size={14} />
                    <span className="hidden sm:inline">View</span>
                </button>
            </td>
        </tr>
    );
}

/**
 * Pending payment: since when, and how many days. Paid: when, with the OR#
 * (or the old receipt number). Others: when they were released or cancelled,
 * and by whom.
 */
function OrderDate({
    order,
    short = false,
}: {
    order: SpecialistOrder;
    /** One small line: when only. */
    short?: boolean;
}) {
    const [when, note] = ((): [string, string | null | undefined] => {
        switch (order.status) {
            case 'placed': {
                if (!order.placed_at) {
                    return ['Waiting', null];
                }

                const days = daysWaiting(order.placed_at);

                return [
                    days === 'Today'
                        ? `Waiting since ${new Date(order.placed_at).toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' })}`
                        : `Waiting since ${formatDateOrdered(order.placed_at)}`,
                    days,
                ];
            }

            case 'paid':
                return [
                    formatDateOrdered(order.paid_at),
                    order.payment_reference,
                ];
            case 'picked_up':
                return [
                    formatDateTime(order.picked_up_at),
                    order.handled_by && `by ${order.handled_by}`,
                ];
            default:
                return [
                    formatDateTime(order.cancelled_at),
                    order.expired
                        ? 'Expired'
                        : `by ${order.handled_by ?? 'the buyer'}`,
                ];
        }
    })();

    if (short) {
        return <span className="block text-[13px] text-slate-500">{when}</span>;
    }

    return (
        <>
            <span className="block">{when}</span>
            {note && (
                <span
                    className={cn(
                        'block text-[13px]',
                        order.status === 'placed'
                            ? 'font-medium text-amber-700'
                            : 'text-slate-500',
                    )}
                >
                    {note}
                </span>
            )}
        </>
    );
}
