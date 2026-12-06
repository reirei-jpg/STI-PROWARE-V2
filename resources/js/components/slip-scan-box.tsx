import { router, usePage } from '@inertiajs/react';
import { Camera, FileText, QrCode, Search } from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';
import OrderController from '@/actions/App/Http/Controllers/OrderController';
import CameraScanDialog from '@/components/camera-scan-dialog';
import InputError from '@/components/input-error';
import { cn } from '@/lib/utils';

/**
 * Open a buyer's slip: Scan with camera (the computer's webcam reads the QR
 * on the buyer's phone or paper), a USB scanner (it types the code and
 * presses Enter by itself), or type the order number ("PW-0042"), the
 * preorder slip number ("PR-0007") or, for the Specialist, the OR# on the
 * official receipt (6 Dec 2026). The box is ready for a USB scanner as soon
 * as the page opens. Compact: one row with the title on the left (the
 * Specialist's Orders pages).
 */
export default function SlipScanBox({
    initialCode = '',
    className,
    openUrl = OrderController.slip().url,
    placeholder = 'Scan the slip, or type PW-0042, PR-0007 or the OR#',
    title = 'Find a slip or OR#',
    description = "Scan the QR on the buyer's slip, or type the order number (PW-0042), the preorder slip number (PR-0007) or the OR# on the official receipt.",
    openLabel = 'Open slip',
    compact = false,
    children,
}: {
    initialCode?: string;
    className?: string;
    /** The page that opens the slip (?code=): the Specialist's, or the cashier's. */
    openUrl?: string;
    placeholder?: string;
    title?: string;
    description?: string;
    openLabel?: string;
    /** One row, without the description. */
    compact?: boolean;
    /** A line under the box, e.g. "Found by OR# 0012345". */
    children?: ReactNode;
}) {
    const [code, setCode] = useState(initialCode);
    const [scanning, setScanning] = useState(false);
    // The server's reason when it refuses the code (e.g. a scanned QR that is too long).
    const refusal = usePage().props.errors?.code;

    const open = (value: string) => {
        if (value.trim() !== '') {
            router.get(openUrl, { code: value.trim() });
        }
    };

    return (
        <section
            className={cn(
                'border border-l-4 border-slate-200 border-l-blue-500 bg-white shadow-sm',
                compact ? 'rounded-2xl px-4 py-3' : 'rounded-3xl p-5',
                className,
            )}
        >
            {!compact && (
                <>
                    <h2 className="flex items-center gap-2 font-black text-slate-900">
                        <QrCode size={20} className="text-blue-600" />
                        {title}
                    </h2>
                    <p className="mt-1 text-sm text-slate-500">{description}</p>
                </>
            )}
            <form
                className={cn(
                    'flex flex-col gap-2 sm:flex-row',
                    compact ? 'sm:items-center' : 'mt-3',
                )}
                onSubmit={(event) => {
                    event.preventDefault();
                    open(code);
                }}
            >
                {compact && (
                    <h2 className="flex shrink-0 items-center gap-2 pr-2 text-sm font-black whitespace-nowrap text-slate-900">
                        <QrCode size={18} className="text-blue-600" />
                        {title}
                    </h2>
                )}
                <label className="flex h-11 flex-1 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-slate-400 shadow-sm focus-within:border-blue-400 focus-within:ring-2 focus-within:ring-blue-100">
                    <Search size={18} className="shrink-0" />
                    <input
                        value={code}
                        onChange={(event) => setCode(event.target.value)}
                        // Ready for the scanner without a click.
                        autoFocus
                        maxLength={120}
                        placeholder={placeholder}
                        className="w-full min-w-0 bg-transparent text-sm font-semibold text-slate-800 outline-none placeholder:font-normal placeholder:text-slate-400"
                        aria-label={title}
                    />
                </label>
                <button
                    type="submit"
                    disabled={code.trim() === ''}
                    className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-blue-300 bg-blue-50 px-5 text-sm font-black text-blue-700 shadow-sm transition hover:bg-blue-100 disabled:opacity-70"
                >
                    <FileText size={17} />
                    {openLabel}
                </button>
                <button
                    type="button"
                    onClick={() => setScanning(true)}
                    className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#0D6EFD] px-5 text-sm font-black text-white shadow-sm transition hover:bg-blue-700"
                >
                    <Camera size={17} />
                    Scan with camera
                </button>
            </form>
            <InputError message={refusal} className="mt-2 font-semibold" />
            {children}

            <CameraScanDialog
                open={scanning}
                onClose={() => setScanning(false)}
                onScanned={(scanned) => {
                    setScanning(false);
                    open(scanned);
                }}
            />
        </section>
    );
}
