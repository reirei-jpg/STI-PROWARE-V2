import { router, usePage } from '@inertiajs/react';
import {
    ArrowRight,
    Camera,
    FileText,
    QrCode,
    ScanLine,
    Search,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';
import OrderController from '@/actions/App/Http/Controllers/OrderController';
import CameraScanDialog from '@/components/camera-scan-dialog';
import InputError from '@/components/input-error';
import { LINE_BUTTON, SOLID_BUTTON } from '@/components/new-look';
import { cn } from '@/lib/utils';

/**
 * Open a buyer's slip: Scan with camera (the computer's webcam reads the QR
 * on the buyer's phone or paper), a USB scanner (it types the code and
 * presses Enter by itself), or type the order number ("PW-0042"), the
 * preorder slip number ("PR-0007") or, for the Specialist, the OR# on the
 * official receipt (6 Dec 2026). The box is ready for a USB scanner as soon
 * as the page opens. Compact: one row, the box and its buttons only, no
 * title (the Specialist's Orders pages; the user found the title useless).
 * No coloured edge (the user finds it weird, 6 Dec 2026). The Orders list
 * gives its own value and onOpen, so the one box also searches the list.
 * Wide: one tall white bar with a navy line across the cashier's Dashboard
 * and Record Payment (11 Dec 2026, the user's approved picture); its open
 * button is there once something is typed.
 */
export default function SlipScanBox({
    initialCode = '',
    className,
    openUrl = OrderController.slip().url,
    placeholder = 'Scan a slip or type an order # or OR#',
    title = 'Find a slip or OR#',
    description = "Scan the QR on the buyer's slip, or type the order number (PW-0042), the preorder slip number (PR-0007) or the OR# on the official receipt.",
    openLabel = 'Open slip',
    compact = false,
    wide = false,
    openIcon: OpenIcon = FileText,
    value,
    onValueChange,
    onOpen,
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
    /** One row, without the title and the description. */
    compact?: boolean;
    /** The tall bar across the cashier's pages. */
    wide?: boolean;
    openIcon?: LucideIcon;
    /** The typed text, when the page keeps it (e.g. to search a list as it is typed). */
    value?: string;
    onValueChange?: (value: string) => void;
    /** What Enter, the open button and the camera do instead of opening openUrl. */
    onOpen?: (code: string) => void;
    /** A line under the box, e.g. "Found by OR# 0012345". */
    children?: ReactNode;
}) {
    const [typed, setTyped] = useState(initialCode);
    const code = value ?? typed;
    const setCode = onValueChange ?? setTyped;
    const [scanning, setScanning] = useState(false);
    // The server's reason when it refuses the code (e.g. a scanned QR that is too long).
    const refusal = usePage().props.errors?.code;

    const open = (value: string) => {
        if (value.trim() === '') {
            return;
        }

        if (onOpen) {
            onOpen(value.trim());
        } else {
            router.get(openUrl, { code: value.trim() });
        }
    };

    const camera = (
        <CameraScanDialog
            open={scanning}
            onClose={() => setScanning(false)}
            onScanned={(scanned) => {
                setScanning(false);
                open(scanned);
            }}
        />
    );

    if (wide) {
        return (
            <div className={className}>
                <form
                    onSubmit={(event) => {
                        event.preventDefault();
                        open(code);
                    }}
                    className="flex h-17 items-center gap-2 rounded-[22px] border-[1.5px] border-[#16397f] bg-white pr-3 pl-5.5 shadow-[0_8px_20px_-12px_rgba(11,31,77,0.45)] transition focus-within:ring-4 focus-within:ring-blue-100"
                >
                    <label className="flex h-11 min-w-0 flex-1 cursor-text items-center gap-3.5">
                        <ScanLine
                            size={26}
                            className="shrink-0 text-[#16397f]"
                        />
                        <input
                            value={code}
                            onChange={(event) => setCode(event.target.value)}
                            // Ready for the scanner without a click.
                            autoFocus
                            maxLength={120}
                            placeholder={placeholder}
                            className="w-full min-w-0 bg-transparent text-[17px] font-medium text-ellipsis text-slate-950 outline-none placeholder:font-normal placeholder:text-slate-500"
                            aria-label={title}
                        />
                    </label>
                    {code.trim() !== '' && (
                        <button
                            type="submit"
                            data-test="open-slip"
                            className={cn(
                                SOLID_BUTTON,
                                'h-11 shrink-0 rounded-[14px] px-5 text-[15px]',
                            )}
                        >
                            {openLabel}
                            <ArrowRight size={17} />
                        </button>
                    )}
                    {/* Dark until something is typed: then Open is the main button. */}
                    <button
                        type="button"
                        onClick={() => setScanning(true)}
                        title="Scan with camera"
                        className={cn(
                            code.trim() === '' ? SOLID_BUTTON : LINE_BUTTON,
                            'h-11 shrink-0 rounded-[14px] px-3.5 text-[15px] sm:px-5',
                        )}
                    >
                        <Camera size={18} />
                        <span className="sr-only sm:not-sr-only">
                            Scan with camera
                        </span>
                    </button>
                </form>
                {refusal && (
                    <p
                        role="alert"
                        className="mt-2 w-fit rounded-xl bg-red-50 px-3.5 py-1.5 text-sm font-medium text-red-700"
                    >
                        {refusal}
                    </p>
                )}
                {children}
                {camera}
            </div>
        );
    }

    return (
        <section
            className={cn(
                'border border-slate-200 bg-white shadow-sm',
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
                    <OpenIcon size={17} />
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

            {camera}
        </section>
    );
}
