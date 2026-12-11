import { Head, Link, usePage } from '@inertiajs/react';
import type { LucideIcon } from 'lucide-react';
import {
    ArrowRight,
    Ban,
    Banknote,
    Check,
    ChevronRight,
    Clock,
    Hourglass,
    Printer,
    ReceiptText,
    Wallet,
} from 'lucide-react';
import { useState } from 'react';
import type { ComponentProps } from 'react';
import CashierController from '@/actions/App/Http/Controllers/CashierController';
import CashierRecordsController from '@/actions/App/Http/Controllers/CashierRecordsController';
import AwaitingListDialog from '@/components/awaiting-list-dialog';
import CollectionsGraph from '@/components/collections-graph';
import type { CollectionsGraphData } from '@/components/collections-graph';
import PaymentListDialog from '@/components/payment-list-dialog';
import type { PaymentListRequest } from '@/components/payment-list-dialog';
import SlipScanBox from '@/components/slip-scan-box';
import StaffTag from '@/components/staff-tag';
import { useInitials } from '@/hooks/use-initials';
import { todayIso } from '@/lib/dates';
import { formatDateOrdered, formatPeso, paymentReference } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Auth, AwaitingRow, PaymentRow, PaymentTotals } from '@/types';

/** Every box on this page: white, round, a soft shadow and no line around it. */
const BOX =
    'rounded-[22px] bg-white shadow-[0_1px_2px_rgba(15,42,99,0.04),0_12px_32px_-12px_rgba(15,42,99,0.14)]';

/** A box that can be clicked lifts under the pointer. */
const PRESS =
    'transition hover:-translate-y-0.5 hover:shadow-[0_2px_4px_rgba(15,42,99,0.06),0_18px_36px_-12px_rgba(15,42,99,0.24)] active:translate-y-0 focus-visible:ring-4 focus-visible:ring-blue-200 focus-visible:outline-none';

/** "Good morning", "Good afternoon" or "Good evening", by the clock of the computer. */
function greeting(): string {
    const hour = new Date().getHours();

    return hour < 12
        ? 'Good morning'
        : hour < 18
          ? 'Good afternoon'
          : 'Good evening';
}

/**
 * What the cashier sees on opening the account (11 Dec 2026, from the
 * approved picture "A, modern"): a navy banner with Print Today's Report and
 * the slip scanner across it; three numbers, each opening its pop-up; three
 * links to the cashier's pages; then the Collections graph beside the slips
 * waiting the longest and the last payment. Everything is on the same three
 * columns, so all edges line up.
 */
