import { Head, Link } from '@inertiajs/react';
import { ArrowLeft, Printer, ReceiptText } from 'lucide-react';
import StudentOrderController from '@/actions/App/Http/Controllers/StudentOrderController';
import StudentPreorderController from '@/actions/App/Http/Controllers/StudentPreorderController';
import SlipCard, {
    SLIP_BUTTON,
    SLIP_PRINT_BUTTON,
    SlipNote,
} from '@/components/slip-card';
import type { SlipTone } from '@/components/slip-card';
import { formatDateOrdered, formatPeso } from '@/lib/format';
import type { PreorderSlipData, ReceiptLink } from '@/types';

const SLIP_TONES: Record<PreorderSlipData['status'], SlipTone> = {
    waiting_payment: 'amber',
    paid: 'blue',
    released: 'green',
    not_paid: 'red',
    closed: 'red',
};

/**
 * A batch's preorder slip, opened from My Preorders: show it at the
 * cashier to pay, and the cashier records the payment. There is no refund
 * after paying. Print gives STI's paper form.
 */
export default function PreorderSlip({
    slip,
    receipt,
}: {
    slip: PreorderSlipData;
    /** The cashier's Payment Receipt, once paid. */
    receipt: ReceiptLink | null;
}) {
    // Dropped (not paid by the closing date) or all cancelled: nothing to pay.
    const dropped = slip.status === 'not_paid' || slip.status === 'closed';

    return (
        <>
            <Head title={`Preorder Slip ${slip.number ?? ''}`} />

            <div className="space-y-5">
                <h1 className="text-2xl font-black text-slate-900">
                    Preorder Slip
                </h1>

                <SlipCard
                    heading="PREORDER SLIP"
                    number={slip.number ?? ''}
                    status={slip.status_label}
                    tone={SLIP_TONES[slip.status]}
                    qrSvg={dropped ? null : slip.qr_svg}
                    qrNote={
                        slip.status === 'waiting_payment'
                            ? 'Show it at the cashier'
                            : 'Scan at the PROWARE office'
                    }
                    details={slipDetails(slip)}
                    items={slip.items}
                    totalCentavos={slip.total_centavos}
                    note={<SlipNextStep slip={slip} />}
                    actions={
                        <>
                            {receipt && (
                                <Link
                                    href={StudentOrderController.receipt(
                                        receipt.id,
                                    )}
                                    className={SLIP_BUTTON}
                                >
                                    <ReceiptText size={17} />
                                    Payment Receipt
                                    {receipt.void ? ' (VOID)' : ''}
                                </Link>
                            )}
                            <Link
                                href={StudentPreorderController.index()}
                                className={SLIP_BUTTON}
                            >
                                <ArrowLeft size={17} />
                                My Preorders
                            </Link>
                            {!dropped && (
                                <a
                                    href={
                                        StudentPreorderController.printSlip(
                                            slip.slip_id,
                                        ).url
                                    }
                                    target="_blank"
                                    rel="noopener"
                                    className={SLIP_PRINT_BUTTON}
                                >
                                    <Printer size={17} />
                                    Print
                                </a>
                            )}
                        </>
                    }
                />
            </div>
        </>
    );
}

/** The buyer's details beside the QR; empty ones are left out. */
function slipDetails(slip: PreorderSlipData): [string, string][] {
    const details: [string, string | null][] = [
        [slip.is_staff ? 'Employee' : 'Student', slip.student_name],
        [slip.is_staff ? 'Employee ID' : 'Student ID', slip.student_id],
        ['Section', slip.section],
        ['Date', slip.date ? formatDateOrdered(slip.date) : null],
        [
            'Pay by',
            slip.status === 'waiting_payment' && slip.closed_on
                ? formatDateOrdered(slip.closed_on)
                : null,
        ],
        ['Paid on', slip.paid_on ? formatDateOrdered(slip.paid_on) : null],
    ];

    return details.filter((pair): pair is [string, string] => Boolean(pair[1]));
}

/** What to do next, in one short line at the bottom of the slip. */
function SlipNextStep({ slip }: { slip: PreorderSlipData }) {
    const tone = SLIP_TONES[slip.status];

    switch (slip.status) {
        case 'waiting_payment':
            return (
                <SlipNote tone={tone}>
                    Pay {formatPeso(slip.total_centavos)} at the cashier with
                    this slip. Payments are non-refundable.
                </SlipNote>
            );
        case 'paid':
            return (
                <SlipNote tone={tone}>
                    Paid. You will be notified when your items arrive.
                </SlipNote>
            );
        case 'released':
            return (
                <SlipNote tone={tone}>
                    All the items were given to you. Keep this slip as proof.
                </SlipNote>
            );
        case 'not_paid':
            return (
                <SlipNote tone={tone}>
                    Preorders closed
                    {slip.closed_on
                        ? ` on ${formatDateOrdered(slip.closed_on)}`
                        : ''}{' '}
                    before this slip was paid, so the preorder was dropped.
                    There is nothing to pay.
                </SlipNote>
            );
        default:
            return (
                <SlipNote tone={tone}>
                    The preorders on this slip were cancelled or became an
                    order, so there is nothing to pay.
                </SlipNote>
            );
    }
}
