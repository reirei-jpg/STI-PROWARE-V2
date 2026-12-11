import { router, usePage } from '@inertiajs/react';
import { ArrowRight, Camera, LoaderCircle, ScanLine, X } from 'lucide-react';
import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import OrderController from '@/actions/App/Http/Controllers/OrderController';
import CameraScanDialog from '@/components/camera-scan-dialog';
import { LINE_BUTTON, SOLID_BUTTON } from '@/components/new-look';
import { cn } from '@/lib/utils';

/**
 * Open a buyer's slip: Scan with camera (the computer's webcam reads the QR
 * on the buyer's phone or paper), a USB scanner (it types the code and
 * presses Enter by itself), or type the order number ("PW-0042"), the
 * preorder slip number ("PR-0007") or, for the Specialist, the OR# on the
 * official receipt (6 Dec 2026). The box is ready for a USB scanner as soon
 * as the page opens. One tall white bar with a navy line (11 Dec 2026, the
 * user's approved picture) on the cashier's Dashboard and Record Payment and
 * on the Specialist's Orders and slip pages; its Open button is there once
 * something new is typed. The Orders list gives its own value and onOpen, so
 * the one box also searches the list as it is typed.
 */
export default function SlipScanBox({
    initialCode = '',
    className,
    openUrl = OrderController.slip().url,
    placeholder = 'Scan a slip or type an order # or OR#',
    title = 'Find a slip or OR#',
    openLabel = 'Open',
    clearable = false,
    loading = false,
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
    /** What the box is for, read out by screen readers. */
    title?: string;
    /** The open button, or null for none (the Orders list searches as it is typed). */
    openLabel?: string | null;
    /** An X clears what is typed. */
    clearable?: boolean;
    /** The list searched is being loaded: the icon turns. */
    loading?: boolean;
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
    const input = useRef<HTMLInputElement>(null);
    // The slip already open has no Open button; another number typed has.
    const canOpen =
        openLabel !== null &&
        code.trim() !== '' &&
        code.trim() !== initialCode.trim();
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
                    {loading ? (
                        <LoaderCircle
                            size={26}
                            className="shrink-0 animate-spin text-[#16397f]"
                        />
                    ) : (
                        <ScanLine
                            size={26}
                            className="shrink-0 text-[#16397f]"
                        />
                    )}
                    <input
                        ref={input}
                        value={code}
                        onChange={(event) => setCode(event.target.value)}
                        // Ready for the scanner without a click. The number of
                        // the slip already open is selected, so the next scan
                        // replaces it instead of being added to it.
                        autoFocus
                        onFocus={(event) =>
                            initialCode !== '' && event.target.select()
                        }
                        maxLength={120}
                        placeholder={placeholder}
                        className="w-full min-w-0 bg-transparent text-[17px] font-medium text-ellipsis text-slate-950 outline-none placeholder:font-normal placeholder:text-slate-500"
                        aria-label={title}
                    />
                </label>
                {clearable && code !== '' && (
                    <button
                        type="button"
                        title="Clear"
                        aria-label="Clear"
                        data-test="clear-typed"
                        onClick={() => {
                            setCode('');
                            input.current?.focus();
                        }}
                        className="flex size-9 shrink-0 items-center justify-center rounded-full text-slate-500 transition outline-none hover:bg-slate-100 hover:text-slate-950 focus-visible:ring-2 focus-visible:ring-slate-400 active:scale-95"
                    >
                        <X size={20} />
                    </button>
                )}
                {canOpen && (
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
                        canOpen ? LINE_BUTTON : SOLID_BUTTON,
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
            <CameraScanDialog
                open={scanning}
                onClose={() => setScanning(false)}
                onScanned={(scanned) => {
                    setScanning(false);
                    open(scanned);
                }}
            />
        </div>
    );
}
