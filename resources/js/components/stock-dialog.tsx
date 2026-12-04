import type { LucideIcon } from 'lucide-react';
import { LoaderCircle, X } from 'lucide-react';
import type { ReactNode } from 'react';
import {
    DialogClose,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { formatUnits } from '@/lib/units';
import type { StockProductRow } from '@/types';

/**
 * The pop-ups of Stock In (1 Dec 2026): Stock Adjustments' View and Edit
 * and Stock History's View History share one look: the same width, header,
 * tables and footer.
 */
export const stockDialogClassName =
    'flex max-h-[92vh] flex-col gap-0 overflow-hidden rounded-3xl border-slate-200 p-0 sm:max-w-4xl [&>button:last-child]:hidden';

export const secondaryButtonClassName =
    'inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-black text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50';

export const primaryButtonClassName =
    'inline-flex items-center gap-2 rounded-xl bg-[#0D6EFD] px-4 py-2.5 text-sm font-black text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60';

/**
 * The top: the pop-up's name above the product's (e.g. "Stock History" ·
 * "STI Department Shirt"), its item code, pieces on hand and variants, and
 * the close button.
 */
export function StockDialogHeader({
    icon,
    label,
    product,
}: {
    icon: LucideIcon;
    label: string;
    product: StockProductRow;
}) {
    return (
        <StockDialogTop
            icon={icon}
            label={label}
            title={product.name}
            subtitle={
                <>
                    {product.item_code && (
                        <span className="font-mono font-bold text-blue-700">
                            {product.item_code}
                            {' · '}
                        </span>
                    )}
                    {formatUnits(product.stock, 'Piece')} on hand ·{' '}
                    {product.variants_count}{' '}
                    {product.variants_count === 1 ? 'variant' : 'variants'}
                </>
            }
        />
    );
}

/**
 * The same top for any Stock In pop-up: icon, small label, title (with an
 * optional badge beside it, e.g. the order's status), line under it, close.
 */
export function StockDialogTop({
    icon: Icon,
    label,
    title,
    badge,
    subtitle,
}: {
    icon: LucideIcon;
    label: string;
    title: string;
    badge?: ReactNode;
    subtitle: ReactNode;
}) {
    return (
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-6 py-4">
            <div className="flex items-start gap-4">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-blue-50 text-blue-600">
                    <Icon size={22} />
                </span>
                <div className="min-w-0">
                    <p className="text-xs font-black tracking-wide text-blue-600 uppercase">
                        {label}
                    </p>
                    <div className="flex flex-wrap items-center gap-2.5">
                        <DialogTitle className="text-xl font-black text-slate-900">
                            {title}
                        </DialogTitle>
                        {badge}
                    </div>
                    <DialogDescription className="mt-0.5 text-sm text-slate-500">
                        {subtitle}
                    </DialogDescription>
                </div>
            </div>
            <DialogClose className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-400 transition hover:bg-slate-100 hover:text-slate-700">
                <X size={20} />
                <span className="sr-only">Close</span>
            </DialogClose>
        </div>
    );
}

export function StockDialogLoading({ text }: { text: string }) {
    return (
        <div className="flex items-center justify-center gap-2 px-6 py-16 text-sm font-bold text-slate-500">
            <LoaderCircle size={18} className="animate-spin" />
            {text}
        </div>
    );
}

/** The bottom: a short line on the left, the buttons on the right. */
export function StockDialogFooter({
    info,
    children,
}: {
    info: ReactNode;
    children: ReactNode;
}) {
    return (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/60 px-6 py-3">
            <p className="text-sm font-bold text-slate-500">{info}</p>
            <div className="flex gap-2">{children}</div>
        </div>
    );
}
