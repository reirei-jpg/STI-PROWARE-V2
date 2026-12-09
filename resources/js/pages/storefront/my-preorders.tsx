import { Head, Link, router } from '@inertiajs/react';
import type { LucideIcon } from 'lucide-react';
import {
    ArrowLeft,
    Ban,
    Banknote,
    CheckCircle2,
    Clock,
    LoaderCircle,
    PackageOpen,
    PackageX,
    Pencil,
    Receipt,
    Search,
    ShoppingBag,
    ShoppingCart,
    X,
    XCircle,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import StudentPreorderController from '@/actions/App/Http/Controllers/StudentPreorderController';
import { useAddToCart } from '@/components/add-to-cart-dialog';
import ConfirmDialog from '@/components/confirm-dialog';
import EditPreorderDialog from '@/components/edit-preorder-dialog';
import Pagination from '@/components/pagination';
import { formatDateOrdered, formatPeso } from '@/lib/format';
import { cn } from '@/lib/utils';
import { home } from '@/routes';
import type { Paginated, StorefrontTileProduct } from '@/types';

type MyPreorder = {
    id: number;
    /** Preorders placed with one press of Preorder share it (and its slip). */
    batch: string;
    product_id: number;
    product_variant_id: number;
    product_name: string;
    photo_url: string | null;
    variant_label: string | null;
    quantity: number;
    /** One piece's price on the day it was preordered; null for older preorders. */
    preordered_price_centavos: number | null;
    status:
        | 'active'
        | 'arrived'
        | 'cancelled'
        | 'not_restocked'
        | 'held'
        | 'ordered'
        | 'hold_ended'
        | 'not_paid';
    status_label: string;
    preorders_close_on: string | null;
    /** When the Coming Soon product is expected to arrive (active preorders only). */
    expected_arrival: string | null;
    /** How many of its pieces get the early-bird price, and that price. */
    early_bird_pieces: number;
    early_bird_price_centavos: number | null;
    /** A sold-out size of an item for sale, waiting to be back in stock. */
    waiting_for_restock: boolean;
    can_cancel: boolean;
    /** Its size, color or quantity can still be changed. */
    can_edit: boolean;
    edited_at: string | null;
    created_at: string | null;
    arrived_at: string | null;
    not_restocked_at: string | null;
    not_restocked_reason: string | null;
    order_id: number | null;
    order_number: string | null;
    order_status: 'placed' | 'paid' | 'picked_up' | 'cancelled' | null;
    hold_ended_at: string | null;
    /** The payment dates (null until the Specialist sets them). */
    pay_from: string | null;
    pay_until: string | null;
    /** The batch's preorder slip (PR-0001), paid at the cashier. */
    slip_id: number | null;
    slip_number: string | null;
    slip_paid: boolean;
    slip_amount_centavos: number | null;
    paid_on: string | null;
    /** Arrived and not bought yet: the store tile, so Add to Cart opens it. */
    product: StorefrontTileProduct | null;
};

type Tab = 'all' | 'to_pay' | 'waiting' | 'arrived' | 'cancelled';

const TABS: { value: Tab; label: string }[] = [
    { value: 'all', label: 'All' },
    { value: 'to_pay', label: 'To Pay' },
    { value: 'waiting', label: 'Waiting to Arrive' },
    { value: 'arrived', label: 'Arrived' },
    { value: 'cancelled', label: 'Cancelled' },
];

const CLOSED: MyPreorder['status'][] = [
    'cancelled',
    'not_restocked',
    'hold_ended',
    'not_paid',
];

/** "Dec 20" (the year only when it is not this year). */
function shortDate(date: string): string {
    return formatDateOrdered(date).replace(`, ${new Date().getFullYear()}`, '');
}

/** The status tag (V1 colors) and the short line under it that says what is next. */
function statusOf(row: MyPreorder): {
    label: string;
    icon: LucideIcon;
    tone: string;
    note: string | null;
} {
    switch (row.status) {
        case 'active':
            return row.slip_id !== null && !row.slip_paid
                ? {
                      label: 'To Pay',
                      icon: Banknote,
                      tone: 'bg-orange-100 text-orange-700',
                      note: `${row.pay_until ? `Pay by ${shortDate(row.pay_until)}` : 'Pay at the cashier'}${row.waiting_for_restock ? ' · Back order' : ''}`,
                  }
                : {
                      label: 'Waiting to Arrive',
                      icon: Clock,
                      tone: 'bg-blue-100 text-blue-700',
                      note: [
                          row.slip_paid ? 'Paid' : null,
                          row.expected_arrival
                              ? `Arrives ${row.expected_arrival}`
                              : row.waiting_for_restock
                                ? 'Waiting for restock'
                                : null,
                      ]
                          .filter(Boolean)
                          .join(' · '),
                  };
        case 'held':
            return {
                label: 'Ready to Pick Up',
                icon: CheckCircle2,
                tone: 'bg-emerald-100 text-emerald-700',
                note: 'Show your slip at the PROWARE office',
            };
        case 'arrived':
            return {
                label: 'Arrived',
                icon: CheckCircle2,
                tone: 'bg-emerald-100 text-emerald-700',
                note: 'Order it before it sells out',
            };
        case 'ordered':
            return {
                label: 'Ordered',
                icon: ShoppingBag,
                tone: 'bg-indigo-100 text-indigo-700',
                note: row.order_number ? `In order ${row.order_number}` : null,
            };
        case 'not_restocked':
            return {
                label: 'Not Restocked',
                icon: PackageX,
                tone: 'bg-red-100 text-red-700',
                note: row.not_restocked_reason,
            };
        case 'not_paid':
            return {
                label: 'Not Paid in Time',
                icon: XCircle,
                tone: 'bg-red-100 text-red-700',
                note: 'The slip was not paid before the deadline',
            };
        case 'hold_ended':
            return {
                label: 'Hold Ended',
                icon: Clock,
                tone: 'bg-slate-100 text-slate-600',
                note: 'Not picked up in time',
            };
        default:
            return {
                label: 'Cancelled',
                icon: Ban,
                tone: 'bg-slate-100 text-slate-600',
                note: null,
            };
    }
}

/** What the row costs: its early-bird pieces at that price, the rest at the price on the day. */
function totalOf(row: MyPreorder): number | null {
    if (row.preordered_price_centavos === null) {
        return null;
    }

    const early =
        row.early_bird_price_centavos === null
            ? 0
            : Math.min(row.early_bird_pieces, row.quantity);

    return (
        early * (row.early_bird_price_centavos ?? 0) +
        (row.quantity - early) * row.preordered_price_centavos
    );
}

const COLUMNS =
    'lg:grid-cols-[minmax(0,1fr)_120px_96px_52px_104px_200px_190px]';

/**
 * My Preorders (10 Dec 2026, the user's chosen table): the tabs and the
 * search together in one box, then one row per size or color with its
 * photo, the day it was preordered, its slip, how many, the total and what
 * is next; View Slip, Change and Cancel while it waits, Add to Cart once it
 * has arrived. Ten rows a page.
 */
export default function MyPreorders({
    preorders,
    counts,
    filters,
}: {
    preorders: Paginated<MyPreorder>;
    counts: Record<Tab, number>;
    filters: { tab: Tab; search: string | null };
}) {
    const [editing, setEditing] = useState<MyPreorder | null>(null);
    const [search, setSearch] = useState(filters.search ?? '');
    const [searching, setSearching] = useState(false);
    const first = useRef(true);

    const visit = (query: { tab?: Tab; search?: string }) =>
        router.get(
            StudentPreorderController.index().url,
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
            <Head title="My Preorders" />

            <div className="mb-3.5 flex flex-wrap items-center gap-x-3 gap-y-3">
                <h1 className="flex items-center gap-2.5 text-xl font-black tracking-tight text-slate-900">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#FFC107] text-amber-950">
                        <Clock className="size-5" />
                    </span>
                    My Preorders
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
                        No preorders yet
                    </h2>
                    <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
                        Press Preorder on an item in the store to reserve it. It
                        will appear here so you can see when it arrives.
                    </p>
                    <Link
                        href={home({ query: { view: 'preorder' } })}
                        className="mt-5 inline-flex h-11 items-center rounded-xl bg-[#0D6EFD] px-5 text-sm font-black text-white transition hover:bg-blue-700 active:scale-95"
                    >
                        See Preorders
                    </Link>
                </div>
            ) : (
                <>
                    <div className="rounded-2xl border border-[#dbe3ee] bg-white shadow-[0_1px_4px_rgba(15,23,42,.05)]">
                        <nav
                            aria-label="Preorder status"
                            className="flex [scrollbar-width:none] gap-0.5 overflow-x-auto px-2"
                        >
                            {TABS.map((tab) => {
                                const open = tab.value === filters.tab;

                                return (
                                    <Link
                                        key={tab.value}
                                        href={StudentPreorderController.index({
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
                                    placeholder="Search your preorders"
                                    aria-label="Search your preorders by item or slip number"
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
                            <span>Item</span>
                            <span>Preordered</span>
                            <span>Slip</span>
                            <span className="text-center">Qty</span>
                            <span className="text-right">Total</span>
                            <span className="pl-2">Status</span>
                            <span />
                        </div>

                        {preorders.data.length === 0 ? (
                            <div className="px-6 py-12 text-center">
                                <p className="text-sm font-semibold text-slate-500">
                                    {filters.search
                                        ? `No preorders match “${filters.search}”.`
                                        : 'No preorders here.'}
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
                                {preorders.data.map((row) => (
                                    <PreorderRow
                                        key={row.id}
                                        row={row}
                                        onEdit={setEditing}
                                    />
                                ))}
                            </ul>
                        )}

                        <Pagination
                            pagination={preorders}
                            itemName="preorders"
                        />
                    </div>
                </>
            )}

            <EditPreorderDialog
                preorder={editing}
                onClose={() => setEditing(null)}
            />
        </>
    );
}

function PreorderRow({
    row,
    onEdit,
}: {
    row: MyPreorder;
    onEdit: (row: MyPreorder) => void;
}) {
    const addToCart = useAddToCart();
    const [confirming, setConfirming] = useState(false);
    const [cancelling, setCancelling] = useState(false);
    const status = statusOf(row);
    const StatusIcon = status.icon;
    const closed = CLOSED.includes(row.status);
    const total = totalOf(row);
    const iconButton =
        'flex size-9 shrink-0 items-center justify-center rounded-[10px] border-[1.5px] bg-white transition active:scale-90';

    const cancel = () => {
        setCancelling(true);
        router.delete(StudentPreorderController.destroy(row.id).url, {
            preserveScroll: true,
            onFinish: () => {
                setCancelling(false);
                setConfirming(false);
            },
        });
    };

    return (
        <li
            data-test="my-preorder"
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
                <span className="flex size-[54px] shrink-0 items-center justify-center overflow-hidden rounded-[11px] border border-slate-200 bg-slate-100 text-slate-300">
                    {row.photo_url ? (
                        <img
                            src={row.photo_url}
                            alt=""
                            className="h-full w-full object-cover"
                        />
                    ) : (
                        <PackageOpen size={20} />
                    )}
                </span>
                <span className="min-w-0">
                    <b className="line-clamp-2 block text-[14.5px] leading-snug font-black text-slate-900">
                        {row.product_name}
                    </b>
                    <span className="text-[13px] font-semibold text-slate-500">
                        {row.variant_label ?? 'One size'}
                    </span>
                </span>
            </div>

            <span
                className={cn(
                    'text-[13px] font-semibold text-slate-500 max-lg:hidden',
                    closed && 'opacity-60',
                )}
            >
                {row.created_at ? formatDateOrdered(row.created_at) : '—'}
            </span>

            <span className={cn('max-lg:hidden', closed && 'opacity-60')}>
                {row.slip_id !== null && row.slip_number ? (
                    <Link
                        href={StudentPreorderController.slip(row.slip_id)}
                        className="font-extrabold text-blue-700 hover:underline"
                        title="View the preorder slip"
                    >
                        {row.slip_number}
                    </Link>
                ) : (
                    <span className="text-slate-400">—</span>
                )}
            </span>

            <span
                className={cn(
                    'text-center font-extrabold text-slate-900 max-lg:hidden',
                    closed && 'opacity-60',
                )}
            >
                {row.quantity}
            </span>

            <span
                className={cn(
                    'text-right font-black text-slate-900 max-lg:col-start-2 max-lg:row-start-1',
                    closed && 'opacity-60',
                )}
            >
                {total === null ? '—' : formatPeso(total)}
                <span className="block text-xs font-semibold text-slate-500 lg:hidden">
                    ×{row.quantity}
                    {row.slip_number && ` · ${row.slip_number}`}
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

            <div className="flex justify-end gap-1.5 max-lg:col-span-2 max-lg:justify-start">
                {row.status === 'arrived' && row.product !== null && (
                    <button
                        type="button"
                        onClick={() =>
                            row.product &&
                            addToCart(row.product, row.product_variant_id)
                        }
                        className="inline-flex h-9 items-center gap-1.5 rounded-[11px] bg-emerald-600 px-3.5 text-[13.5px] font-black text-white transition hover:bg-emerald-700 active:scale-95"
                    >
                        <ShoppingCart size={15} />
                        Add to Cart
                    </button>
                )}
                {row.slip_id !== null &&
                    (row.status === 'active' || row.status === 'held') && (
                        <Link
                            href={StudentPreorderController.slip(row.slip_id)}
                            className="inline-flex h-9 items-center gap-1.5 rounded-[11px] border-[1.5px] border-slate-300 bg-white px-3 text-[13.5px] font-black text-slate-800 transition hover:bg-slate-50 active:scale-95"
                        >
                            <Receipt size={15} />
                            View Slip
                        </Link>
                    )}
                {row.can_edit && (
                    <button
                        type="button"
                        onClick={() => onEdit(row)}
                        aria-label={`Change your preorder for ${row.product_name}`}
                        title="Change the size or how many"
                        className={cn(
                            iconButton,
                            'border-slate-300 text-slate-700 hover:bg-slate-50',
                        )}
                    >
                        <Pencil size={15} />
                    </button>
                )}
                {row.can_cancel && (
                    <button
                        type="button"
                        onClick={() => setConfirming(true)}
                        aria-label={`Cancel your preorder for ${row.product_name}`}
                        title="Cancel this preorder"
                        className={cn(
                            iconButton,
                            'border-red-200 text-red-600 hover:bg-red-50',
                        )}
                    >
                        <XCircle size={16} />
                    </button>
                )}
            </div>

            {/* It cannot be undone, so the buyer answers first. */}
            <ConfirmDialog
                open={confirming}
                title={`Cancel your preorder for ${row.product_name}${row.variant_label ? ` (${row.variant_label})` : ''}?`}
                description="You lose your place in line and any early-bird price. Preordering again puts you at the end of the line. This cannot be undone."
                cancelLabel="Keep It"
                confirmLabel="Cancel Preorder"
                tone="red"
                busy={cancelling}
                onConfirm={cancel}
                onClose={() => setConfirming(false)}
            />
        </li>
    );
}
