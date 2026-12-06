import { Head } from '@inertiajs/react';
import { Printer, X } from 'lucide-react';
import { useEffect } from 'react';
import type { ReactNode } from 'react';
import { formatDateTime, formatPeso, receiptCount } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { PaymentRow, PaymentTotals } from '@/types';

/**
 * The daily collection report, for paper (new look 6 Dec 2026, from the
 * approved picture): the STI logo and school, a blue title band with the
 * day, four totals (Cash, GCash, Total Collected, Voided) in the website's
 * colours, the day's payments (the earliest first) with a Total row, the
 * voided ones apart (not counted), and Prepared by / Checked by at the
 * bottom of the page. It opens in its own tab and asks to print at once.
 */
export default function DailyCollectionReport({
    date,
    totals,
    receipts,
    voided,
    preparedBy,
}: {
    date: string;
    totals: PaymentTotals;
    receipts: PaymentRow[];
    voided: PaymentRow[];
    preparedBy: string;
}) {
    useEffect(() => {
        window.print();
    }, []);

    const close = () => {
        window.close();
        window.history.back();
    };

    const day = new Intl.DateTimeFormat('en-PH', {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
        year: 'numeric',
    }).format(new Date(`${date}T00:00:00`));
    const printedAt = formatDateTime(new Date().toISOString());

    return (
        <>
            <Head title={`Daily Collection Report ${date}`} />

            <style>
                {
                    '@page { size: A4; margin: 12mm; } @media print { * { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }'
                }
            </style>

            <div className="min-h-screen bg-slate-200 px-4 py-6 print:bg-white print:p-0">
                <div className="mx-auto mb-3 flex max-w-[210mm] justify-end gap-2 print:hidden">
                    <button
                        type="button"
                        onClick={close}
                        className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-black text-slate-700 shadow-sm hover:bg-slate-50"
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

                <article className="mx-auto flex min-h-[297mm] max-w-[210mm] flex-col bg-white px-[12mm] py-[11mm] text-[13px] text-slate-900 shadow-lg print:min-h-[272mm] print:max-w-none print:p-0 print:shadow-none">
                    <header className="flex items-center gap-3.5">
                        <img
                            src="/images/sti-logo.png"
                            alt="STI"
                            className="size-14 object-contain"
                        />
                        <div>
                            <p className="text-[17px] font-black tracking-wide">
                                STI COLLEGE-ORMOC, INC.
                            </p>
                            <p className="text-xs font-semibold text-slate-600">
                                PROWARE Merchandise · Cashier
                            </p>
                        </div>
                        <div className="ml-auto text-right text-xs leading-relaxed text-slate-600">
                            <p>
                                Prepared by{' '}
                                <b className="text-slate-900">{preparedBy}</b>
                            </p>
                            <p>Printed {printedAt}</p>
                        </div>
                    </header>

                    <div className="mt-[18px] flex items-center justify-between rounded-[10px] bg-[#0b3fb5] px-[18px] py-3 text-white">
                        <h1 className="text-lg font-black tracking-[0.18em]">
                            DAILY COLLECTION REPORT
                        </h1>
                        <p className="text-sm font-extrabold">{day}</p>
                    </div>

                    <section className="mt-4 grid grid-cols-[1fr_1fr_1.2fr_1fr] gap-2.5">
                        <TotalBox
                            label="Cash"
                            tone="text-emerald-700"
                            value={formatPeso(totals.cash_centavos)}
                            detail={receiptCount(totals.cash_count)}
                        />
                        <TotalBox
                            label="GCash"
                            tone="text-blue-700"
                            value={formatPeso(totals.gcash_centavos)}
                            detail={receiptCount(totals.gcash_count)}
                        />
                        <TotalBox
                            label="Total Collected"
                            tone="text-[#0b3fb5]"
                            value={formatPeso(totals.total_centavos)}
                            detail={receiptCount(totals.count)}
                            strong
                        />
                        <TotalBox
                            label="Voided"
                            tone="text-red-700"
                            value={formatPeso(totals.void_centavos)}
                            detail={`${receiptCount(totals.void_count)}, not counted`}
                            redValue
                        />
                    </section>

                    <SectionTitle
                        title="Payments recorded"
                        note={
                            receipts.length === 0
                                ? undefined
                                : `${receiptCount(receipts.length)}, the earliest first`
                        }
                    />
                    {receipts.length === 0 ? (
                        <p className="mt-2 text-slate-500">
                            No payments were recorded on this day.
                        </p>
                    ) : (
                        <PaymentTable
                            rows={receipts}
                            footer={
                                <tr>
                                    <td
                                        colSpan={7}
                                        className="border-t border-slate-300 bg-slate-100 px-2 py-[7px] font-black"
                                    >
                                        Total · Cash{' '}
                                        {formatPeso(totals.cash_centavos)} ·
                                        GCash{' '}
                                        {formatPeso(totals.gcash_centavos)}
                                    </td>
                                    <td className="border-t border-slate-300 bg-slate-100 px-2 py-[7px] text-right font-black">
                                        {formatPeso(totals.total_centavos)}
                                    </td>
                                </tr>
                            }
                        />
                    )}

                    {voided.length > 0 && (
                        <>
                            <SectionTitle
                                title="Voided payments"
                                note="not counted in the total"
                                red
                            />
                            <PaymentTable rows={voided} voided />
                        </>
                    )}

                    <div className="mt-auto grid break-inside-avoid grid-cols-2 gap-16 pt-12">
                        <Signature title="Prepared by" name={preparedBy} />
                        <Signature title="Checked by" />
                    </div>

                    <footer className="mt-6 flex justify-between border-t border-slate-200 pt-2 text-[10.5px] text-slate-400">
                        <span>
                            STI PROWARE · Daily Collection Report · {day}
                        </span>
                        <span>Printed {printedAt}</span>
                    </footer>
                </article>
            </div>
        </>
    );
}

