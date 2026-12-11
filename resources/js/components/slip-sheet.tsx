import type { ReactNode } from 'react';
import BuyerCircle from '@/components/buyer-circle';
import { BOX, StatusTag } from '@/components/new-look';
import type { StatusTone } from '@/components/new-look';
import StaffTag from '@/components/staff-tag';
import { formatPeso } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { IssuanceSlipData } from '@/types';

/**
 * A scanned slip on the screen, the same for the cashier (Record Payment)
 * and the Specialist (Issuance Slip): its name, status and number on top,
 * the buyer, the items and the total on the left, and on the right what to
 * do with it (children): take the payment, or release the items.
 */
export default function SlipSheet({
    heading,
    number,
    status,
    slip,
    buyerNote,
    facts,
    total,
    shortNote,
    noItems,
    moreRows,
    below,
    sideClassName,
    testId,
    children,
}: {
    /** "ISSUANCE SLIP", "PREORDER SLIP" or "PAYMENT RECEIPT". */
    heading: string;
    number: string | null;
    status?: { label: string; tone: StatusTone };
    slip: Pick<
        IssuanceSlipData,
        'student_name' | 'student_id' | 'section' | 'is_staff' | 'items'
    >;
    /** Under the buyer's name when there is no ID or section. */
    buyerNote: string;
    /** SlipFacts: when it was placed, how many pieces. */
    facts: ReactNode;
    total: number;
    /** What is said of pieces that had sold out before payment. */
    shortNote: (short: number) => string;
    /** Said when the slip has no items left. */
    noItems: string;
    /** More rows under the items, e.g. what is not charged. */
    moreRows?: ReactNode;
    /** Under the table, e.g. a warning. */
    below?: ReactNode;
    sideClassName?: string;
    testId: string;
    children: ReactNode;
}) {
    return (
        <section data-test={testId} className={cn(BOX, 'overflow-hidden')}>
            <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-slate-200 bg-slate-50 px-5.5 py-3.25">
                <div>
                    <p className="text-[13px] text-slate-500">
                        STI COLLEGE-ORMOC, INC.
                    </p>
                    <h2
                        data-test="slip-heading"
                        className="text-base leading-6 font-semibold"
                    >
                        {heading}
                    </h2>
                </div>
                <div className="flex items-center gap-3">
                    {status && (
                        <StatusTag tone={status.tone} testId="slip-status">
                            {status.label}
                        </StatusTag>
                    )}
                    <span className="text-[22px] leading-8 font-bold tracking-tight whitespace-nowrap text-[#0b1f4d]">
                        {number}
                    </span>
                </div>
            </header>

            <div className="grid lg:min-h-101 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
                <div className="flex min-w-0 flex-col px-5.5 py-4.5">
                    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
                        <div className="flex min-w-0 items-center gap-2.75">
                            <BuyerCircle name={slip.student_name} />
                            <div className="min-w-0">
                                <p className="flex flex-wrap items-center gap-1.5 text-sm font-semibold">
                                    {slip.student_name}
                                    {slip.is_staff && <StaffTag />}
                                </p>
                                <p className="text-[13px] text-slate-500">
                                    {[slip.student_id, slip.section]
                                        .filter(Boolean)
                                        .join(' · ') || buyerNote}
                                </p>
                            </div>
                        </div>
                        <dl className="flex flex-wrap gap-x-7.5 gap-y-2">
                            {facts}
                        </dl>
                    </div>

                    <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200">
                        <table className="w-full min-w-105 text-sm tabular-nums [&_td]:px-4.5 [&_th]:px-4.5">
                            <thead>
                                <tr className="bg-slate-50 text-[13px] text-slate-500 [&>th]:py-2.25 [&>th]:font-medium [&>th]:whitespace-nowrap">
                                    <th className="text-left">Item</th>
                                    <th className="text-right">Qty</th>
                                    <th className="text-right">Unit price</th>
                                    <th className="text-right">Amount</th>
                                </tr>
                            </thead>
                            <tbody>
                                {slip.items.length === 0 && (
                                    <tr className="border-t border-slate-200">
                                        <td
                                            colSpan={4}
                                            className="py-3 text-slate-500"
                                        >
                                            {noItems}
                                        </td>
                                    </tr>
                                )}
                                {slip.items.map((line, index) => (
                                    <tr
                                        key={`${line.item}-${index}`}
                                        className="border-t border-slate-200"
                                    >
                                        <td className="py-2.25 font-semibold">
                                            {line.item}
                                            {(line.short ?? 0) > 0 && (
                                                <span
                                                    data-test="line-not-charged"
                                                    className="block text-[13px] font-medium text-amber-700"
                                                >
                                                    {shortNote(line.short ?? 0)}
                                                </span>
                                            )}
                                        </td>
                                        <td className="text-right">
                                            {line.quantity - (line.short ?? 0)}
                                        </td>
                                        <td className="text-right whitespace-nowrap">
                                            {formatPeso(
                                                line.unit_price_centavos,
                                            )}
                                        </td>
                                        <td className="text-right font-semibold whitespace-nowrap">
                                            {formatPeso(line.amount_centavos)}
                                        </td>
                                    </tr>
                                ))}
                                {moreRows}
                            </tbody>
                        </table>
                    </div>

                    {below}

                    <div className="mt-auto pt-4">
                        <div className="flex items-center justify-between gap-4">
                            <span className="text-[15px] font-semibold">
                                Total
                            </span>
                            <span
                                data-test="slip-total"
                                className="text-[22px] font-bold whitespace-nowrap tabular-nums"
                            >
                                {formatPeso(total)}
                            </span>
                        </div>
                    </div>
                </div>

                <div
                    className={cn(
                        'flex min-w-0 flex-col border-t border-slate-200 px-5.5 lg:border-t-0 lg:border-l',
                        sideClassName ?? 'gap-3 py-4.5',
                    )}
                >
                    {children}
                </div>
            </div>
        </section>
    );
}

/** A short fact about the slip, e.g. Placed, Nov 24, 2026. */
export function SlipFact({
    label,
    tone,
    children,
}: {
    label: string;
    tone?: string;
    children: ReactNode;
}) {
    return (
        <div>
            <dt className="text-[13px] text-slate-500">{label}</dt>
            <dd className={cn('text-sm font-semibold', tone)}>{children}</dd>
        </div>
    );
}

/** One line on the right side, e.g. Method, Cash. */
export function SlipRow({
    label,
    children,
}: {
    label: string;
    children: ReactNode;
}) {
    return (
        <div className="flex min-h-10 items-center justify-between gap-4 border-t border-slate-200 py-1.5">
            <dt className="text-slate-500">{label}</dt>
            <dd className="text-right font-semibold tabular-nums">
                {children}
            </dd>
        </div>
    );
}
