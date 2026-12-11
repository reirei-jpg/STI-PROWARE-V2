import { Head, Link, router } from '@inertiajs/react';
import { Banknote, ClipboardCheck, SearchX } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import CashierController from '@/actions/App/Http/Controllers/CashierController';
import CashierRecordsController from '@/actions/App/Http/Controllers/CashierRecordsController';
import BuyerCircle from '@/components/buyer-circle';
import {
    ListFigure,
    ListTop,
    NothingHere,
    PillGroup,
    RoundSearch,
} from '@/components/cashier-list';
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

            <section className={cn(SOFT_BOX, '-mt-3.5')}>
                <ListTop
                    title="Pending Payment"
                    detail={
                        count === 0
                            ? `No ${tab.many} are waiting.`
                            : currentSearch !== ''
                              ? `${pending.total.toLocaleString('en-PH')} of ${waiting} found.`
                              : `${waiting} waiting.${count > 1 ? ' The longest waiting is first.' : ''}`
                    }
                >
                    <ListFigure label="Total" main>
                        {formatPeso(centavos)}
                    </ListFigure>
                </ListTop>

                <div className="space-y-3 px-5 pt-4 pb-3 sm:px-7">
                    <PillGroup
                        label="Slips shown"
                        testId="tab"
                        value={currentShow}
                        onChange={(value) => visit(value, search)}
                        options={tabs.map(({ value, label }) => ({
                            value,
                            label,
                            count: counts[value].count,
                        }))}
                    />

                    <RoundSearch
                        value={search}
                        onChange={setSearch}
                        loading={loading}
                        placeholder="Search a slip number, buyer name or ID"
                        label="Search pending payment"
                        autoFocus
                        className="max-w-110"
                    />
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
                        <NothingHere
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
                        </NothingHere>
                    ) : counts.all.count === 0 ? (
                        <NothingHere
                            icon={ClipboardCheck}
                            title="Everything is paid"
                            detail="New orders and preorder slips will appear here until they are paid."
                        />
                    ) : (
                        <NothingHere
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
