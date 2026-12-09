import { Head, Link, router } from '@inertiajs/react';
import type { LucideIcon } from 'lucide-react';
import {
    ArrowLeft,
    Ban,
    Banknote,
    CheckCircle2,
    LoaderCircle,
    Package,
    PackageCheck,
    PackageOpen,
    Receipt,
    Search,
    X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import StudentOrderController from '@/actions/App/Http/Controllers/StudentOrderController';
import Pagination from '@/components/pagination';
import { formatDateOrdered, formatPeso } from '@/lib/format';
import { formatUnits } from '@/lib/units';
import { cn } from '@/lib/utils';
import { home } from '@/routes';
import type { OrderRow, Paginated } from '@/types';

type MyOrder = OrderRow & {
    can_cancel: boolean;
    /** The first item's product photo. */
    preview_photo_url: string | null;
};

type Tab = 'all' | 'to_pay' | 'ready' | 'released' | 'cancelled';

const TABS: { value: Tab; label: string }[] = [
    { value: 'all', label: 'All' },
    { value: 'to_pay', label: 'To Pay' },
    { value: 'ready', label: 'Ready to Claim' },
    { value: 'released', label: 'Released' },
    { value: 'cancelled', label: 'Cancelled' },
];

/** "Dec 20" (the year only when it is not this year). */
function shortDate(date: string): string {
    return formatDateOrdered(date).replace(`, ${new Date().getFullYear()}`, '');
}

/** The status tag (V1 colors) and the short line under it that says what is next. */
function statusOf(order: MyOrder): {
    label: string;
    icon: LucideIcon;
    tone: string;
    note: string | null;
} {
    switch (order.status) {
        case 'placed':
            return {
                label: 'To Pay',
                icon: Banknote,
                tone: 'bg-orange-100 text-orange-700',
                note: 'Pay at the cashier with the slip',
            };
        case 'paid':
            return {
                label: 'Ready to Claim',
                icon: PackageCheck,
                tone: 'bg-emerald-100 text-emerald-700',
                note: 'Paid · Claim it at the PROWARE office',
            };
        case 'picked_up':
            return {
                label: 'Released',
                icon: CheckCircle2,
                tone: 'bg-indigo-100 text-indigo-700',
                note: order.picked_up_at
                    ? `Released ${shortDate(order.picked_up_at)}`
                    : null,
            };
        default:
            return {
                label: 'Cancelled',
                icon: Ban,
                tone: 'bg-slate-100 text-slate-600',
                note: order.expired
                    ? 'Not picked up in time'
                    : order.cancel_reason
                      ? `Reason: ${order.cancel_reason}`
                      : null,
            };
    }
}

const COLUMNS = 'lg:grid-cols-[minmax(0,1fr)_110px_120px_104px_220px_130px]';

/**
 * My Orders (10 Dec 2026, like My Preorders): the tabs and the search in
 * one box, then one row per order with its first item, number, the day it
 * was placed, the total, what is next and View Slip. Ten rows a page.
 */
export default function MyOrders({
    orders,
    counts,
    filters,
}: {
    orders: Paginated<MyOrder>;
    counts: Record<Tab, number>;
    filters: { tab: Tab; search: string | null };
}) {
    const [search, setSearch] = useState(filters.search ?? '');
    const [searching, setSearching] = useState(false);
    const first = useRef(true);

    const visit = (query: { tab?: Tab; search?: string }) =>
        router.get(
            StudentOrderController.index().url,
            {
                ...(query.tab && query.tab !== 'all' ? { tab: query.tab } : {}),
                ...(query.search ? { search: query.search } : {}),
            },
            {
                preserveState: true,
                preserveScroll: true,
                replace: true,
                onStart: () => setSearching(true),
                onFinish: () => setSearching(false),
            },
        );

    // The list follows the search box after a short pause in typing.
    useEffect(() => {
        if (first.current) {
            first.current = false;

            return;
        }

        const timer = window.setTimeout(
            () => visit({ tab: filters.tab, search: search.trim() }),
            400,
        );

        return () => window.clearTimeout(timer);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [search]);

    return (
        <>
            <Head title="My Orders" />

            <div className="mb-3.5 flex flex-wrap items-center gap-x-3 gap-y-3">
                <h1 className="flex items-center gap-2.5 text-xl font-black tracking-tight text-slate-900">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#0D6EFD] text-white">
                        <Package className="size-5" />
                    </span>
                    My Orders
                </h1>
                <Link
                    href={home()}
                    className="ml-auto inline-flex h-10 items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-black text-slate-800 transition hover:bg-slate-50 active:scale-95"
                >
                    <ArrowLeft size={17} />
                    Back to the Store
                </Link>
            </div>

            {counts.all === 0 ? (
                <div className="rounded-3xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
                    <PackageOpen size={40} className="mx-auto text-slate-300" />
                    <h2 className="mt-3 text-lg font-black text-slate-800">
                        No orders yet
                    </h2>
                    <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
                        Orders you place from your cart or wishlist appear here.
                    </p>
                    <Link
                        href={home({ query: { view: 'merchandise' } })}
                        className="mt-5 inline-flex h-11 items-center rounded-xl bg-[#0D6EFD] px-5 text-sm font-black text-white transition hover:bg-blue-700 active:scale-95"
                    >
                        See All Merchandise
                    </Link>
                </div>
            ) : (
                <>
                    <div className="rounded-2xl border border-[#dbe3ee] bg-white shadow-[0_1px_4px_rgba(15,23,42,.05)]">
                        <nav
                            aria-label="Order status"
                            className="flex [scrollbar-width:none] gap-0.5 overflow-x-auto px-2"
                        >
                            {TABS.map((tab) => {
                                const open = tab.value === filters.tab;

                                return (
                                    <Link
                                        key={tab.value}
                                        href={StudentOrderController.index({
                                            query: {
                                                ...(tab.value === 'all'
                                                    ? {}
                                                    : { tab: tab.value }),
                                                ...(filters.search
                                                    ? { search: filters.search }
                                                    : {}),
                                            },
                                        })}
                                        preserveScroll
                                        aria-current={open ? 'page' : undefined}
                                        className={cn(
                                            'flex h-[54px] shrink-0 items-center gap-2 border-b-3 px-3.5 font-extrabold whitespace-nowrap transition',
                                            open
                                                ? 'border-[#0D6EFD] text-[#0D4FB8]'
                                                : 'border-transparent text-slate-600 hover:text-slate-900',
                                        )}
                                    >
                                        {tab.label}
                                        <span
                                            className={cn(
                                                'inline-flex h-5 min-w-[22px] items-center justify-center rounded-full px-1.5 text-[11.5px] font-black',
                                                open
                                                    ? 'bg-[#0D6EFD] text-white'
                                                    : 'bg-[#eef2f7] text-slate-600',
                                            )}
                                        >
                                            {counts[tab.value]}
                                        </span>
                                    </Link>
                                );
                            })}
                        </nav>
                        <div className="px-4 pt-1 pb-3">
                            <label className="flex h-10 w-full max-w-80 items-center gap-2 rounded-[11px] border-[1.5px] border-slate-200 px-3 text-slate-400 transition focus-within:border-blue-400">
                                {searching ? (
                                    <LoaderCircle
                                        size={16}
                                        className="animate-spin"
                                    />
                                ) : (
                                    <Search size={16} />
                                )}
                                <input
                                    value={search}
                                    onChange={(event) =>
                                        setSearch(event.target.value)
                                    }
                                    maxLength={100}
                                    placeholder="Search your orders"
                                    aria-label="Search your orders by item or order number"
                                    className="w-full bg-transparent text-sm text-slate-800 outline-none placeholder:text-slate-400"
                                />
                                {search !== '' && (
                                    <button
                                        type="button"
                                        onClick={() => setSearch('')}
                                        aria-label="Clear the search"
                                        title="Clear the search"
                                        className="flex size-6 shrink-0 items-center justify-center rounded-full text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
                                    >
                                        <X size={14} />
                                    </button>
                                )}
                            </label>
                        </div>
                    </div>

                    <div className="mt-3 rounded-[18px] border border-[#dbe3ee] bg-white shadow-[0_1px_4px_rgba(15,23,42,.06)]">
                        <div
                            className={cn(
                                'hidden h-11 items-center gap-3.5 rounded-t-[17px] bg-blue-50 px-4 text-[13px] font-extrabold text-blue-800 lg:grid',
                                COLUMNS,
                            )}
                        >
                            <span>Items</span>
                            <span>Order</span>
                            <span>Placed</span>
                            <span className="text-right">Total</span>
                            <span className="pl-2">Status</span>
                            <span />
                        </div>

                        {orders.data.length === 0 ? (
                            <div className="px-6 py-12 text-center">
                                <p className="text-sm font-semibold text-slate-500">
                                    {filters.search
                                        ? `No orders match “${filters.search}”.`
                                        : 'No orders here.'}
                                </p>
                                <button
                                    type="button"
                                    onClick={() =>
                                        filters.search
                                            ? setSearch('')
                                            : visit({})
                                    }
                                    className="mt-3 inline-flex h-10 items-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-black text-slate-800 transition hover:bg-slate-50 active:scale-95"
                                >
                                    {filters.search
                                        ? 'Clear the Search'
                                        : 'Show All'}
                                </button>
                            </div>
                        ) : (
                            <ul className="divide-y divide-[#eef2f7]">
                                {orders.data.map((order) => (
                                    <OrderLine key={order.id} order={order} />
                                ))}
                            </ul>
                        )}

                        <Pagination pagination={orders} itemName="orders" />
                    </div>
                </>
            )}
        </>
    );
}

function OrderLine({ order }: { order: MyOrder }) {
    const status = statusOf(order);
    const StatusIcon = status.icon;
    const closed = order.status === 'cancelled';
    const firstItem = order.items[0];
    const more = order.items.length - 1;

    return (
        <li
            data-test="my-order"
            className={cn(
                'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3.5 gap-y-2 px-4 py-3 last:rounded-b-[17px]',
                COLUMNS,
                closed && 'bg-slate-50/50',
            )}
        >
            <div
                className={cn(
                    'flex min-w-0 items-center gap-3',
                    closed && 'opacity-60',
                )}
            >
                <span className="flex size-[52px] shrink-0 items-center justify-center overflow-hidden rounded-[11px] border border-slate-200 bg-slate-100 text-slate-300">
                    {order.preview_photo_url ? (
                        <img
                            src={order.preview_photo_url}
                            alt=""
                            className="h-full w-full object-cover"
                        />
                    ) : (
                        <PackageOpen size={20} />
                    )}
                </span>
                <span className="min-w-0">
                    <b className="line-clamp-2 block text-[14.5px] leading-snug font-black text-slate-900">
                        {firstItem?.set_name ??
                            firstItem?.product_name ??
                            'Order'}
                    </b>
                    <span className="text-[13px] font-semibold text-slate-500">
                        {more > 0
                            ? `+ ${more} more ${more === 1 ? 'item' : 'items'}`
                            : firstItem
                              ? [
                                    firstItem.variant_label,
                                    formatUnits(
                                        firstItem.quantity,
                                        firstItem.unit_name,
                                    ),
                                ]
                                    .filter(Boolean)
                                    .join(' · ')
                              : ''}
                    </span>
                </span>
            </div>

            <span className={cn('max-lg:hidden', closed && 'opacity-60')}>
                <Link
                    href={StudentOrderController.slip(order.id)}
                    className="font-extrabold text-blue-700 hover:underline"
                    title="View the issuance slip"
                >
                    {order.number}
                </Link>
            </span>

            <span
                className={cn(
                    'text-[13px] font-semibold text-slate-500 max-lg:hidden',
                    closed && 'opacity-60',
                )}
            >
                {order.placed_at ? formatDateOrdered(order.placed_at) : '—'}
            </span>

            <span
                className={cn(
                    'text-right font-black text-slate-900 max-lg:col-start-2 max-lg:row-start-1',
                    closed && 'opacity-60',
                )}
            >
                {formatPeso(order.total_centavos)}
                <span className="block text-xs font-semibold text-slate-500 lg:hidden">
                    {order.number}
                </span>
            </span>

            <div className="pl-2 max-lg:col-span-2 max-lg:pl-0">
                <span
                    className={cn(
                        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-black',
                        status.tone,
                    )}
                >
                    <StatusIcon size={13} />
                    {status.label}
                </span>
                {status.note && (
                    <p className="mt-1 text-xs font-bold text-slate-500">
                        {status.note}
                    </p>
                )}
            </div>

            <div className="flex justify-end max-lg:col-span-2 max-lg:justify-start">
                <Link
                    href={StudentOrderController.slip(order.id)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-[11px] border-[1.5px] border-slate-300 bg-white px-3 text-[13.5px] font-black text-slate-800 transition hover:bg-slate-50 active:scale-95"
                >
                    <Receipt size={15} />
                    View Slip
                </Link>
            </div>
        </li>
    );
}
