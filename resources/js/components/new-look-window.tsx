import { CircleAlert, LoaderCircle, RotateCw, X } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { LINE_BUTTON } from '@/components/new-look';
import {
    DialogClose,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

/*
 * The parts of a pop-up window in the new look (11 Dec 2026): its frame, its
 * top, what it shows while loading or when loading failed, and its table.
 */

/** The frame of a window; its width is added where it is used. */
export const WINDOW =
    'flex max-h-[94vh] flex-col gap-0 overflow-hidden rounded-[22px] border-slate-200 p-0 [&>button:last-child]:hidden';

/** The top: an icon in a grey square, the title, a line under it and the X. */
export function WindowTop({
    icon: Icon,
    title,
    detail,
}: {
    icon: LucideIcon;
    title: ReactNode;
    detail: ReactNode;
}) {
    return (
        <header className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4.5">
            <div className="flex min-w-0 items-start gap-3">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-slate-100">
                    <Icon size={21} />
                </span>
                <div className="min-w-0">
                    <DialogTitle className="text-lg font-semibold break-words">
                        {title}
                    </DialogTitle>
                    <DialogDescription className="text-sm text-slate-500">
                        {detail}
                    </DialogDescription>
                </div>
            </div>
            <DialogClose className="flex size-10 shrink-0 items-center justify-center rounded-xl text-slate-400 transition hover:bg-slate-100 hover:text-slate-700">
                <X size={20} />
                <span className="sr-only">Close</span>
            </DialogClose>
        </header>
    );
}

export function WindowLoading({ text }: { text: string }) {
    return (
        <div
            role="status"
            className="flex items-center justify-center gap-2 px-6 py-16 text-sm text-slate-500"
        >
            <LoaderCircle size={18} className="animate-spin" />
            {text}
        </div>
    );
}

/** What was asked for could not be loaded: say so, with Try again. */
export function WindowFailed({
    title,
    onRetry,
}: {
    title: string;
    onRetry: () => void;
}) {
    return (
        <div role="alert" className="px-6 py-14 text-center">
            <CircleAlert size={32} className="mx-auto text-red-500" />
            <p className="mt-3 text-base font-semibold">{title}</p>
            <p className="mt-1 text-sm text-slate-500">
                Check the connection, then try again.
            </p>
            <button
                type="button"
                data-test="try-again"
                onClick={onRetry}
                className={cn(LINE_BUTTON, 'mt-4 h-9 px-3.75 text-sm')}
            >
                <RotateCw size={15} />
                Try again
            </button>
        </div>
    );
}

/** A table in a window, in its own box with round corners. */
export function WindowTable({
    headings,
    className,
    children,
}: {
    headings: ReactNode;
    /** e.g. its least width, when it has many columns. */
    className?: string;
    children: ReactNode;
}) {
    return (
        <div className="overflow-x-auto rounded-[14px] border border-slate-200">
            <table
                className={cn(
                    'w-full min-w-130 text-sm tabular-nums',
                    className,
                )}
            >
                <thead className="bg-slate-50">
                    <tr className="text-left text-[13px] text-slate-500 [&>th]:px-3.5 [&>th]:py-2.25 [&>th]:font-medium [&>th]:whitespace-nowrap">
                        {headings}
                    </tr>
                </thead>
                <tbody>{children}</tbody>
            </table>
        </div>
    );
}

/** A group's heading row in a table, e.g. "Grade 12 (Senior High)". */
export function GroupRow({ name, colSpan }: { name: string; colSpan: number }) {
    return (
        <tr className="border-t border-slate-200 bg-slate-100">
            <td
                colSpan={colSpan}
                className="px-3.5 py-2 text-sm font-semibold text-[#0b1f4d]"
            >
                {name}
            </td>
        </tr>
    );
}
