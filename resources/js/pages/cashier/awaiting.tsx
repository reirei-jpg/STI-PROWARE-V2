import { Head, Link, router } from '@inertiajs/react';
import type { LucideIcon } from 'lucide-react';
import {
    Banknote,
    ClipboardCheck,
    ClipboardList,
    Clock,
    Hourglass,
    SearchX,
    ShoppingBag,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import CashierController from '@/actions/App/Http/Controllers/CashierController';
import CashierRecordsController from '@/actions/App/Http/Controllers/CashierRecordsController';
import BuyerCircle from '@/components/buyer-circle';
import {
    BOX,
    Cards,
    FigureCard,
    NothingHere,
    PageTop,
    SearchBar,
    SOLID_BUTTON,
} from '@/components/new-look';
import Pagination from '@/components/pagination';
import { TableScroll } from '@/components/panel';
import StaffTag from '@/components/staff-tag';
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

/** The cards that choose the list, and what its rows are called. */
const lists: {
    value: Show;
    label: string;
    icon: LucideIcon;
    one: string;
    many: string;
}[] = [
    {
        value: 'all',
        label: 'All slips',
        icon: Hourglass,
        one: 'slip',
        many: 'slips',
    },
    {
        value: 'orders',
        label: 'Orders',
        icon: ShoppingBag,
        one: 'order',
        many: 'orders',
    },
    {
        value: 'slips',
        label: 'Preorder Slips',
        icon: ClipboardList,
        one: 'preorder slip',
        many: 'preorder slips',
    },
];

/**
 * Pending Payment (the new look, 11 Dec 2026, from the approved pictures):
 * the cards All slips, Orders and Preorder Slips with their totals choose the
 * list, and Longest waiting opens the slip that has waited the longest; one
 * search (slip number, buyer name or ID, for a buyer without the slip); and
 * the orders and preorder slips not paid yet, the longest waiting first.
 * Record Payment opens the slip. The words "to collect" are not used: buyers
 * are not pressed to pay (at the user's word).
 */
export default function PendingPayment({
    search: currentSearch,
    show: currentShow,
    pending,
    summary,
    longest,
}: {
    search: string;
    show: Show;
    pending: Paginated<AwaitingRow>;
    summary: Summary;
    /** The slip that has waited the longest, whatever list is shown. */
    longest: AwaitingRow | null;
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
                preserveScroll: true,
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
    const list = lists.find((one) => one.value === currentShow) ?? lists[0];

    return (
        <>
            <Head title="Pending Payment" />

            <div className="space-y-3.5">
                <PageTop title="Pending Payment" />

                <Cards>
                    {lists.map(({ value, label, icon, one, many }) => {
                        const { count, centavos } = counts[value];

                        return (
                            <FigureCard
                                key={value}
                                label={label}
                                value={formatPeso(centavos)}
                                detail={
                                    count === 0
                                        ? `No ${many} waiting`
                                        : `${count.toLocaleString('en-PH')} ${count === 1 ? one : many} waiting`
                                }
                                icon={icon}
                                active={value === list.value}
                                testId={`tab-${value}`}
                                // The chosen one clicked again shows them all.
                                onClick={() =>
                                    visit(
                                        value === list.value ? 'all' : value,
                                        search,
                                    )
                                }
                            />
                        );
                    })}
                    <FigureCard
                        label="Longest waiting"
                        value={
                            longest === null || longest.since === null
                                ? 'None'
                                : daysWaiting(longest.since)
                        }
                        detail={
                            longest === null
                                ? 'Everything is paid'
                                : `${longest.number}, ${longest.buyer_name}`
                        }
                        icon={Clock}
                        title={
                            longest === null
                                ? undefined
                                : `Record the payment of ${longest.number}`
                        }
                        testId="card-longest"
                        href={
                            longest === null
                                ? undefined
                                : CashierController.record({
                                      query: { code: longest.number ?? '' },
                                  })
                        }
                    />
                </Cards>

                <section className={BOX}>
                    <div className="px-4.5 py-3">
                        <SearchBar
                            value={search}
                            onChange={setSearch}
                            loading={loading}
                            found={
                                isSameSearch(search, currentSearch)
                                    ? pending.total
                                    : null
                            }
                            placeholder="Search a slip number, buyer name or ID"
                            label="Search pending payment"
                            autoFocus
                        />
                    </div>

                    <div
                        aria-busy={loading}
                        className={cn(
                            'overflow-hidden rounded-b-[21px] border-t border-slate-200 transition-opacity',
                            loading && 'pointer-events-none opacity-50',
                        )}
                    >
                        {pending.data.length > 0 ? (
                            <TableScroll
                                stickyActions
                                className="max-h-none [&_tbody_td:last-child]:shadow-none [&_tbody_tr:hover_td:last-child]:bg-slate-50 [&_thead_th]:shadow-none"
                            >
                                <table className="w-full min-w-215 text-sm tabular-nums">
                                    <thead>
                                        <tr className="text-left text-[13px] text-slate-500 [&>th]:px-4.5 [&>th]:py-2.25 [&>th]:font-medium [&>th]:whitespace-nowrap">
                                            <th>Slip</th>
                                            <th>Buyer</th>
                                            <th>Items</th>
                                            <th>Waiting</th>
                                            <th className="text-right">
                                                Amount due
                                            </th>
                                            <th>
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
                            </TableScroll>
                        ) : currentSearch !== '' ? (
                            <NothingHere
                                icon={SearchX}
                                title={`No ${list.many} match "${currentSearch}"`}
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
                                        SOLID_BUTTON,
                                        'mt-4 h-9 px-3.75 text-sm',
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
                                title={`No ${list.many} are waiting`}
                                detail={`New ${list.many} will appear here until they are paid.`}
                            />
                        )}
                        <Pagination pagination={pending} itemName={list.many} />
                    </div>
                </section>
            </div>
        </>
    );
}

/** One slip not paid yet: number and kind, buyer and ID, items, how long, amount, Record Payment. */
function PendingRow({ row }: { row: AwaitingRow }) {
    return (
        <tr
            data-test="pending-row"
            className="border-t border-slate-200 transition hover:bg-slate-50 [&>td]:px-4.5 [&>td]:py-2.25"
        >
            <td className="whitespace-nowrap">
                <span className="block font-semibold">{row.number}</span>
                <span className="block text-[13px] text-slate-500">
                    {row.kind === 'order' ? 'Order' : 'Preorder'}
                </span>
            </td>
            <td className="min-w-44">
                <div className="flex items-center gap-2.75">
                    <BuyerCircle name={row.buyer_name} />
                    <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-1.5 font-semibold">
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
                <span title={row.for} className="line-clamp-2 max-w-72">
                    {row.for}
                </span>
                {row.pay_until && (
                    <span className="block text-[13px] font-medium whitespace-nowrap text-amber-700">
                        Pay by {formatDateOrdered(row.pay_until)}
                    </span>
                )}
            </td>
            <td className="whitespace-nowrap">
                {row.since && (
                    <>
                        <span className="block font-semibold">
                            {daysWaiting(row.since)}
                        </span>
                        <span className="block text-[13px] text-slate-500">
                            Placed {formatDateOrdered(row.since)}
                        </span>
                    </>
                )}
            </td>
            <td className="text-right text-[15px] font-semibold whitespace-nowrap">
                {formatPeso(row.amount_centavos)}
            </td>
            <td className="text-right">
                <Link
                    href={CashierController.record({
                        query: { code: row.number ?? '' },
                    })}
                    aria-label={`Record Payment for ${row.number}`}
                    className={cn(SOLID_BUTTON, 'h-8.5 px-3 text-[13px]')}
                >
                    <Banknote size={15} />
                    <span className="hidden sm:inline">Record Payment</span>
                </Link>
            </td>
        </tr>
    );
}

PendingPayment.layout = { newLook: true };
