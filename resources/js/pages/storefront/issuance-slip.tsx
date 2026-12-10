import { Head, Link, useForm, usePoll } from '@inertiajs/react';
import {
    ArrowLeft,
    Ban,
    LoaderCircle,
    Printer,
    ReceiptText,
    X,
    XCircle,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import StudentOrderController from '@/actions/App/Http/Controllers/StudentOrderController';
import CancelReasonPicker from '@/components/cancel-reason-picker';
import SlipCard, {
    SLIP_BUTTON,
    SLIP_PRINT_BUTTON,
    SlipNote,
} from '@/components/slip-card';
import type { SlipTone } from '@/components/slip-card';
import {
    Dialog,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import {
    STUDENT_CANCEL_REASONS,
    cancelReasonReady,
} from '@/lib/cancel-reasons';
import { formatDateOrdered, formatPeso } from '@/lib/format';
import { home } from '@/routes';
import type { IssuanceSlipData, ReceiptLink } from '@/types';
import { useUnsavedChanges } from '@/hooks/use-unsaved-changes';
import { confirmLeave } from '@/lib/back-guard';

/**
 * The order's own page, opened from My Orders or right after Place Order:
 * its issuance slip to show (on the phone or printed) at the cashier, who
 * records the payment, and at the PROWARE office, where the items are
 * released. Above it, what to do next in V1's colors: amber waiting, blue
 * paid, green released, red cancelled. Below it, Cancel until it is paid.
 */
export default function StudentIssuanceSlip({
    slip,
    canCancel,
    receipt,
}: {
    slip: IssuanceSlipData;
    /** True while the order is not released or cancelled yet. */
    canCancel: boolean;
    /** The cashier's Payment Receipt, once paid. */
    receipt: ReceiptLink | null;
}) {
    // While the order is open the page checks it every 10 seconds, so once
    // the office releases it the Cancel button is gone by itself, without
    // reloading the page.
    const isOpen = slip.status === 'placed' || slip.status === 'paid';
    const { start, stop } = usePoll(
        10000,
        { only: ['slip', 'canCancel'] },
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
            <Head title={`Issuance Slip ${slip.number ?? ''}`} />

            <div className="space-y-5">
                <h1 className="text-2xl font-black text-slate-900">
                    Issuance Slip
                </h1>

                <SlipCard
                    heading="ISSUANCE SLIP"
                    number={slip.number ?? ''}
                    status={slip.status_label}
                    tone={SLIP_TONES[slip.status]}
                    qrSvg={slip.status === 'cancelled' ? null : slip.qr_svg}
                    qrNote="Scan at the PROWARE office"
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
                            {/* Released: nothing left to track, so back to the store. */}
                            <Link
                                href={
                                    slip.status === 'picked_up'
                                        ? home()
                                        : StudentOrderController.index()
                                }
                                className={SLIP_BUTTON}
                            >
                                <ArrowLeft size={17} />
                                {slip.status === 'picked_up'
                                    ? 'Back to the store'
                                    : 'My Orders'}
                            </Link>
                            {slip.status !== 'cancelled' && (
                                <a
                                    href={
                                        StudentOrderController.printSlip(
                                            slip.order_id,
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

                {canCancel && <CancelOrder slip={slip} />}
            </div>
        </>
    );
}

/**
 * Cancel until the order is paid: Cancel order
 * opens a pop-up to pick why, like in online shops (Other asks to write
 * why), so the PROWARE office knows.
 */
function CancelOrder({ slip }: { slip: IssuanceSlipData }) {
    const [open, setOpen] = useState(false);
    const form = useForm({ reason: '', note: '' });

    const close = () => {
        setOpen(false);
        form.reset();
        form.clearErrors();
    };
    // Closing with a written reason asks first.
    const unsaved = useUnsavedChanges(
        open && form.data.note.trim() !== '' && !form.processing,
    );

    return (
        <div className="mx-auto flex max-w-2xl flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
            <p className="text-sm text-slate-600">
                Changed your mind? You can cancel the order until you pay for
                it.
            </p>
            <button
                type="button"
                onClick={() => setOpen(true)}
                className="inline-flex items-center gap-2 rounded-xl border border-red-300 bg-red-50 px-4 py-2.5 text-sm font-black text-red-700 shadow-sm transition hover:bg-red-100"
            >
                <XCircle size={16} />
                Cancel order
            </button>

            <Dialog
                open={open}
                onOpenChange={(isOpen) => !isOpen && confirmLeave(close)}
            >
                <DialogContent className="flex max-h-[90vh] flex-col gap-0 overflow-hidden rounded-3xl border-slate-200 p-0 sm:max-w-md [&>button:last-child]:hidden">
                    <form
                        onSubmit={(event) => {
                            event.preventDefault();
                            form.post(
                                StudentOrderController.cancel(slip.order_id)
                                    .url,
                                { preserveScroll: true, onSuccess: close },
                            );
                        }}
                        className="flex min-h-0 flex-col"
                    >
                        {unsaved.prompt}
                        <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-6 py-5">
                            <div className="flex items-start gap-3">
                                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-red-100 text-red-700">
                                    <Ban size={22} />
                                </span>
                                <div>
                                    <DialogTitle className="text-lg font-black text-slate-900">
                                        Cancel order {slip.number}?
                                    </DialogTitle>
                                    <DialogDescription className="text-sm text-slate-500">
                                        {formatPeso(slip.total_centavos)} · the
                                        items go back on sale
                                    </DialogDescription>
                                </div>
                            </div>
                            <DialogClose className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-400 transition hover:bg-slate-100 hover:text-slate-700">
                                <X size={20} />
                                <span className="sr-only">Close</span>
                            </DialogClose>
                        </div>

                        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5">
                            <p className="text-sm font-black text-slate-700">
                                Why are you cancelling?
                            </p>
                            <CancelReasonPicker
                                reasons={STUDENT_CANCEL_REASONS}
                                reason={form.data.reason}
                                note={form.data.note}
                                onReason={(value) =>
                                    form.setData('reason', value)
                                }
                                onNote={(value) => form.setData('note', value)}
                                errors={form.errors}
                                notePlaceholder="e.g. I will order together with my classmates instead."
                            />
                        </div>

                        <div className="flex justify-end gap-3 border-t border-slate-100 px-6 py-4">
                            <DialogClose className="rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-black text-slate-700 transition hover:bg-slate-50">
                                Keep order
                            </DialogClose>
                            <button
                                type="submit"
                                disabled={
                                    form.processing ||
                                    !cancelReasonReady(
                                        form.data.reason,
                                        form.data.note,
                                    )
                                }
                                className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-5 py-3 text-sm font-black text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                                {form.processing && (
                                    <LoaderCircle
                                        size={17}
                                        className="animate-spin"
                                    />
                                )}
                                Cancel order
                            </button>
                        </div>
                    </form>
                </DialogContent>
            </Dialog>
        </div>
    );
}

const SLIP_TONES: Record<IssuanceSlipData['status'], SlipTone> = {
    placed: 'amber',
    paid: 'blue',
    picked_up: 'green',
    cancelled: 'red',
};

/** The buyer's details beside the QR; empty ones are left out. */
function slipDetails(slip: IssuanceSlipData): [string, string][] {
    const details: [string, string | null][] = [
        [slip.is_staff ? 'Employee' : 'Student', slip.student_name],
        [slip.is_staff ? 'Employee ID' : 'Student ID', slip.student_id],
        ['Section', slip.section],
        ['Date', slip.date ? formatDateOrdered(slip.date) : null],
        [
            'Pick up by',
            slip.status === 'placed' || slip.status === 'paid'
                ? slip.pick_up_by && formatDateOrdered(slip.pick_up_by)
                : null,
        ],
        ['Released by', slip.issued_by],
    ];

    return details.filter((pair): pair is [string, string] => Boolean(pair[1]));
}

/** What to do next, in one short line at the bottom of the slip. */
function SlipNextStep({ slip }: { slip: IssuanceSlipData }) {
    const tone = SLIP_TONES[slip.status];

    switch (slip.status) {
        case 'placed':
            return (
                <SlipNote tone={tone}>
                    Pay {formatPeso(slip.total_centavos)} at the cashier with
                    this slip. First to pay, first served.
                </SlipNote>
            );
        case 'paid':
            return (
                <SlipNote tone={tone}>
                    Paid. Claim your items at the PROWARE office.
                </SlipNote>
            );
        case 'picked_up':
            return (
                <SlipNote tone={tone}>
                    Released on {formatDateOrdered(slip.released_on)}
                    {slip.issued_by && ` by ${slip.issued_by}`}. Keep this slip
                    as proof.
                </SlipNote>
            );
        default:
            return (
                <SlipNote tone={tone}>
                    This order was cancelled, so this slip can no longer be
                    used.
                </SlipNote>
            );
    }
}
