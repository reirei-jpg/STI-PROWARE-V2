import { Link } from '@inertiajs/react';
import type { InertiaLinkProps } from '@inertiajs/react';
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type StatusCardTone =
    | 'blue'
    | 'amber'
    | 'emerald'
    | 'red'
    | 'orange'
    | 'slate';

/** The label and icon in the card's color; tinted in it when chosen. */
const tones: Record<
    StatusCardTone,
    { text: string; iconBox: string; chosen: string }
> = {
    blue: {
        text: 'text-blue-700',
        iconBox: 'bg-blue-100',
        chosen: 'border-blue-500 bg-blue-50 ring-2 ring-blue-100 hover:bg-blue-50',
    },
    amber: {
        text: 'text-amber-700',
        iconBox: 'bg-amber-100',
        chosen: 'border-amber-500 bg-amber-50 ring-2 ring-amber-100 hover:bg-amber-50',
    },
    emerald: {
        text: 'text-emerald-700',
        iconBox: 'bg-emerald-100',
        chosen: 'border-emerald-500 bg-emerald-50 ring-2 ring-emerald-100 hover:bg-emerald-50',
    },
    red: {
        text: 'text-red-700',
        iconBox: 'bg-red-100',
        chosen: 'border-red-500 bg-red-50 ring-2 ring-red-100 hover:bg-red-50',
    },
    orange: {
        text: 'text-orange-700',
        iconBox: 'bg-orange-100',
        chosen: 'border-orange-500 bg-orange-50 ring-2 ring-orange-100 hover:bg-orange-50',
    },
    slate: {
        text: 'text-slate-600',
        iconBox: 'bg-slate-200',
        chosen: 'border-slate-400 bg-slate-100 ring-2 ring-slate-200 hover:bg-slate-100',
    },
};

/**
 * A small card with a number, in the look of the Orders cards (7 Dec 2026):
 * its label and icon in its own color, tinted in it when chosen. With
 * onClick it is a button (a filter); with href it opens a page; without
 * either, it only shows the number.
 */
export default function StatusCard({
    label,
    value,
    note,
    icon: Icon,
    tone,
    active = false,
    title,
    onClick,
    href,
}: {
    label: string;
    value: ReactNode;
    /** A short line under the number, e.g. "360 entries". */
    note?: ReactNode;
    icon: LucideIcon;
    tone: StatusCardTone;
    active?: boolean;
    title?: string;
    onClick?: () => void;
    href?: NonNullable<InertiaLinkProps['href']>;
}) {
    const colors = tones[tone];
    const classes = cn(
        'flex items-center justify-between gap-2 rounded-2xl border bg-white px-4 py-3 text-left shadow-sm',
        (onClick || href) && 'transition hover:bg-slate-50',
        active ? colors.chosen : 'border-slate-200',
    );

    const content = (
        <>
            <span className="flex min-w-0 flex-col">
                <span
                    className={cn(
                        'text-xs font-black tracking-wide uppercase',
                        colors.text,
                    )}
                >
                    {label}
                </span>
                <span className="mt-0.5 text-xl font-black tracking-tight whitespace-nowrap text-slate-900">
                    {value}
                </span>
                {note && (
                    <span className="text-xs font-bold text-slate-500">
                        {note}
                    </span>
                )}
            </span>
            <span
                className={cn(
                    'flex size-10 shrink-0 items-center justify-center rounded-xl',
                    colors.iconBox,
                    colors.text,
                )}
            >
                <Icon size={20} />
            </span>
        </>
    );

    if (href) {
        return (
            <Link href={href} title={title} className={classes}>
                {content}
            </Link>
        );
    }

    return onClick ? (
        <button
            type="button"
            onClick={onClick}
            aria-pressed={active}
            title={title}
            className={classes}
        >
            {content}
        </button>
    ) : (
        <div title={title} className={classes}>
            {content}
        </div>
    );
}
