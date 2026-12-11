import { Head, Link, usePage } from '@inertiajs/react';
import type { LucideIcon } from 'lucide-react';
import {
    ArrowRight,
    Ban,
    Banknote,
    ChevronRight,
    ClipboardCheck,
    Clock,
    Hourglass,
    Printer,
    ReceiptText,
    Wallet,
} from 'lucide-react';
import { useState } from 'react';
import CashierController from '@/actions/App/Http/Controllers/CashierController';
import CashierRecordsController from '@/actions/App/Http/Controllers/CashierRecordsController';
import AwaitingListDialog from '@/components/awaiting-list-dialog';
import CollectionsGraph from '@/components/collections-graph';
import type { CollectionsGraphData } from '@/components/collections-graph';
import {
    BOX,
    Cards,
    FigureCard,
    LINE_BUTTON,
    PageTop,
    SOLID_BUTTON,
} from '@/components/new-look';
import PaymentListDialog from '@/components/payment-list-dialog';
import type { PaymentListRequest } from '@/components/payment-list-dialog';
import SlipScanBox from '@/components/slip-scan-box';
import StaffTag from '@/components/staff-tag';
import { daysWaiting, todayIso } from '@/lib/dates';
import { formatDateOrdered, formatPeso, receiptCount } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Auth, AwaitingRow, PaymentRow, PaymentTotals } from '@/types';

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
 * What the cashier sees on opening the account (the new look, 11 Dec 2026,
 * from the approved pictures): the greeting with buttons to the cashier's
 * pages and Print Today's Report; the slip scanner; four cards (Collected
 * today, Pending payment and Voided today open their windows, Last payment
 * opens its slip); then the Collections graph beside the slips waiting the
 * longest.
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

    /** A card's window: today's payments behind it, and a button to Payment History. */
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

    const pages = [
        {
            label: 'Pending Payment',
            icon: Clock,
            href: CashierRecordsController.awaiting(),
        },
        {
            label: 'Payment History',
            icon: ReceiptText,
            href: CashierRecordsController.history(),
        },
        {
            label: 'Collection Report',
            icon: Wallet,
            href: CashierRecordsController.collections(),
        },
    ];

    return (
        <>
            <Head title="Dashboard" />

            <div className="space-y-3.5">
                <PageTop title={`${greeting()}, ${firstName}`}>
                    <div className="flex flex-wrap gap-2">
                        {pages.map(({ label, icon: Icon, href }) => (
                            <Link
                                key={label}
                                href={href}
                                className={cn(
                                    LINE_BUTTON,
                                    'h-9 px-3.75 text-sm',
                                )}
                            >
                                <Icon size={16} />
                                {label}
                            </Link>
                        ))}
                        <a
                            href={
                                CashierRecordsController.daily({
                                    query: { date: todayIso() },
                                }).url
                            }
                            target="_blank"
                            rel="noopener"
                            data-test="print-today"
                            className={cn(SOLID_BUTTON, 'h-9 px-3.75 text-sm')}
                        >
                            <Printer size={16} />
                            Print Today's Report
                        </a>
                    </div>
                </PageTop>

                <SlipScanBox
                    wide
                    openUrl={CashierController.record().url}
                    openLabel="Open"
                    title="Record a payment"
                    placeholder="Scan a slip or type its number"
                />

                <Cards>
                    <FigureCard
                        label="Collected today"
                        value={formatPeso(today.total_centavos)}
                        detail={
                            today.count === 0
                                ? 'No payments today'
                                : receiptCount(today.count)
                        }
                        icon={Banknote}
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
                    <FigureCard
                        label="Pending payment"
                        value={formatPeso(awaiting.total_centavos)}
                        detail={
                            waitingCount === 0
                                ? 'No slips waiting'
                                : `${waitingCount.toLocaleString('en-PH')} ${waitingCount === 1 ? 'slip' : 'slips'} waiting`
                        }
                        icon={Hourglass}
                        testId="card-awaiting"
                        onClick={() => setAwaitingOpen(true)}
                    />
                    <FigureCard
                        label="Voided today"
                        value={today.void_count.toLocaleString('en-PH')}
                        detail={
                            today.void_count === 0
                                ? 'No voided payments'
                                : `${formatPeso(today.void_centavos)}, not counted`
                        }
                        icon={Ban}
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
                    <FigureCard
                        label="Last payment"
                        value={formatPeso(lastPayment?.amount_centavos ?? 0)}
                        detail={
                            lastPayment === null
                                ? 'No payments yet'
                                : `${lastPayment.number}, ${lastPayment.method_label}, ${paidWhen(lastPayment.paid_at)}`
                        }
                        icon={ReceiptText}
                        title={
                            lastPayment === null
                                ? undefined
                                : `Open ${lastPayment.number}`
                        }
                        testId="card-last"
                        href={
                            lastPayment === null
                                ? undefined
                                : recordUrl(lastPayment.number)
                        }
                    />
                </Cards>

                <section className="grid gap-3.5 xl:grid-cols-3 min-[93.75rem]:grid-cols-4">
                    <CollectionsGraph
                        data={collectionsGraph}
                        className="xl:col-span-2 min-[93.75rem]:col-span-3"
                    />
                    <WaitingForPayment waiting={waiting} />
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

/**
 * The slips waiting the longest (4 at most): the first with a wide Record
 * Payment, the next ones on one line each, which opens them too.
 */
function WaitingForPayment({ waiting }: { waiting: AwaitingRow[] }) {
    const [first, ...next] = waiting;

    return (
        <section
            className={cn(BOX, 'flex min-w-0 flex-col px-4.5 py-3.5')}
            data-test="waiting-for-payment"
        >
            <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold whitespace-nowrap">
                    Waiting for payment
                </h2>
                <Link
                    href={CashierRecordsController.awaiting()}
                    className={cn(LINE_BUTTON, 'h-8 px-3 text-[13px]')}
                >
                    View all
                    <ArrowRight size={14} />
                </Link>
            </div>

            {first === undefined ? (
                <div className="flex flex-1 flex-col items-center justify-center py-8 text-center">
                    <span className="flex size-12 items-center justify-center rounded-full bg-slate-100">
                        <ClipboardCheck size={20} />
                    </span>
                    <p className="mt-3 text-sm font-medium text-slate-500">
                        No slips are pending payment.
                    </p>
                </div>
            ) : (
                <>
                    <div className="mt-2.5 flex items-center justify-between gap-3">
                        <SlipLine row={first} />
                        <span className="text-[15px] font-semibold tabular-nums">
                            {formatPeso(first.amount_centavos)}
                        </span>
                    </div>
                    <Link
                        href={recordUrl(first.number)}
                        title={`Record the payment of ${first.number}`}
                        data-test="record-first"
                        className={cn(
                            SOLID_BUTTON,
                            'mt-2.75 mb-1.25 h-9 w-full text-sm',
                        )}
                    >
                        <Banknote size={16} />
                        Record Payment
                    </Link>
                    {next.map((row) => (
                        <Link
                            key={`${row.kind}-${row.id}`}
                            href={recordUrl(row.number)}
                            title={`Record the payment of ${row.number}`}
                            data-test="record-next"
                            className="group -mx-2 flex items-center justify-between gap-3 rounded-lg px-2 transition outline-none hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-slate-400"
                        >
                            <span className="flex min-w-0 flex-1 items-center justify-between gap-3 border-t border-slate-200 py-2">
                                <SlipLine row={row} />
                                <span className="flex items-center gap-2 text-sm font-semibold tabular-nums">
                                    {formatPeso(row.amount_centavos)}
                                    <ChevronRight
                                        size={16}
                                        className="text-slate-500 transition group-hover:translate-x-0.5"
                                    />
                                </span>
                            </span>
                        </Link>
                    ))}
                </>
            )}
        </section>
    );
}

/** The buyer over the slip's number and how long it has waited. */
function SlipLine({ row }: { row: AwaitingRow }) {
    const waited = row.since === null ? null : daysWaiting(row.since);

    return (
        <span className="min-w-0 text-sm" title={row.for}>
            <span className="flex items-center gap-1.5 font-semibold">
                <span className="truncate" title={row.buyer_name}>
                    {row.buyer_name}
                </span>
                {row.is_staff && <StaffTag />}
            </span>
            <span
                className="block truncate text-[13px] text-slate-500"
                title={
                    row.pay_until
                        ? `Pay by ${formatDateOrdered(row.pay_until)}`
                        : undefined
                }
            >
                {row.number}
                {waited &&
                    (waited === 'Today'
                        ? ', placed today'
                        : `, waiting ${waited}`)}
            </span>
        </span>
    );
}

/** Record Payment with the slip open. */
function recordUrl(number: string | null) {
    return CashierController.record({ query: { code: number ?? '' } });
}

/** "1:08 PM" today, "Dec 10" on another day. */
function paidWhen(moment: string): string {
    const paid = new Date(moment);

    return new Intl.DateTimeFormat(
        'en-PH',
        paid.toDateString() === new Date().toDateString()
            ? { timeStyle: 'short' }
            : { month: 'short', day: 'numeric' },
    ).format(paid);
}

CashierDashboard.layout = { newLook: true };
