import { Head, Link, router } from '@inertiajs/react';
import {
    Banknote,
    ClipboardCheck,
    LoaderCircle,
    Search,
    SearchX,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import CashierController from '@/actions/App/Http/Controllers/CashierController';
import CashierRecordsController from '@/actions/App/Http/Controllers/CashierRecordsController';
import BuyerCircle from '@/components/buyer-circle';
import Pagination from '@/components/pagination';
import StaffTag from '@/components/staff-tag';
import { NAVY_BUTTON, SOFT_BOX } from '@/lib/cashier-look';
import { daysWaiting } from '@/lib/dates';
import { formatDateOrdered, formatPeso } from '@/lib/format';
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

/** The buttons that choose the list, and what its rows are called. */
const tabs: { value: Show; label: string; one: string; many: string }[] = [
    { value: 'all', label: 'All', one: 'slip', many: 'slips' },
    { value: 'orders', label: 'Orders', one: 'order', many: 'orders' },
    {
        value: 'slips',
        label: 'Preorder Slips',
        one: 'preorder slip',
        many: 'preorder slips',
    },
];

/**
 * Pending Payment (the look of the slips since 11 Dec 2026, from the approved
 * picture): one wide box with a navy top (how many slips are waiting and
 * their total), the buttons All / Orders / Preorder Slips, one search box
 * (slip number, buyer name or ID, for a buyer without the slip), and the
 * orders and preorder slips not paid yet, the longest waiting first. Record
 * Payment opens the slip. The words "to collect" are not used: buyers are
 * not pressed to pay (at the user's word).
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
    const [loading, setLoading] = useState(false);
    const firstRender = useRef(true);

    const visit = (show: Show, typed: string) =>
        router.get(
            CashierRecordsController.awaiting().url,
            {
                ...(show === 'all' ? {} : { show }),
                ...(typed.trim() === '' ? {} : { search: typed.trim() }),
            },
            {
                preserveState: true,
                replace: true,
                onStart: () => setLoading(true),
                onFinish: () => setLoading(false),
            },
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
    const tab = tabs.find((one) => one.value === currentShow) ?? tabs[0];
    const { count, centavos } = counts[tab.value];
    const waiting = `${count.toLocaleString('en-PH')} ${count === 1 ? tab.one : tab.many}`;

    return (
        <>
            <Head title="Pending Payment" />

            <section className={cn(SOFT_BOX, '-mt-3.5 overflow-hidden')}>
                <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 bg-[linear-gradient(115deg,#0b1f4d_0%,#16397f_55%,#2160c9_100%)] px-5 py-3.5 text-white sm:px-7">
                    <div>
                        <h1 className="text-[21px] leading-snug font-black">
                            Pending Payment
                        </h1>
                        <p
                            data-test="pending-summary"
                            className="text-[13.5px] font-semibold text-white/80"
                        >
                            {count === 0
                                ? `No ${tab.many} are waiting.`
                                : currentSearch !== ''
                                  ? `${pending.total.toLocaleString('en-PH')} of ${waiting} found.`
                                  : `${waiting} waiting.${count > 1 ? ' The longest waiting is first.' : ''}`}
                        </p>
                    </div>
                    <div className="sm:text-right">
                        <p className="text-[13px] font-bold text-white/80">
                            Total
                        </p>
                        <p
                            data-test="pending-total"
                            className="text-[26px] leading-tight font-black whitespace-nowrap text-[#FFD400]"
                        >
                            {formatPeso(centavos)}
                        </p>
                    </div>
                </header>

                <div className="space-y-3 px-5 pt-4 pb-3 sm:px-7">
                    <div
                        role="group"
                        aria-label="Show"
                        className="inline-flex max-w-full overflow-x-auto rounded-full bg-slate-200/70 p-1"
                    >
                        {tabs.map(({ value, label }) => {
                            const active = value === currentShow;

                            return (
                                <button
                                    key={value}
                                    type="button"
                                    data-test={`tab-${value}`}
                                    aria-pressed={active}
                                    onClick={() =>
                                        !active && visit(value, search)
                                    }
                                    className={cn(
                                        'inline-flex h-9.5 items-center gap-1.5 rounded-full px-2.5 text-[13px] font-black whitespace-nowrap transition outline-none focus-visible:ring-4 focus-visible:ring-blue-200 active:scale-[0.98] sm:gap-2 sm:px-4.5 sm:text-sm',
                                        active
                                            ? 'bg-[#16397f] text-white shadow-[0_6px_14px_-6px_rgba(15,42,99,0.6)]'
                                            : 'text-slate-600 hover:bg-white hover:text-slate-900',
                                    )}
                                >
                                    {label}
                                    <span
                                        className={cn(
                                            'rounded-full px-2 py-px text-[12.5px]',
                                            active
                                                ? 'bg-white/20'
                                                : 'bg-white text-slate-700',
                                        )}
                                    >
                                        {counts[value].count.toLocaleString(
                                            'en-PH',
                                        )}
                                    </span>
                                </button>
                            );
                        })}
                    </div>

                    <label className="flex h-11 max-w-110 items-center gap-2.5 rounded-full bg-slate-100 px-4.5 text-slate-500 transition focus-within:bg-white focus-within:ring-2 focus-within:ring-blue-400 hover:bg-slate-200/60 focus-within:hover:bg-white">
                        {loading ? (
                            <LoaderCircle
                                size={18}
                                className="shrink-0 animate-spin"
                            />
                        ) : (
                            <Search size={18} className="shrink-0" />
                        )}
                        <input
                            value={search}
                            onChange={(event) => setSearch(event.target.value)}
                            maxLength={100}
                            autoFocus
                            placeholder="Search a slip number, buyer name or ID"
                            className="w-full min-w-0 bg-transparent text-sm font-semibold text-slate-800 outline-none placeholder:font-normal placeholder:text-slate-500"
                            aria-label="Search pending payment"
                        />
                    </label>
                </div>

                <div
                    aria-busy={loading}
                    className={cn(
                        'transition-opacity',
                        loading && 'pointer-events-none opacity-50',
                    )}
                >
                    {pending.data.length > 0 ? (
                        <div className="overflow-x-auto pb-2">
                            <table className="w-full min-w-215 text-sm">
                                <thead>
                                    <tr className="text-[13px] text-slate-500 [&>th]:px-2.5 [&>th]:py-2 [&>th]:font-bold">
                                        <th className="pl-5! text-left sm:pl-7!">
                                            Slip
                                        </th>
                                        <th className="text-left">Buyer</th>
                                        <th className="text-left">Items</th>
                                        <th className="text-left">Waiting</th>
                                        <th className="text-right">
                                            Amount due
                                        </th>
                                        <th className="sticky right-0 bg-white pr-5! sm:pr-7!">
                                            <span className="sr-only">
                                                Record Payment
                                            </span>
                                        </th>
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
                        </div>
                    ) : currentSearch !== '' ? (
                        <Nothing
                            icon={SearchX}
                            title={`No ${tab.many} match "${currentSearch}"`}
                            detail="Check the slip number, buyer name or ID. A paid slip is in Payment History."
                        >
                            <button
                                type="button"
                                data-test="clear-search"
                                onClick={() => {
                                    setSearch('');
                                    visit(currentShow, '');
                                }}
                                className={cn(
                                    NAVY_BUTTON,
                                    'mt-4 h-10 px-5 text-sm',
                                )}
                            >
                                Clear search
                            </button>
                        </Nothing>
                    ) : counts.all.count === 0 ? (
                        <Nothing
                            icon={ClipboardCheck}
                            title="Everything is paid"
                            detail="New orders and preorder slips will appear here until they are paid."
                        />
                    ) : (
                        <Nothing
                            icon={ClipboardCheck}
                            title={`No ${tab.many} are waiting`}
                            detail={`New ${tab.many} will appear here until they are paid.`}
                        />
                    )}
                    <Pagination pagination={pending} itemName={tab.many} />
                </div>
            </section>
        </>
    );
}

/** One slip not paid yet: number and kind, buyer and ID, items, how long, amount, Record Payment. */
function PendingRow({ row }: { row: AwaitingRow }) {
    return (
        <tr
            data-test="pending-row"
            className="group border-t border-slate-100 transition hover:bg-[#f5f8fe] [&>td]:h-16 [&>td]:px-2.5 [&>td]:py-2"
        >
            <td className="pl-5! whitespace-nowrap sm:pl-7!">
                <span className="block text-[15px] font-black text-[#16397f]">
                    {row.number}
                </span>
                <span className="block text-[13px] text-slate-500">
                    {row.kind === 'order' ? 'Order' : 'Preorder'}
                </span>
            </td>
            <td className="min-w-44">
                <div className="flex items-center gap-3">
                    <BuyerCircle name={row.buyer_name} />
                    <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-1.5 text-[15px] leading-snug font-black text-slate-900">
                            {row.buyer_name}
                            {row.is_staff && <StaffTag />}
                        </p>
                        {row.buyer_id && (
                            <p className="text-[13px] text-slate-500">
                                {row.buyer_id}
                            </p>
                        )}
                    </div>
                </div>
            </td>
            <td>
                <span
                    title={row.for}
                    className="line-clamp-2 max-w-72 font-bold text-slate-800"
                >
                    {row.for}
                </span>
                {row.pay_until && (
                    <span className="block text-[13px] font-bold whitespace-nowrap text-amber-700">
                        Pay by {formatDateOrdered(row.pay_until)}
                    </span>
                )}
            </td>
            <td className="whitespace-nowrap">
                {row.since && (
                    <>
                        <span className="block text-[15px] font-black text-amber-700">
                            {daysWaiting(row.since)}
                        </span>
                        <span className="block text-[13px] text-slate-500">
                            Placed {formatDateOrdered(row.since)}
                        </span>
                    </>
                )}
            </td>
            <td className="text-right text-base font-black whitespace-nowrap text-slate-900">
                {formatPeso(row.amount_centavos)}
            </td>
            <td className="sticky right-0 bg-white pr-5! text-right transition group-hover:bg-[#f5f8fe] sm:pr-7!">
                <Link
                    href={CashierController.record({
                        query: { code: row.number ?? '' },
                    })}
                    aria-label={`Record Payment for ${row.number}`}
                    className={cn(
                        NAVY_BUTTON,
                        'inline-flex h-10 items-center gap-2 px-3 text-sm outline-none focus-visible:ring-4 focus-visible:ring-blue-200 sm:px-4.5',
                    )}
                >
                    <Banknote size={17} />
                    <span className="hidden sm:inline">Record Payment</span>
                </Link>
            </td>
        </tr>
    );
}

/** What is shown in place of an empty list. */
function Nothing({
    icon: Icon,
    title,
    detail,
    children,
}: {
    icon: LucideIcon;
    title: string;
    detail: string;
    children?: ReactNode;
}) {
    return (
        <div
            data-test="nothing-pending"
            className="flex flex-col items-center px-6 pt-10 pb-14 text-center"
        >
            <span className="flex size-18 items-center justify-center rounded-full bg-blue-50 text-[#16397f]">
                <Icon size={32} />
            </span>
            <p className="mt-3.5 max-w-full text-lg font-black break-words text-slate-900">
                {title}
            </p>
            <p className="mt-1 text-[14.5px] text-slate-500">{detail}</p>
            {children}
        </div>
    );
}
