import { Head, Link, router, usePoll } from '@inertiajs/react';
import {
    ArrowLeft,
    Ban,
    Hourglass,
    LoaderCircle,
    Package,
    Printer,
    SearchX,
    TriangleAlert,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import OrderController from '@/actions/App/Http/Controllers/OrderController';
import PreorderSlipController from '@/actions/App/Http/Controllers/PreorderSlipController';
import ConfirmDialog from '@/components/confirm-dialog';
import {
    BOX,
    LINE_BUTTON,
    NothingHere,
    PageTop,
    SOLID_BUTTON,
} from '@/components/new-look';
import type { StatusTone } from '@/components/new-look';
import {
    ConfirmReleaseDialog,
    ReleaseFacts,
} from '@/components/order-details-dialog';
import { orderCardLabels, orderTones } from '@/components/order-items';
import SlipScanBox from '@/components/slip-scan-box';
import SlipSheet, { SlipFact, SlipRow } from '@/components/slip-sheet';
import { daysWaiting } from '@/lib/dates';
import { formatDateOrdered, formatDateTime, formatPeso } from '@/lib/format';
import { formatUnits } from '@/lib/units';
import { cn } from '@/lib/utils';
import type {
    IssuanceSlipData,
    PreorderSlipData,
    SpecialistOrderRow,
} from '@/types';

type PreorderSlipResult = {
    slip: PreorderSlipData;
    can_mark_paid: boolean;
    /** Why it cannot be marked paid (already paid, nothing to pay). */
    refusal: string | null;
    /** Paid, and pieces arrived and are set aside: they can be released. */
    can_release: boolean;
    /** Why it cannot be released (nothing arrived yet, already released). */
    release_refusal: string | null;
    /** The pieces set aside, to release. */
    ready: { item: string; pieces: number }[];
};

type SlipResult = {
    order: SpecialistOrderRow;
    slip: IssuanceSlipData;
    other_open_orders: {
        id: number;
        number: string | null;
        status_label: string;
    }[];
};

/**
 * A scanned issuance slip (the new look, 11 Dec 2026, from the approved
 * pictures; the same sheet as the cashier's Record Payment): the buyer and
 * the items on the left, and on the right the answer to "can I release
 * this?" (green yes, amber not paid yet, red stop) with what was paid at the
 * cashier and Release (only once the cashier marked it paid; the paid items
 * leave the shelf; a release is final). Print Slip, on top, prints the paper
 * form. Only the buyer can cancel an order. Not a PROWARE slip: says so.
 */
export default function OrderSlip({
    code,
    result,
    preorderResult,
    foundBy = null,
}: {
    code: string;
    result: SlipResult | null;
    /** A preorder slip (PR-0001) when the code is not an order's. */
    preorderResult: PreorderSlipResult | null;
    /** Found by the OR# typed, and the day the cashier undid that payment, if so. */
    foundBy?: { or_number: string; undone_on: string | null } | null;
}) {
    // While the order is open the page checks it every 10 seconds, so when
    // it is released, cancelled or expires elsewhere (the phone, another
    // computer, the buyer) its Release button is gone by itself.
    // Waiting for payment or paid: it may be paid or released elsewhere.
    const isOpen =
        result?.order.status === 'placed' || result?.order.status === 'paid';
    const { start, stop } = usePoll(
        10000,
        { only: ['result'] },
        { autoStart: false, mode: 'rest' },
    );

    useEffect(() => {
        if (isOpen) {
            start();
        } else {
            stop();
        }

        return stop;
        // start and stop are new on every render; the order's state decides.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isOpen]);

    return (
        <>
            <Head
                title={
                    result
                        ? `Slip ${result.order.number ?? ''}`
                        : 'Issuance Slip'
                }
            />

            <div className="space-y-3.5">
                <PageTop title="Issuance Slip">
                    <div className="flex flex-wrap gap-2">
                        {result !== null &&
                            result.order.status !== 'cancelled' && (
                                <a
                                    href={
                                        OrderController.printSlip(
                                            result.order.id,
                                        ).url
                                    }
                                    target="_blank"
                                    rel="noopener"
                                    data-test="print-slip"
                                    className={cn(
                                        LINE_BUTTON,
                                        'h-9 px-3.75 text-sm',
                                    )}
                                >
                                    <Printer size={16} />
                                    Print Slip
                                </a>
                            )}
                        <Link
                            href={OrderController.index()}
                            data-test="back-to-orders"
                            className={cn(LINE_BUTTON, 'h-9 px-3.75 text-sm')}
                        >
                            <ArrowLeft size={16} />
                            Back to Orders
                        </Link>
                    </div>
                </PageTop>

                <SlipScanBox key={code} initialCode={code} clearable>
                    {foundBy &&
                        (foundBy.undone_on === null ? (
                            <p
                                data-test="found-by"
                                className="mt-2 px-1 text-sm text-slate-500"
                            >
                                Found by OR#{' '}
                                <span className="font-semibold text-slate-950">
                                    {foundBy.or_number}
                                </span>
                            </p>
                        ) : (
                            <p
                                role="alert"
                                data-test="found-by"
                                className="mt-2 flex items-center gap-2 rounded-xl bg-red-50 px-3.5 py-2 text-sm font-medium text-red-700"
                            >
                                <TriangleAlert size={16} className="shrink-0" />
                                <span>
                                    OR# {foundBy.or_number} was undone by the
                                    cashier on {foundBy.undone_on}. Check the{' '}
                                    {result ? 'order' : 'preorder slip'} below
                                    before releasing anything.
                                </span>
                            </p>
                        ))}
                </SlipScanBox>

                {result !== null ? (
                    <OrderSheet result={result} />
                ) : preorderResult !== null ? (
                    <PreorderSheet result={preorderResult} />
                ) : (
                    code !== '' && <NotFound code={code} />
                )}
            </div>
        </>
    );
}

OrderSlip.layout = { newLook: true };

/** Close together, so the slip fits the screen without scrolling. */
const SIDE = 'gap-3 py-4 [&_dl>div]:min-h-9 [&_dl>div]:py-1';

const tones = {
    green: {
        circle: 'bg-green-500 ring-green-100',
        title: 'text-green-700',
    },
    amber: {
        circle: 'bg-amber-500 ring-amber-100',
        title: 'text-amber-700',
    },
    red: { circle: 'bg-red-600 ring-red-100', title: 'text-red-700' },
};

/** The answer first: an icon in its colour, two or three words and one line. */
function Verdict({
    tone,
    icon: Icon,
    title,
    children,
}: {
    tone: keyof typeof tones;
    icon: LucideIcon;
    title: string;
    children: ReactNode;
}) {
    return (
        <div
            role="status"
            data-test="verdict"
            className="flex flex-col items-center text-center"
        >
            <span
                className={cn(
                    'my-1.75 flex size-14 items-center justify-center rounded-full text-white ring-[7px]',
                    tones[tone].circle,
                )}
            >
                <Icon size={28} />
            </span>
            <p
                className={cn(
                    'mt-1.5 text-[21px] leading-7 font-bold tracking-tight',
                    tones[tone].title,
                )}
            >
                {title}
            </p>
            <p className="mt-0.5 max-w-sm text-sm leading-5.25 text-slate-500">
                {children}
            </p>
        </div>
    );
}

/** The main button of the right side and the line under it. */
function ReleaseButton({
    busy,
    onClick,
    children,
}: {
    busy: boolean;
    onClick: () => void;
    children: ReactNode;
}) {
    return (
        <div>
            <button
                type="button"
                disabled={busy}
                onClick={onClick}
                data-test="release-button"
                className={cn(
                    SOLID_BUTTON,
                    'h-11.5 w-full text-[15px] disabled:pointer-events-none disabled:opacity-40',
                )}
            >
                {busy ? (
                    <LoaderCircle size={18} className="animate-spin" />
                ) : (
                    <Package size={18} />
                )}
                {children}
            </button>
            <p className="mt-2 text-center text-[13px] text-slate-500">
                The items leave the stock now. This cannot be undone.
            </p>
        </div>
    );
}

/** An order's slip: the answer, how it was paid, and Release. */
function OrderSheet({ result }: { result: SlipResult }) {
    const { order, slip, other_open_orders: others } = result;
    const [busy, setBusy] = useState(false);
    const [confirming, setConfirming] = useState(false);
    const short = order.items.filter((item) => item.quantity_short > 0);
    // What was paid for (a line short at payment is not handed over).
    const pieces = order.items.reduce(
        (sum, item) =>
            sum + (item.quantity - item.quantity_short) * item.pieces_per_unit,
        0,
    );
    // Payments from before OR#s were typed keep their old receipt number.
    const reference = order.payment_reference?.replace(/^(OR#|Receipt) /, '');

    const release = () => {
        setBusy(true);
        router.post(
            OrderController.release(order.id).url,
            {},
            {
                preserveScroll: true,
                onFinish: () => {
                    setBusy(false);
                    setConfirming(false);
                },
            },
        );
    };

    const paidRows = order.paid_at !== null && (
        <>
            <SlipRow label="Paid at the cashier">
                {formatPeso(order.total_centavos)}
            </SlipRow>
            {order.payment_method && (
                <SlipRow label="Method">{order.payment_method}</SlipRow>
            )}
            {reference && (
                <SlipRow label={order.or_number ? 'OR#' : 'Receipt'}>
                    {reference}
                </SlipRow>
            )}
            <SlipRow label="Paid on">{formatDateTime(order.paid_at)}</SlipRow>
        </>
    );

    return (
        <SlipSheet
            testId="order-slip"
            sideClassName={SIDE}
            heading="ISSUANCE SLIP"
            number={order.number}
            status={{
                label: order.expired
                    ? 'Expired'
                    : orderCardLabels[order.status],
                tone: orderTones[order.status],
            }}
            slip={slip}
            buyerNote="Order"
            facts={
                <>
                    <SlipFact label="Placed">
                        {formatDateOrdered(slip.date)}
                    </SlipFact>
                    <SlipFact label="Pieces">{pieces}</SlipFact>
                </>
            }
            total={slip.total_centavos}
            shortNote={(count) =>
                `Not paid for: ${count} sold out before payment`
            }
            noItems="No items."
            below={
                <>
                    {order.status === 'paid' && short.length > 0 && (
                        <Warning testId="do-not-hand-over">
                            Not paid for (sold out before payment). Do not hand
                            over:{' '}
                            <b className="font-semibold">
                                {short
                                    .map(
                                        (item) =>
                                            `${formatUnits(item.quantity_short, item.unit_name)} of ${item.product_name}${item.variant_label ? ` (${item.variant_label})` : ''}`,
                                    )
                                    .join(', ')}
                            </b>
                        </Warning>
                    )}
                    {others.length > 0 && (
                        <Warning testId="other-orders">
                            <span className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                                <span>
                                    This buyer has{' '}
                                    {others.length === 1
                                        ? 'another open order'
                                        : `${others.length} other open orders`}
                                    :{' '}
                                    {others.map((other, index) => (
                                        <span key={other.id}>
                                            {index > 0 && ', '}
                                            <b className="font-semibold">
                                                {other.number}
                                            </b>{' '}
                                            ({other.status_label})
                                        </span>
                                    ))}
                                </span>
                                <span className="flex flex-wrap gap-2">
                                    {others.map((other) => (
                                        <Link
                                            key={other.id}
                                            href={OrderController.slip({
                                                query: {
                                                    code: other.number ?? '',
                                                },
                                            })}
                                            className={cn(
                                                LINE_BUTTON,
                                                'h-8 px-3 text-[13px]',
                                            )}
                                        >
                                            Open {other.number}
                                        </Link>
                                    ))}
                                </span>
                            </span>
                        </Warning>
                    )}
                </>
            }
        >
            {order.status === 'paid' ? (
                <>
                    <Verdict
                        tone="green"
                        icon={Package}
                        title="Ready to Release"
                    >
                        Hand over the items, then select Release.
                    </Verdict>
                    <dl className="text-sm">{paidRows}</dl>
                    <ReleaseButton
                        busy={busy}
                        onClick={() => setConfirming(true)}
                    >
                        Release the Items
                    </ReleaseButton>
                </>
            ) : order.status === 'placed' ? (
                <>
                    <Verdict
                        tone="amber"
                        icon={Hourglass}
                        title="Pending Payment"
                    >
                        Direct the buyer to the cashier. The items can be
                        released once the payment is recorded.
                    </Verdict>
                    <dl className="text-sm">
                        <SlipRow label="To pay at the cashier">
                            {formatPeso(order.total_centavos)}
                        </SlipRow>
                        {order.placed_at && (
                            <SlipRow label="Waiting">
                                {daysWaiting(order.placed_at)}
                            </SlipRow>
                        )}
                    </dl>
                </>
            ) : order.status === 'picked_up' ? (
                <>
                    <Verdict tone="red" icon={Ban} title="Do Not Release">
                        This order was already released.
                        <br />
                        Do not hand the items over again.
                    </Verdict>
                    <dl className="text-sm">
                        <SlipRow label="Released on">
                            {formatDateTime(order.picked_up_at)}
                        </SlipRow>
                        {order.handled_by && (
                            <SlipRow label="Released by">
                                {order.handled_by}
                            </SlipRow>
                        )}
                        <SlipRow label="Paid at the cashier">
                            {formatPeso(order.total_centavos)}
                        </SlipRow>
                    </dl>
                </>
            ) : (
                <>
                    <Verdict tone="red" icon={Ban} title="Do Not Release">
                        {order.expired
                            ? 'This order has expired.'
                            : 'This order has been cancelled.'}{' '}
                        This slip can no longer be used.
                    </Verdict>
                    <dl className="text-sm">
                        {order.expired ? (
                            <SlipRow label="Not released by">
                                {order.pick_up_by
                                    ? formatDateOrdered(order.pick_up_by)
                                    : 'its pick-up date'}
                            </SlipRow>
                        ) : (
                            <>
                                <SlipRow label="Cancelled on">
                                    {formatDateTime(order.cancelled_at)}
                                </SlipRow>
                                <SlipRow label="Cancelled by">
                                    {order.handled_by ?? 'The buyer'}
                                </SlipRow>
                                {order.cancel_reason && (
                                    <SlipRow label="Reason">
                                        {order.cancel_reason}
                                    </SlipRow>
                                )}
                            </>
                        )}
                    </dl>
                </>
            )}

            <ConfirmReleaseDialog
                order={confirming ? order : null}
                busy={busy}
                onConfirm={release}
                onClose={() => setConfirming(false)}
            />
        </SlipSheet>
    );
}

const preorderStatuses: Record<
    PreorderSlipData['status'],
    { label: string; tone: StatusTone }
> = {
    waiting_payment: { label: 'Pending Payment', tone: 'amber' },
    paid: { label: 'Paid', tone: 'blue' },
    released: { label: 'Released', tone: 'green' },
    not_paid: { label: 'Not Paid', tone: 'red' },
    closed: { label: 'Closed', tone: 'grey' },
};

/**
 * A scanned preorder slip (PR-0001): the answer, how it was paid, and
 * Release for its paid pieces that arrived. The cashier marks slips Paid
 * (panel revision, 20 Nov 2026).
 */
function PreorderSheet({ result }: { result: PreorderSlipResult }) {
    const { slip } = result;
    const [busy, setBusy] = useState(false);
    const [confirming, setConfirming] = useState(false);
    const released = slip.status === 'released';
    const paid = slip.status === 'paid' || released;
    const readyPieces = result.ready.reduce(
        (sum, line) => sum + line.pieces,
        0,
    );

    const release = () => {
        setBusy(true);
        router.post(
            PreorderSlipController.release(slip.slip_id).url,
            {},
            {
                preserveScroll: true,
                onFinish: () => {
                    setBusy(false);
                    setConfirming(false);
                },
            },
        );
    };

    const paidRows = paid && (
        <>
            <SlipRow label="Paid at the cashier">
                {formatPeso(slip.total_centavos)}
            </SlipRow>
            {slip.or_number && <SlipRow label="OR#">{slip.or_number}</SlipRow>}
            {slip.paid_on && (
                <SlipRow label="Paid on">
                    {formatDateOrdered(slip.paid_on)}
                </SlipRow>
            )}
        </>
    );

    return (
        <SlipSheet
            testId="preorder-slip"
            sideClassName={SIDE}
            heading="PREORDER SLIP"
            number={slip.number}
            status={
                result.can_release
                    ? { label: 'Ready to Release', tone: 'blue' }
                    : preorderStatuses[slip.status]
            }
            slip={slip}
            buyerNote="Preorder"
            facts={
                <>
                    <SlipFact label="Preordered">
                        {formatDateOrdered(slip.date)}
                    </SlipFact>
                    <SlipFact label="Pieces">
                        {slip.items.reduce(
                            (sum, line) => sum + line.quantity,
                            0,
                        )}
                    </SlipFact>
                </>
            }
            total={slip.total_centavos}
            shortNote={(count) => `${count} sold out`}
            noItems="No open preorders on this slip."
        >
            {result.can_release ? (
                <>
                    <Verdict
                        tone="green"
                        icon={Package}
                        title="Ready to Release"
                    >
                        Hand over the items, then select Release.
                    </Verdict>
                    <dl className="text-sm">
                        <SlipRow label="Arrived">
                            {result.ready.map((line) => (
                                <p key={line.item}>
                                    {line.item} ·{' '}
                                    {formatUnits(line.pieces, 'Piece')}
                                </p>
                            ))}
                        </SlipRow>
                        {paidRows}
                    </dl>
                    <ReleaseButton
                        busy={busy}
                        onClick={() => setConfirming(true)}
                    >
                        Release {formatUnits(readyPieces, 'Piece')}
                    </ReleaseButton>
                </>
            ) : released ? (
                <>
                    <Verdict tone="red" icon={Ban} title="Do Not Release">
                        {result.release_refusal}
                        <br />
                        Do not hand the items over again.
                    </Verdict>
                    <dl className="text-sm">{paidRows}</dl>
                </>
            ) : paid ? (
                <>
                    <Verdict
                        tone="amber"
                        icon={Hourglass}
                        title="Nothing to Release Yet"
                    >
                        {result.release_refusal}
                    </Verdict>
                    <dl className="text-sm">{paidRows}</dl>
                </>
            ) : result.can_mark_paid ? (
                <>
                    <Verdict
                        tone="amber"
                        icon={Hourglass}
                        title="Pending Payment"
                    >
                        Direct the buyer to the cashier. The cashier records the
                        payment.
                    </Verdict>
                    <dl className="text-sm">
                        <SlipRow label="To pay at the cashier">
                            {formatPeso(slip.total_centavos)}
                        </SlipRow>
                        {slip.closed_on && (
                            <SlipRow label="Pay by">
                                {formatDateOrdered(slip.closed_on)}
                            </SlipRow>
                        )}
                    </dl>
                </>
            ) : (
                <Verdict tone="red" icon={Ban} title="Do Not Release">
                    {result.refusal}
                </Verdict>
            )}

            <ConfirmDialog
                newLook
                open={confirming}
                title="Release this preorder?"
                description={`The ${formatUnits(readyPieces, 'Piece')} ${readyPieces === 1 ? 'leaves' : 'leave'} the stock now. This cannot be undone.`}
                cancelLabel="Check again"
                confirmLabel="Release"
                confirmIcon={Package}
                busy={busy}
                onConfirm={release}
                onClose={() => setConfirming(false)}
            >
                <ReleaseFacts
                    facts={[
                        { label: 'Preorder #', value: slip.number ?? '' },
                        { label: 'Buyer', value: slip.student_name },
                        {
                            label: 'Paid',
                            value: formatPeso(slip.total_centavos),
                        },
                    ]}
                    handOver={result.ready.map((line) => ({
                        key: line.item,
                        name: line.item,
                        quantity: formatUnits(line.pieces, 'Piece'),
                    }))}
                />
            </ConfirmDialog>
        </SlipSheet>
    );
}

/** An amber note under the items. */
function Warning({
    testId,
    children,
}: {
    testId: string;
    children: ReactNode;
}) {
    return (
        <div
            data-test={testId}
            className="mt-3 flex items-center gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900"
        >
            <TriangleAlert size={17} className="shrink-0" />
            <div className="min-w-0 flex-1">{children}</div>
        </div>
    );
}

function NotFound({ code }: { code: string }) {
    return (
        <section className={BOX}>
            <NothingHere
                icon={SearchX}
                title="Not a PROWARE slip"
                detail={`No order, preorder slip or OR# matches "${code}". Scan the slip again, or type its number (PW-0042, or PR-0007 for a preorder) or the OR# on the official receipt. The buyer can also open the slip from My Orders.`}
            />
        </section>
    );
}