export default function CashierDashboard({
    today,
    awaiting,
    waiting,
    lastPayment,
    collectionsGraph,
}: {
    today: PaymentTotals;
    awaiting: { orders: number; slips: number; total_centavos: number };
    waiting: AwaitingRow[];
    lastPayment: PaymentRow | null;
    collectionsGraph: CollectionsGraphData;
}) {
    const { auth } = usePage<{ auth: Auth }>().props;
    const firstName = auth.user.name.split(' ')[0];
    const waitingCount = awaiting.orders + awaiting.slips;
    const [popup, setPopup] = useState<PaymentListRequest | null>(null);
    const [awaitingOpen, setAwaitingOpen] = useState(false);

    /** A number's pop-up window: today's payments behind it, and a button to Payment History. */
    const show = (
        title: string,
        icon: LucideIcon,
        query: Record<string, string>,
        empty: string,
        extra: Partial<PaymentListRequest> = {},
    ) =>
        setPopup({
            title,
            icon,
            query,
            empty,
            action: {
                label: 'Open Payment History',
                href: CashierRecordsController.history({ query }).url,
            },
            ...extra,
        });

    return (
        <>
            <Head title="Dashboard" />

            <div className="-mt-3.5 space-y-4">
                <section className="relative overflow-hidden rounded-[22px] bg-[linear-gradient(115deg,#0b1f4d_0%,#16397f_55%,#2160c9_100%)] px-5.5 pt-4.5 pb-5.5 text-white">
                    <div className="pointer-events-none absolute -top-36 -right-16 size-96 rounded-full bg-[radial-gradient(circle,rgba(147,197,253,0.32),rgba(147,197,253,0)_68%)]" />
                    <div className="relative flex flex-wrap items-center justify-between gap-3">
                        <div>
                            <h1 className="text-[26px] leading-tight font-black tracking-tight">
                                {greeting()}, {firstName}
                            </h1>
                            <p className="text-sm font-semibold text-white/80">
                                {new Intl.DateTimeFormat('en-PH', {
                                    weekday: 'long',
                                    month: 'long',
                                    day: 'numeric',
                                    year: 'numeric',
                                }).format(new Date())}
                            </p>
                        </div>
                        <a
                            href={
                                CashierRecordsController.daily({
                                    query: { date: todayIso() },
                                }).url
                            }
                            target="_blank"
                            rel="noopener"
                            data-test="print-today"
                            className="inline-flex h-11 items-center gap-2 rounded-full border border-white/30 bg-white/15 px-4.5 text-sm font-black text-white transition hover:bg-white/25 active:scale-[0.98]"
                        >
                            <Printer size={17} />
                            Print Today's Report
                        </a>
                    </div>
                    <SlipScanBox
                        onBanner
                        className="relative mt-3.5"
                        openUrl={CashierController.record().url}
                        openLabel="Open"
                        title="Record a payment"
                        placeholder="Scan a slip or type its number"
                    />
                </section>

                <section className="grid gap-4 md:grid-cols-3">
                    <NumberBox
                        label="Collected today"
                        value={formatPeso(today.total_centavos)}
                        icon={Banknote}
                        iconBox="from-emerald-400 to-emerald-600"
                        testId="card-total"
                        onClick={() =>
                            show(
                                'Collected Today',
                                Wallet,
                                { status: 'paid' },
                                'No payments have been recorded today.',
                                { split: true },
                            )
                        }
                    />
                    <NumberBox
                        label="Pending payment"
                        value={formatPeso(awaiting.total_centavos)}
                        detail={
                            waitingCount === 0
                                ? undefined
                                : `${waitingCount.toLocaleString('en-PH')} ${waitingCount === 1 ? 'slip' : 'slips'}`
                        }
                        icon={Hourglass}
                        iconBox="from-amber-400 to-amber-500"
                        testId="card-awaiting"
                        onClick={() => setAwaitingOpen(true)}
                    />
                    <NumberBox
                        label="Voided today"
                        value={today.void_count.toLocaleString('en-PH')}
                        detail={
                            today.void_count === 0
                                ? undefined
                                : `${formatPeso(today.void_centavos)}, not counted`
                        }
                        icon={Ban}
                        iconBox="from-rose-400 to-rose-600"
                        testId="card-void"
                        onClick={() =>
                            show(
                                'Voided Today',
                                Ban,
                                { status: 'void' },
                                'No payments have been voided today.',
                                { voided: true },
                            )
                        }
                    />
                </section>

                <section className="grid gap-4 md:grid-cols-3">
                    <PageLink
                        href={CashierRecordsController.history()}
                        icon={ReceiptText}
                        label="Payment History"
                        detail="All payments received"
                    />
                    <PageLink
                        href={CashierRecordsController.awaiting()}
                        icon={Clock}
                        label="Pending Payment"
                        detail="Slips to collect"
                        count={waitingCount}
                    />
                    <PageLink
                        href={CashierRecordsController.collections()}
                        icon={Wallet}
                        label="Collection Report"
                        detail="Cash and GCash totals"
                    />
                </section>

                <section className="grid gap-4 xl:grid-cols-3">
                    <CollectionsGraph
                        data={collectionsGraph}
                        className={cn(BOX, 'xl:col-span-2')}
                    />
                    <WaitingForPayment
                        waiting={waiting}
                        lastPayment={lastPayment}
                    />
                </section>

                <PaymentListDialog
                    request={popup}
                    onClose={() => setPopup(null)}
                />
                <AwaitingListDialog
                    open={awaitingOpen}
                    onClose={() => setAwaitingOpen(false)}
                />
            </div>
        </>
    );
}

