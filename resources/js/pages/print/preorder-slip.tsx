import { Head } from '@inertiajs/react';
import { Printer, X } from 'lucide-react';
import { useEffect } from 'react';
import IssuanceSlip from '@/components/issuance-slip';
import { preorderAsIssuanceSlip } from '@/lib/preorder-slip';
import type { PreorderSlipData } from '@/types';

/**
 * The preorder slip alone on the page, for paper (STI's form, stamped PAID
 * once paid): it opens in its own tab and asks to print at once. The
 * buttons are not printed.
 */
export default function PrintPreorderSlip({
    slip,
}: {
    slip: PreorderSlipData;
}) {
    useEffect(() => {
        window.print();
    }, []);

    const close = () => {
        window.close();
        // A tab the browser will not close (opened by hand) goes back instead.
        window.history.back();
    };

    return (
        <>
            <Head title={`Preorder Slip ${slip.number ?? ''}`} />

            <style>{'@page { margin: 12mm; }'}</style>

            <div className="min-h-screen bg-slate-100 px-4 py-6 print:bg-white print:p-0">
                <div className="mx-auto mb-4 flex max-w-3xl justify-end gap-2 print:hidden">
                    <button
                        type="button"
                        onClick={close}
                        className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-black text-slate-700 shadow-sm hover:bg-slate-50"
                    >
                        <X size={17} />
                        Close
                    </button>
                    <button
                        type="button"
                        onClick={() => window.print()}
                        className="inline-flex items-center gap-2 rounded-xl bg-[#0D6EFD] px-4 py-2.5 text-sm font-black text-white shadow-sm hover:bg-blue-700"
                    >
                        <Printer size={17} />
                        Print
                    </button>
                </div>

                <IssuanceSlip
                    slip={preorderAsIssuanceSlip(slip)}
                    title="PREORDER SLIP"
                    paid={slip.status === 'paid'}
                    className="shadow-sm print:max-w-none print:border-0 print:shadow-none"
                />
            </div>
        </>
    );
}
