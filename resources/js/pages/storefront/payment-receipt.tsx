import { Head, Link } from '@inertiajs/react';
import { FileText, Printer } from 'lucide-react';
import StudentOrderController from '@/actions/App/Http/Controllers/StudentOrderController';
import ShortReceipt from '@/components/short-receipt';
import { SLIP_BUTTON, SLIP_PRINT_BUTTON } from '@/components/slip-card';
import type { PaymentReceipt as PaymentReceiptData } from '@/types';

/**
 * The buyer's own Payment Receipt: the OR# from the cashier's official
 * receipt, the items and the total. Opened from the order's issuance slip
 * or the preorder slip.
 */
export default function BuyerPaymentReceipt({
    receipt,
    paidFor,
}: {
    receipt: PaymentReceiptData;
    /** The slip it paid for. */
    paidFor: { label: string; url: string };
}) {
    return (
        <>
            <Head
                title={`Payment Receipt ${receipt.row.or_number ? `OR# ${receipt.row.or_number}` : ''}`}
            />

            <div className="space-y-5">
                <h1 className="text-2xl font-black text-slate-900">
                    Payment Receipt
                </h1>

                <ShortReceipt
                    receipt={receipt}
                    actions={
                        <>
                            <Link href={paidFor.url} className={SLIP_BUTTON}>
                                <FileText size={17} />
                                {paidFor.label}
                            </Link>
                            <a
                                href={
                                    StudentOrderController.printReceipt(
                                        receipt.row.id,
                                    ).url
                                }
                                target="_blank"
                                rel="noopener"
                                className={SLIP_PRINT_BUTTON}
                            >
                                <Printer size={17} />
                                Print
                            </a>
                        </>
                    }
                />
            </div>
        </>
    );
}
