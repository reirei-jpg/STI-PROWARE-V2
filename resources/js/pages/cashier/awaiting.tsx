import { Head, Link, router } from '@inertiajs/react';
import type { LucideIcon } from 'lucide-react';
import {
    Banknote,
    ClipboardList,
    Hourglass,
    Search,
    ShoppingBag,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import CashierController from '@/actions/App/Http/Controllers/CashierController';
import CashierRecordsController from '@/actions/App/Http/Controllers/CashierRecordsController';
import PageHeader from '@/components/page-header';
import Pagination from '@/components/pagination';
import Panel, { TableHeading, TableScroll } from '@/components/panel';
import StaffTag from '@/components/staff-tag';
import { formatDateOrdered, formatDateTime, formatPeso } from '@/lib/format';
import { cn, isSameSearch } from '@/lib/utils';
import type { AwaitingRow, Paginated } from '@/types';

type Show = 'all' | 'orders' | 'slips';

type Summary = {
    orders: number;
    slips: number;
    total_centavos: number;
    orders_centavos: number;
    slips_centavos: number;
};

/** The cards that choose the list, each in its own colour with its own icon. */
const cards: {
    value: Show;
    label: string;
    icon: LucideIcon;
    tone: string;
    iconBox: string;
    chosen: string;
}[] = [
    {
        value: 'all',
        label: 'All Pending',
        icon: Hourglass,
        tone: 'text-slate-700',
        iconBox: 'bg-slate-100',
        chosen: 'border-slate-400 bg-slate-50 ring-2 ring-slate-200 hover:bg-slate-50',
    },
    {
        value: 'orders',
        label: 'Orders',
        icon: ShoppingBag,
        tone: 'text-amber-700',
        iconBox: 'bg-amber-100',
        chosen: 'border-amber-500 bg-amber-50 ring-2 ring-amber-100 hover:bg-amber-50',
    },
    {
        value: 'slips',
        label: 'Preorder Slips',
        icon: ClipboardList,
        tone: 'text-blue-700',
        iconBox: 'bg-blue-100',
        chosen: 'border-blue-500 bg-blue-50 ring-2 ring-blue-100 hover:bg-blue-50',
    },
];

const notes: Record<Show, string> = {
    all: 'All orders and preorder slips not paid yet. First to pay, first served.',
    orders: 'Orders placed and not paid yet. First to pay, first served.',
    slips: 'Preorder slips not paid yet, for preorders still waiting for their items.',
};

const itemNames: Record<Show, string> = {
    all: 'orders and preorder slips',
    orders: 'orders',
    slips: 'preorder slips',
};

/**
 * Pending Payment (new look 6 Dec 2026, from the approved picture): one
 * search box (slip number, buyer name or ID, for a buyer without the slip),
 * three cards that choose the list (All Pending, Orders, Preorder Slips,
 * each with how many and how much to collect), and one table of the orders
 * and preorder slips not paid yet, the longest waiting first. Record
 * Payment opens the slip, ready to collect.
 */
export default function PendingPayment({
    search: currentSearch,
    show: currentShow,
    pending,
    summary,
}: {
    search: string;
    show: Show;
    pending: Paginated<AwaitingRow>;
    summary: Summary;
}) {
    const [search, setSearch] = useState(currentSearch);
    const firstRender = useRef(true);

    const visit = (show: Show, typed: string) =>
        router.get(
            CashierRecordsController.awaiting().url,
            {
                ...(show === 'all' ? {} : { show }),
                ...(typed.trim() === '' ? {} : { search: typed.trim() }),
            },
            { preserveState: true, replace: true },
        );

    useEffect(() => {
        if (firstRender.current) {
            firstRender.current = false;

            return;
        }

        if (isSameSearch(search, currentSearch)) {
            return;
        }

        const timer = window.setTimeout(() => visit(currentShow, search), 400);

        return () => window.clearTimeout(timer);
        // Only the typed search starts a new search.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [search]);

    const counts: Record<Show, { count: number; centavos: number }> = {
        all: {
            count: summary.orders + summary.slips,
            centavos: summary.total_centavos,
        },
        orders: { count: summary.orders, centavos: summary.orders_centavos },
        slips: { count: summary.slips, centavos: summary.slips_centavos },
    };

    return (
        <>
            <Head title="Pending Payment" />

            <div className="space-y-5">
                <PageHeader
                    title="Pending Payment"
                    description="Orders and preorder slips not paid yet, the longest waiting first."
                />

                <section className="rounded-2xl border border-slate-200 bg-white p-2.5 shadow-sm">
                    <label className="flex h-11 items-center gap-2 rounded-xl border border-slate-200 px-3 text-slate-400 focus-within:border-blue-400 focus-within:ring-2 focus-within:ring-blue-100">
                        <Search size={18} className="shrink-0" />
                        <input
                            value={search}
                            onChange={(event) => setSearch(event.target.value)}
                            maxLength={100}
                            autoFocus
                            placeholder="Search a slip number, buyer name or ID"
                            className="w-full min-w-0 bg-transparent text-sm font-semibold text-slate-800 outline-none placeholder:font-normal placeholder:text-slate-400"
                            aria-label="Search pending payment"
                        />
                    </label>
                </section>

                <section className="grid gap-4 sm:grid-cols-3">
                    {cards.map((card) => {
                        const active = currentShow === card.value;
                        const Icon = card.icon;

                        return (
                            <button
                                key={card.value}
                                type="button"
                                data-test={`card-${card.value}`}
                                // The chosen card clicked again shows them all.
                                onClick={() =>
                                    visit(
                                        active ? 'all' : card.value,
                                        currentSearch,
                                    )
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
                                    <span className="mt-0.5 text-2xl font-black tracking-tight text-slate-900">
                                        {counts[
                                            card.value
                                        ].count.toLocaleString('en-PH')}
                                    </span>
                                    <span className="text-xs font-bold text-slate-500">
                                        {formatPeso(
                                            counts[card.value].centavos,
                                        )}{' '}
                                        to collect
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

                <Panel>
                    <p className="border-b border-slate-100 px-5 py-3 text-sm font-semibold text-slate-500">
                        {notes[currentShow]}
                    </p>

                    {pending.data.length === 0 ? (
                        <p className="px-6 py-10 text-center text-sm text-slate-500">
                            {currentSearch !== ''
                                ? `No ${itemNames[currentShow]} pending payment match "${currentSearch}".`
                                : `No ${itemNames[currentShow]} are pending payment.`}
                        </p>
                    ) : (
                        <TableScroll stickyActions>
                            <table className="w-full">
                                <thead className="bg-slate-50">
                                    <tr>
                                        <TableHeading>Slip</TableHeading>
                                        <TableHeading>Buyer</TableHeading>
                                        <TableHeading>For</TableHeading>
                                        <TableHeading>Waiting</TableHeading>
                                        <TableHeading align="right">
                                            Amount Due
                                        </TableHeading>
                                        <TableHeading align="right">
                                            <span className="sr-only">
                                                Record
                                            </span>
                                        </TableHeading>
                                    </tr>
                                </thead>
                                <tbody>
                                    {pending.data.map((row) => (
                                        <PendingRow
                                            key={`${row.kind}-${row.id}`}
                                            row={row}
                                        />
                                    ))}
                                </tbody>
                            </table>
                        </TableScroll>
                    )}
                    <Pagination
                        pagination={pending}
                        itemName={itemNames[currentShow]}
                    />
                </Panel>
            </div>
        </>
    );
}

/** One slip not paid yet: number and kind, buyer and ID, what for, how long, amount, Record Payment. */
function PendingRow({ row }: { row: AwaitingRow }) {
    const days =
        row.since === null
            ? null
            : Math.max(
                  0,
                  Math.floor(
                      (Date.now() - new Date(row.since).getTime()) / 86_400_000,
                  ),
              );

    return (
        <tr className="border-t border-slate-100 transition hover:bg-slate-50/70">
            <td className="px-5 py-3 whitespace-nowrap">
                <span className="font-mono text-sm font-black text-blue-700">
                    {row.number}
                </span>
                <span
                    className={cn(
                        'ml-2 rounded-full px-2 py-0.5 text-xs font-black',
                        row.kind === 'order'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-blue-100 text-blue-700',
                    )}
                >
                    {row.kind === 'order' ? 'Order' : 'Preorder'}
                </span>
            </td>
            <td className="px-5 py-3">
                <span className="flex flex-wrap items-center gap-1.5 text-sm font-bold text-slate-800">
                    {row.buyer_name}
                    {row.is_staff && <StaffTag />}
                </span>
                {row.buyer_id && (
                    <span className="block text-xs text-slate-500">
                        {row.buyer_id}
                    </span>
                )}
            </td>
            <td className="px-5 py-3 text-sm text-slate-700">
                <span className="block max-w-64 truncate">{row.for}</span>
                {row.pay_until && (
                    <span className="block text-xs font-bold text-amber-700">
                        Pay by {formatDateOrdered(row.pay_until)}
                    </span>
                )}
            </td>
            <td className="px-5 py-3 text-sm whitespace-nowrap">
                {days !== null && (
                    <span className="block font-black text-amber-700">
                        {days === 0
                            ? 'Today'
                            : `${days} ${days === 1 ? 'day' : 'days'}`}
                    </span>
                )}
                <span className="block text-xs text-slate-500">
                    since {formatDateTime(row.since)}
                </span>
            </td>
            <td className="px-5 py-3 text-right text-sm font-black whitespace-nowrap text-slate-900">
                {formatPeso(row.amount_centavos)}
            </td>
            <td className="px-5 py-3 text-right">
                <Link
                    href={CashierController.record({
                        query: { code: row.number ?? '' },
                    })}
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#0D6EFD] px-3.5 text-sm font-black whitespace-nowrap text-white transition hover:bg-blue-700"
                >
                    <Banknote size={15} />
                    Record Payment
                </Link>
            </td>
        </tr>
    );
}
