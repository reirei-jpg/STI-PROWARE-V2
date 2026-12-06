import { Head, Link, usePage } from '@inertiajs/react';
import type { LucideIcon } from 'lucide-react';
import {
    ArrowRight,
    Ban,
    Banknote,
    Hourglass,
    Printer,
    Wallet,
} from 'lucide-react';
import { useState } from 'react';
import CashierController from '@/actions/App/Http/Controllers/CashierController';
import CashierRecordsController from '@/actions/App/Http/Controllers/CashierRecordsController';
import AwaitingListDialog from '@/components/awaiting-list-dialog';
import PageHeader from '@/components/page-header';
import Panel, { TableHeading, TableScroll } from '@/components/panel';
import PaymentListDialog from '@/components/payment-list-dialog';
import type { PaymentListRequest } from '@/components/payment-list-dialog';
import SlipScanBox from '@/components/slip-scan-box';
import StaffTag from '@/components/staff-tag';
import { todayIso } from '@/lib/dates';
import { formatDateOrdered, formatPeso, receiptCount } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Auth, AwaitingRow, PaymentTotals } from '@/types';

type Showing = 'all' | 'orders' | 'slips';

/** Up to this many rows in Waiting for payment (CashierRecords::WAITING_ON_DASHBOARD). */
const SHOWN = 8;

/**
 * What the cashier sees on opening the account (6 Dec 2026, from the
 * approved picture): Print Today's Report, the slip scanner on one row,
 * three cards (Collected Today, Awaiting Payment, Voided Today; each opens
 * its pop-up) and Waiting for payment: the orders and preorder slips
 * waiting the longest, each with Record Payment. No latest-payments list:
 * those are in Payment History.
 */
export default function CashierDashboard({
    today,
    awaiting,
    waiting,
}: {
    today: PaymentTotals;
    awaiting: { orders: number; slips: number; total_centavos: number };
    waiting: { orders: AwaitingRow[]; slips: AwaitingRow[] };
}) {
    const { auth } = usePage<{ auth: Auth }>().props;
    const firstName = auth.user.name.split(' ')[0];
    const waitingCount = awaiting.orders + awaiting.slips;
    const [popup, setPopup] = useState<PaymentListRequest | null>(null);
    const [awaitingOpen, setAwaitingOpen] = useState(false);

    /** A card's pop-up window: today's payments behind it, and a button to Payment History. */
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

            <div className="space-y-4">
                <PageHeader
                    title={`Welcome, ${firstName}`}
                    description={new Intl.DateTimeFormat('en-PH', {
                        weekday: 'long',
                        month: 'long',
                        day: 'numeric',
                        year: 'numeric',
                    }).format(new Date())}
                    actions={
                        <a
                            href={
                                CashierRecordsController.daily({
                                    query: { date: todayIso() },
                                }).url
                            }
                            target="_blank"
                            rel="noopener"
                            data-test="print-today"
                            className="inline-flex h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-black text-slate-700 shadow-sm transition hover:bg-slate-50"
                        >
                            <Printer size={17} />
                            Print Today's Report
                        </a>
                    }
                />

                <SlipScanBox
                    compact
                    openUrl={CashierController.record().url}
                    openLabel="Open"
                    title="Record a payment"
                    placeholder="Scan a slip or type its number"
                />

                <section className="grid gap-3 md:grid-cols-[1.25fr_1fr_1fr]">
                    <DashboardCard
                        label="Collected Today"
                        value={formatPeso(today.total_centavos)}
                        detail={`${receiptCount(today.count)} · Cash ${formatPeso(today.cash_centavos)} · GCash ${formatPeso(today.gcash_centavos)}`}
                        icon={Wallet}
                        tone="text-emerald-700"
                        iconBox="bg-emerald-100"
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
                    <DashboardCard
                        label="Awaiting Payment"
                        value={waitingCount.toLocaleString('en-PH')}
                        detail={`${awaiting.orders} ${awaiting.orders === 1 ? 'order' : 'orders'} · ${awaiting.slips} preorder ${awaiting.slips === 1 ? 'slip' : 'slips'} · ${formatPeso(awaiting.total_centavos)}`}
                        icon={Hourglass}
                        tone="text-amber-700"
                        iconBox="bg-amber-100"
                        testId="card-awaiting"
                        onClick={() => setAwaitingOpen(true)}
                    />
                    <DashboardCard
                        label="Voided Today"
                        value={today.void_count.toLocaleString('en-PH')}
                        detail={
                            today.void_count === 0
                                ? 'None today'
                                : `${formatPeso(today.void_centavos)}, not counted`
                        }
                        icon={Ban}
                        tone="text-red-700"
                        iconBox="bg-red-100"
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

                <PaymentListDialog
                    request={popup}
                    onClose={() => setPopup(null)}
                />
                <AwaitingListDialog
                    open={awaitingOpen}
                    onClose={() => setAwaitingOpen(false)}
                />

                <WaitingForPayment awaiting={awaiting} waiting={waiting} />
            </div>
        </>
    );
}