/** A number at a glance with its own coloured icon; it opens its pop-up. */
function NumberBox({
    label,
    value,
    detail,
    icon: Icon,
    iconBox,
    testId,
    onClick,
}: {
    label: string;
    value: string;
    /** Small, after the number: "1 slip". */
    detail?: string;
    icon: LucideIcon;
    iconBox: string;
    testId: string;
    onClick: () => void;
}) {
    return (
        <button
            type="button"
            onClick={onClick}
            data-test={testId}
            className={cn(
                BOX,
                PRESS,
                'flex min-w-0 items-center gap-4 px-5.5 py-4 text-left',
            )}
        >
            <span
                className={cn(
                    'flex size-11.5 shrink-0 items-center justify-center rounded-2xl bg-linear-to-br text-white shadow-[0_6px_14px_-5px_rgba(15,42,99,0.4)]',
                    iconBox,
                )}
            >
                <Icon size={22} />
            </span>
            <span className="min-w-0">
                <span className="block text-[13px] font-semibold text-slate-500">
                    {label}
                </span>
                <span className="flex flex-wrap items-baseline gap-x-1.5 leading-tight">
                    <span className="text-[25px] font-black tracking-tight whitespace-nowrap text-slate-900">
                        {value}
                    </span>
                    {detail && (
                        <span className="text-[13px] font-semibold text-slate-500">
                            · {detail}
                        </span>
                    )}
                </span>
            </span>
        </button>
    );
}

/** A way to one of the cashier's pages, named as in the sidebar. */
function PageLink({
    href,
    icon: Icon,
    label,
    detail,
    count = 0,
}: {
    href: ComponentProps<typeof Link>['href'];
    icon: LucideIcon;
    label: string;
    detail: string;
    /** In red beside the name, when there is any. */
    count?: number;
}) {
    return (
        <Link
            href={href}
            className={cn(
                BOX,
                PRESS,
                'group flex min-w-0 items-center gap-4 px-5.5 py-2.5',
            )}
        >
            <span className="flex h-10 w-11.5 shrink-0 items-center justify-center rounded-[13px] bg-blue-50 text-[#0D6EFD]">
                <Icon size={20} />
            </span>
            <span className="min-w-0 flex-1">
                <span className="block truncate text-[14.5px] font-black text-slate-900">
                    {label}
                </span>
                <span className="block truncate text-[13px] text-slate-500">
                    {detail}
                </span>
            </span>
            {count > 0 && (
                <span className="flex h-5.5 min-w-5.5 items-center justify-center rounded-full bg-red-500 px-1.5 text-[11px] font-black text-white">
                    {count.toLocaleString('en-PH')}
                </span>
            )}
            <ChevronRight
                size={18}
                className="shrink-0 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-blue-600"
            />
        </Link>
    );
}

/** How long a slip has been waiting: "Today", "1 day", "17 days". */
function daysWaiting(since: string | null): string | null {
    if (since === null) {
        return null;
    }

    const days = Math.max(
        0,
        Math.floor((Date.now() - new Date(since).getTime()) / 86_400_000),
    );

    return days === 0 ? 'Today' : `${days} ${days === 1 ? 'day' : 'days'}`;
}

/**
 * The slips waiting the longest (3 at most): the first in full with a wide
 * Record Payment, the next ones on one line each; then the last payment.
 */
