import type { ReactNode } from 'react';
import { formatPeso } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { IssuanceSlipData } from '@/types';

/** V1's colors: amber waiting, blue in progress, green good news, red cancelled. */
export type SlipTone = 'amber' | 'blue' | 'green' | 'red';

const TAG_TONES: Record<SlipTone, string> = {
    amber: 'bg-amber-100 text-amber-800',
    blue: 'bg-blue-100 text-blue-800',
    green: 'bg-emerald-100 text-emerald-800',
    red: 'bg-red-100 text-red-800',
};

const NOTE_TONES: Record<SlipTone, string> = {
    amber: 'text-amber-800',
    blue: 'text-blue-800',
    green: 'text-emerald-700',
    red: 'text-red-700',
};

/**
 * The buyer's slip or receipt on screen (design B): a navy top with its
 * name, number and status, the QR beside the buyer's details, the items,
 * the total, and a bottom row with a short note and the buttons. Printing
 * still gives STI's paper form.
 */
export default function SlipCard({
    heading,
    number,
    status,
    tone,
    qrSvg,
    qrNote,
    details,
    items,
    totalCentavos,
    note,
    actions,
}: {
    /** "ISSUANCE SLIP", "PREORDER SLIP", "PAYMENT RECEIPT". */
    heading: string;
    number: string;
    status: string;
    tone: SlipTone;
    /** The QR as an SVG picture, drawn by the server. */
    qrSvg?: string | null;
    qrNote?: string;
    /** Label and value pairs beside the QR; none hides that part. */
    details?: [string, ReactNode][];
    items: IssuanceSlipData['items'];
    totalCentavos: number;
    note: ReactNode;
    actions: ReactNode;
}) {
    const hasTop = Boolean(qrSvg) || (details?.length ?? 0) > 0;

    return (
        <article className="mx-auto max-w-2xl overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-[0_10px_30px_rgba(15,42,99,0.10)] [print-color-adjust:exact]">
            <header className="flex flex-wrap items-center justify-between gap-3 bg-gradient-to-br from-[#16397f] to-[#0f2a63] px-6 py-5 text-white sm:px-7">
                <div>
                    <p className="text-[11px] font-extrabold tracking-[0.14em] text-white/75">
                        STI COLLEGE-ORMOC, INC.
                    </p>
                    <p className="text-xl font-black tracking-wide">
                        {heading}
                    </p>
                </div>
                <div className="text-right">
                    <p className="text-lg font-black text-[#FFD400]">
                        {number}
                    </p>
                    <span
                        className={cn(
                            'mt-1 inline-block rounded-full px-3 py-1 text-xs font-black',
                            TAG_TONES[tone],
                        )}
                    >
                        {status}
                    </span>
                </div>
            </header>

            {hasTop && (
                <div className="flex flex-wrap items-center gap-6 border-b border-dashed border-slate-300 px-6 py-5 sm:px-7">
                    {qrSvg && (
                        <figure className="w-28 text-center">
                            <div
                                className="aspect-square w-full [&_svg]:h-full [&_svg]:w-full"
                                // The QR is drawn by the server from the slip code.
                                dangerouslySetInnerHTML={{ __html: qrSvg }}
                            />
                            {qrNote && (
                                <figcaption className="mt-1 text-[11px] leading-tight text-slate-500">
                                    {qrNote}
                                </figcaption>
                            )}
                        </figure>
                    )}
                    {details && details.length > 0 && (
                        <dl className="grid flex-1 grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
                            {details.map(([label, value]) => (
                                <div key={label} className="contents">
                                    <dt className="text-slate-500">{label}</dt>
                                    <dd className="font-extrabold text-slate-900">
                                        {value}
                                    </dd>
                                </div>
                            ))}
                        </dl>
                    )}
                </div>
            )}

            <div className="overflow-x-auto px-6 pt-2 sm:px-7">
                <table className="w-full min-w-[420px] border-collapse text-sm">
                    <thead>
                        <tr className="text-[11px] tracking-wider text-slate-500">
                            <th className="py-2.5 text-left font-bold">ITEM</th>
                            <th className="w-14 font-bold">QTY</th>
                            <th className="w-28 text-right font-bold">
                                UNIT PRICE
                            </th>
                            <th className="w-28 text-right font-bold">
                                AMOUNT
                            </th>
                        </tr>
                    </thead>
                    <tbody>
                        {items.map((line, index) => (
                            <tr
                                key={index}
                                className="border-t border-slate-100"
                            >
                                <td className="py-3 font-extrabold text-slate-900">
                                    {line.item}
                                    {(line.short ?? 0) > 0 && (
                                        <span className="block text-xs font-bold text-red-700">
                                            {line.short} short: sold to buyers
                                            who paid first
                                        </span>
                                    )}
                                </td>
                                <td className="text-center text-slate-600">
                                    {line.quantity - (line.short ?? 0)}
                                </td>
                                <td className="text-right text-slate-600">
                                    {formatPeso(line.unit_price_centavos)}
                                </td>
                                <td className="text-right font-black text-slate-900">
                                    {formatPeso(line.amount_centavos)}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

            <div className="mx-6 mt-1 flex items-center justify-between border-t-2 border-slate-900 py-4 sm:mx-7">
                <span className="font-black text-slate-900">Total</span>
                <span className="text-2xl font-black text-slate-900">
                    {formatPeso(totalCentavos)}
                </span>
            </div>

            <footer className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 px-6 py-4 sm:px-7">
                <div className="max-w-sm text-[13px] leading-5">{note}</div>
                <div className="flex flex-wrap gap-2">{actions}</div>
            </footer>
        </article>
    );
}

/** The short line at the bottom of a slip, in the status color. */
export function SlipNote({
    tone,
    children,
}: {
    tone: SlipTone;
    children: ReactNode;
}) {
    return <p className={cn('font-bold', NOTE_TONES[tone])}>{children}</p>;
}

/** A plain white button look for the slip's bottom row. */
export const SLIP_BUTTON =
    'inline-flex items-center gap-2 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-black text-slate-700 shadow-sm transition hover:bg-slate-100 active:scale-[0.98]';

/** The blue Print button look. */
export const SLIP_PRINT_BUTTON =
    'inline-flex items-center gap-2 whitespace-nowrap rounded-xl bg-[#0D6EFD] px-4 py-2.5 text-sm font-black text-white shadow-sm transition hover:bg-blue-700 active:scale-[0.98]';