/** A number at a glance in its colour and with its own icon; it opens its pop-up. */
function DashboardCard({
    label,
    value,
    detail,
    icon: Icon,
    tone,
    iconBox,
    testId,
    onClick,
}: {
    label: string;
    value: string;
    detail: string;
    icon: LucideIcon;
    tone: string;
    iconBox: string;
    testId: string;
    onClick: () => void;
}) {
    return (
        <button
            type="button"
            onClick={onClick}
            data-test={testId}
            className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-3 text-left shadow-sm transition hover:bg-slate-50"
        >
            <span className="flex min-w-0 flex-col">
                <span
                    className={cn(
                        'text-xs font-black tracking-wide uppercase',
                        tone,
                    )}
                >
                    {label}
                </span>
                <span className="mt-0.5 text-2xl font-black tracking-tight whitespace-nowrap text-slate-900">
                    {value}
                </span>
                <span className="mt-0.5 text-xs font-bold text-slate-500">
                    {detail}
                </span>
            </span>
            <span
                className={cn(
                    'flex size-11 shrink-0 items-center justify-center rounded-xl',
                    iconBox,
                    tone,
                )}
            >
                <Icon size={20} />
            </span>
        </button>
    );
}

/**
 * The orders and preorder slips waiting the longest, with All / Orders /
 * Preorder Slips, each with its Record Payment button.
 */
function WaitingForPayment({
    awaiting,
    waiting,
}: {
    awaiting: { orders: number; slips: number };
    waiting: { orders: AwaitingRow[]; slips: AwaitingRow[] };
}) {
    const [showing, setShowing] = useState<Showing>('all');
    const total =
        showing === 'orders'
            ? awaiting.orders
            : showing === 'slips'
              ? awaiting.slips
              : awaiting.orders + awaiting.slips;
    const rows = (
        showing === 'orders'
            ? waiting.orders
            : showing === 'slips'
              ? waiting.slips
              : [...waiting.orders, ...waiting.slips].sort((a, b) =>
                    (a.since ?? '').localeCompare(b.since ?? ''),
                )
    ).slice(0, SHOWN);
    const chips: { value: Showing; label: string; count: number }[] = [
        { value: 'all', label: 'All', count: awaiting.orders + awaiting.slips },
        { value: 'orders', label: 'Orders', count: awaiting.orders },
        { value: 'slips', label: 'Preorder Slips', count: awaiting.slips },
    ];

    return (
        <Panel>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3">
                <div>
                    <h2 className="font-black text-slate-900">
                        Waiting for payment
                    </h2>
                    <p className="text-sm text-slate-500">
                        Buyers who have not paid yet, the longest waiting first.
                    </p>
                </div>
                <div className="flex flex-wrap gap-2">
                    {chips.map((chip) => (
                        <button
                            key={chip.value}
                            type="button"
                            onClick={() => setShowing(chip.value)}
                            aria-pressed={showing === chip.value}
                            className={cn(
                                'rounded-full px-4 py-1.5 text-sm font-black transition',
                                showing === chip.value
                                    ? 'bg-slate-900 text-white'
                                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200',
                            )}
                        >
                            {chip.label} {chip.count}
                        </button>
                    ))}
                </div>
            </div>

            {rows.length === 0 ? (
                <p className="px-6 py-10 text-center text-sm text-slate-500">
                    {showing === 'orders'
                        ? 'No orders are awaiting payment.'
                        : showing === 'slips'
                          ? 'No preorder slips are awaiting payment.'
                          : 'No orders or preorder slips are awaiting payment.'}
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
                                    <span className="sr-only">Record</span>
                                </TableHeading>
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map((row) => (
                                <WaitingRow
                                    key={`${row.kind}-${row.id}`}
                                    row={row}
                                />
                            ))}
                        </tbody>
                    </table>
                </TableScroll>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-5 py-2.5">
                <p className="text-sm text-slate-500">
                    {total <= rows.length
                        ? `Showing all ${total}.`
                        : `Showing the ${rows.length} waiting the longest of ${total}.`}
                </p>
                <Link
                    href={CashierRecordsController.awaiting()}
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-sm font-black text-blue-700 transition hover:bg-blue-50"
                >
                    All in Awaiting Payment
                    <ArrowRight size={15} />
                </Link>
            </div>
        </Panel>
    );
}

/** One slip waiting for payment: number and kind, buyer, what for, how long, amount, Record Payment. */
function WaitingRow({ row }: { row: AwaitingRow }) {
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
            <td className="px-4 py-2.5 whitespace-nowrap">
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
            <td className="px-4 py-2.5">
                <span className="flex flex-wrap items-center gap-1.5 text-sm font-bold text-slate-800">
                    {row.buyer_name}
                    {row.is_staff && <StaffTag />}
                </span>
            </td>
            <td className="px-4 py-2.5 text-sm text-slate-700">
                <span className="block max-w-56 truncate">{row.for}</span>
                {row.pay_until && (
                    <span className="block text-xs font-bold text-amber-700">
                        Pay by {formatDateOrdered(row.pay_until)}
                    </span>
                )}
            </td>
            <td className="px-4 py-2.5 text-sm whitespace-nowrap">
                {days !== null && (
                    <span className="font-black text-amber-700">
                        {days === 0
                            ? 'Today'
                            : `${days} ${days === 1 ? 'day' : 'days'}`}
                    </span>
                )}
                <span className="text-xs text-slate-500">
                    {' '}
                    · since {formatDateOrdered(row.since)}
                </span>
            </td>
            <td className="px-4 py-2.5 text-right text-sm font-black whitespace-nowrap text-slate-900">
                {formatPeso(row.amount_centavos)}
            </td>
            <td className="px-4 py-2.5 text-right">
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