function TotalBox({
    label,
    tone,
    value,
    detail,
    strong = false,
    redValue = false,
}: {
    label: string;
    tone: string;
    value: string;
    detail: string;
    strong?: boolean;
    redValue?: boolean;
}) {
    return (
        <div
            className={cn(
                'rounded-[10px] border px-3 py-2.5',
                strong
                    ? 'border-blue-300 bg-blue-50'
                    : 'border-slate-200 bg-white',
            )}
        >
            <p
                className={cn(
                    'text-[10.5px] font-black tracking-[0.08em] uppercase',
                    tone,
                )}
            >
                {label}
            </p>
            <p
                className={cn(
                    'mt-0.5 font-black whitespace-nowrap',
                    strong ? 'text-[21px]' : 'text-[19px]',
                    strong || redValue ? tone : 'text-slate-900',
                )}
            >
                {value}
            </p>
            <p className="text-[11px] font-bold text-slate-500">{detail}</p>
        </div>
    );
}

function SectionTitle({
    title,
    note,
    red = false,
}: {
    title: string;
    note?: string;
    red?: boolean;
}) {
    return (
        <h2
            className={cn(
                'mt-[22px] flex justify-between text-xs font-black tracking-[0.1em] uppercase',
                red ? 'text-red-700' : 'text-[#0b3fb5]',
            )}
        >
            {title}
            {note && (
                <span className="font-bold tracking-normal text-slate-500 normal-case">
                    {note}
                </span>
            )}
        </h2>
    );
}

function PaymentTable({
    rows,
    voided = false,
    footer,
}: {
    rows: PaymentRow[];
    voided?: boolean;
    footer?: ReactNode;
}) {
    const heading =
        'border-b border-slate-300 bg-slate-100 px-2 py-[7px] text-left text-[10.5px] font-black tracking-[0.06em] text-slate-600 uppercase';

    return (
        <table className="mt-[7px] w-full border-collapse text-xs">
            <thead>
                <tr>
                    <th className={heading}>#</th>
                    <th className={heading}>OR#</th>
                    <th className={heading}>Time</th>
                    <th className={heading}>Slip</th>
                    <th className={heading}>Buyer</th>
                    <th className={heading}>Method</th>
                    <th className={heading}>
                        {voided ? 'Reason' : 'GCash Reference'}
                    </th>
                    <th className={cn(heading, 'text-right')}>Amount</th>
                </tr>
            </thead>
            <tbody>
                {rows.map((row, index) => (
                    <tr
                        key={row.id}
                        className={cn(
                            'break-inside-avoid [&>td]:border-b [&>td]:border-slate-200 [&>td]:px-2 [&>td]:py-[7px] [&>td]:align-top',
                            index % 2 === 1 && '[&>td]:bg-slate-50',
                            voided && 'text-red-900',
                        )}
                    >
                        <td>{index + 1}</td>
                        <td className="font-mono font-bold">
                            {row.or_number ?? row.receipt_number}
                        </td>
                        <td className="whitespace-nowrap">
                            {formatDateTime(row.paid_at).split(', ').pop()}
                        </td>
                        <td className="font-mono font-bold whitespace-nowrap">
                            {row.number}
                        </td>
                        <td>
                            {row.buyer_name}
                            {row.buyer_id && (
                                <span className="block text-[10.5px] text-slate-500">
                                    {row.buyer_id}
                                </span>
                            )}
                        </td>
                        <td
                            className={cn(
                                !voided && 'font-extrabold',
                                !voided &&
                                    (row.method === 'cash'
                                        ? 'text-emerald-700'
                                        : 'text-blue-700'),
                            )}
                        >
                            {row.method_label}
                        </td>
                        <td className={cn(!voided && 'font-mono')}>
                            {voided
                                ? row.void_reason
                                : (row.gcash_reference ?? '—')}
                        </td>
                        <td
                            className={cn(
                                'text-right font-bold whitespace-nowrap',
                                voided && 'line-through',
                            )}
                        >
                            {formatPeso(row.amount_centavos)}
                        </td>
                    </tr>
                ))}
            </tbody>
            {footer && <tfoot>{footer}</tfoot>}
        </table>
    );
}

function Signature({ title, name }: { title: string; name?: string }) {
    return (
        <div className="text-center">
            <p className="flex h-[26px] items-end justify-center border-b border-slate-700 pb-[3px] text-[13.5px] font-extrabold">
                {name}
            </p>
            <p className="mt-1.5 text-[11.5px] font-black tracking-[0.06em] uppercase">
                {title}
            </p>
            <p className="text-[10.5px] text-slate-500">
                Signature over printed name
            </p>
        </div>
    );
}