function WaitingForPayment({
    waiting,
    lastPayment,
}: {
    waiting: AwaitingRow[];
    lastPayment: PaymentRow | null;
}) {
    const [first, ...next] = waiting;

    return (
        <section className={cn(BOX, 'flex flex-col px-5.5 py-4')}>
            <div className="flex min-h-10 items-center justify-between gap-3">
                <h2 className="text-[17px] font-black tracking-tight text-slate-900">
                    Waiting for payment
                </h2>
                <Link
                    href={CashierRecordsController.awaiting()}
                    className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-blue-50 px-3.5 text-sm font-black text-blue-700 transition hover:bg-blue-100 active:scale-[0.98]"
                >
                    View all
                    <ArrowRight size={15} />
                </Link>
            </div>

            {first === undefined ? (
                <p className="flex flex-1 items-center justify-center py-6 text-center text-sm font-bold text-slate-400">
                    No slips are pending payment.
                </p>
            ) : (
                <>
                    <div className="mt-3 flex items-center gap-3">
                        <BuyerCircle name={first.buyer_name} />
                        <div className="min-w-0 flex-1">
                            <p className="flex items-center gap-1.5 text-[15px] font-black text-slate-900">
                                <span className="truncate">
                                    {first.buyer_name}
                                </span>
                                {first.is_staff && <StaffTag />}
                            </p>
                            <p
                                className="truncate text-[13px] text-slate-500"
                                title={first.for}
                            >
                                {first.number} · {first.for}
                            </p>
                        </div>
                        <div className="shrink-0 text-right">
                            <p className="font-black text-slate-900">
                                {formatPeso(first.amount_centavos)}
                            </p>
                            <p className="text-xs font-black text-amber-700">
                                {daysWaiting(first.since)}
                            </p>
                        </div>
                    </div>
                    {first.pay_until && (
                        <p className="mt-2 text-xs font-bold text-amber-700">
                            Pay by {formatDateOrdered(first.pay_until)}
                        </p>
                    )}
                    <RecordPayment
                        row={first}
                        className="mt-3 h-10.5 w-full shadow-[0_10px_20px_-10px_rgba(15,42,99,0.7)]"
                    />
                    {next.map((row) => (
                        <div
                            key={`${row.kind}-${row.id}`}
                            className="mt-3 flex items-center gap-3"
                        >
                            <BuyerCircle name={row.buyer_name} />
                            <div className="min-w-0 flex-1">
                                <p
                                    className="truncate text-sm font-black text-slate-900"
                                    title={row.buyer_name}
                                >
                                    {row.buyer_name}
                                </p>
                                <p
                                    className="truncate text-[13px] text-slate-500"
                                    title={row.for}
                                >
                                    {row.number} ·{' '}
                                    {formatPeso(row.amount_centavos)}
                                </p>
                            </div>
                            <RecordPayment row={row} className="h-9 px-3.5" />
                        </div>
                    ))}
                </>
            )}

            <div className="mt-auto pt-3">
                <div className="flex items-center gap-3 border-t border-slate-100 pt-3">
                    <span className="flex size-10.5 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
                        <Check size={19} />
                    </span>
                    {lastPayment === null ? (
                        <p className="text-sm font-bold text-slate-400">
                            No payments have been recorded yet.
                        </p>
                    ) : (
                        <>
                            <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-black text-slate-900">
                                    Last payment · {lastPayment.number}
                                </p>
                                <p
                                    className="truncate text-[13px] text-slate-500"
                                    title={paymentReference(lastPayment)}
                                >
                                    {new Intl.DateTimeFormat('en-PH', {
                                        month: 'short',
                                        day: 'numeric',
                                        hour: 'numeric',
                                        minute: '2-digit',
                                    }).format(new Date(lastPayment.paid_at))}
                                    {' · '}
                                    {lastPayment.method_label}
                                    {' · '}
                                    {paymentReference(lastPayment)}
                                </p>
                            </div>
                            <p className="shrink-0 font-black text-emerald-600">
                                {formatPeso(lastPayment.amount_centavos)}
                            </p>
                        </>
                    )}
                </div>
            </div>
        </section>
    );
}

function BuyerCircle({ name }: { name: string }) {
    const getInitials = useInitials();

    return (
        <span className="flex size-10.5 shrink-0 items-center justify-center rounded-full bg-linear-to-br from-[#2f5bb7] to-[#0f2a63] text-sm font-black text-white">
            {getInitials(name)}
        </span>
    );
}

/** Opens the slip on Record Payment. */
function RecordPayment({
    row,
    className,
}: {
    row: AwaitingRow;
    className?: string;
}) {
    return (
        <Link
            href={CashierController.record({
                query: { code: row.number ?? '' },
            })}
            title={`Record the payment of ${row.number}`}
            className={cn(
                'inline-flex shrink-0 items-center justify-center rounded-full bg-linear-to-r from-[#16397f] to-[#0f2a63] text-sm font-black whitespace-nowrap text-white transition hover:from-[#2160c9] hover:to-[#16397f] active:scale-[0.98]',
                className,
            )}
        >
            Record Payment
        </Link>
    );
}
