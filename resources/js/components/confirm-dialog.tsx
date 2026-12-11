import { LoaderCircle, X } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { LINE_BUTTON, SOLID_BUTTON } from '@/components/new-look';
import {
    Dialog,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

/**
 * An "Are you sure?" step in PROWARE's own popup (instead of the browser's
 * plain box), e.g. before telling a student the order is ready or lifting
 * a student's pause. The step runs only when confirmed.
 */
export default function ConfirmDialog({
    open,
    title,
    description,
    confirmLabel,
    confirmIcon: ConfirmIcon,
    cancelLabel,
    tone = 'blue',
    busy = false,
    newLook = false,
    children,
    onConfirm,
    onClose,
}: {
    open: boolean;
    title: string;
    description: ReactNode;
    confirmLabel: string;
    /** New look only: the icon of the main button. */
    confirmIcon?: LucideIcon;
    cancelLabel: string;
    /** Dark is the main button of the new look. */
    tone?: 'blue' | 'red' | 'green' | 'dark';
    busy?: boolean;
    /** The window in the new look; its main button is dark, or red. */
    newLook?: boolean;
    /** New look only: what is asked about, e.g. a list, above the description. */
    children?: ReactNode;
    onConfirm: () => void;
    onClose: () => void;
}) {
    if (newLook) {
        return (
            <Dialog open={open} onOpenChange={(isOpen) => !isOpen && onClose()}>
                <DialogContent className="gap-0 overflow-hidden rounded-[22px] border-slate-200 p-0 sm:max-w-[460px] [&>button:last-child]:hidden">
                    <div className="px-6 pt-4.5 pb-4">
                        <div className="flex items-start justify-between gap-3">
                            <DialogTitle className="text-lg leading-6.5 font-semibold">
                                {title}
                            </DialogTitle>
                            <DialogClose className="-mt-1.5 -mr-2 flex size-9 shrink-0 items-center justify-center rounded-xl text-slate-400 transition hover:bg-slate-100 hover:text-slate-700">
                                <X size={20} />
                                <span className="sr-only">Close</span>
                            </DialogClose>
                        </div>
                        {children}
                        <DialogDescription className="mt-2 text-sm leading-5.5 text-slate-500">
                            {description}
                        </DialogDescription>
                    </div>
                    <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 px-6 py-3.5">
                        <DialogClose
                            className={cn(LINE_BUTTON, 'h-9.5 px-4 text-sm')}
                        >
                            {cancelLabel}
                        </DialogClose>
                        <button
                            type="button"
                            onClick={onConfirm}
                            disabled={busy}
                            className={cn(
                                SOLID_BUTTON,
                                'h-9.5 px-4 text-sm disabled:pointer-events-none disabled:opacity-40',
                                tone === 'red' &&
                                    'border-red-600 bg-red-600 hover:border-red-700 hover:bg-red-700',
                            )}
                        >
                            {busy ? (
                                <LoaderCircle
                                    size={16}
                                    className="animate-spin"
                                />
                            ) : (
                                ConfirmIcon && <ConfirmIcon size={16} />
                            )}
                            {confirmLabel}
                        </button>
                    </div>
                </DialogContent>
            </Dialog>
        );
    }

    return (
        <Dialog open={open} onOpenChange={(isOpen) => !isOpen && onClose()}>
            <DialogContent className="gap-0 overflow-hidden rounded-3xl border-slate-200 p-0 sm:max-w-md [&>button:last-child]:hidden">
                <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-6 py-5">
                    <div>
                        <DialogTitle className="text-lg font-black text-slate-900">
                            {title}
                        </DialogTitle>
                        <DialogDescription className="mt-1 text-sm leading-6 text-slate-500">
                            {description}
                        </DialogDescription>
                    </div>
                    <DialogClose className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-400 transition hover:bg-slate-100 hover:text-slate-700">
                        <X size={20} />
                        <span className="sr-only">Close</span>
                    </DialogClose>
                </div>
                <div className="flex justify-end gap-3 px-6 py-4">
                    <DialogClose className="rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-black text-slate-700 transition hover:bg-slate-50">
                        {cancelLabel}
                    </DialogClose>
                    <button
                        type="button"
                        onClick={onConfirm}
                        disabled={busy}
                        className={cn(
                            'inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-black text-white transition disabled:opacity-60',
                            tone === 'red' && 'bg-red-600 hover:bg-red-700',
                            tone === 'green' &&
                                'bg-emerald-600 hover:bg-emerald-700',
                            tone === 'blue' && 'bg-[#0D6EFD] hover:bg-blue-700',
                            tone === 'dark' &&
                                'bg-slate-900 hover:bg-slate-700',
                        )}
                    >
                        {busy && (
                            <LoaderCircle size={17} className="animate-spin" />
                        )}
                        {confirmLabel}
                    </button>
                </div>
            </DialogContent>
        </Dialog>
    );
}
