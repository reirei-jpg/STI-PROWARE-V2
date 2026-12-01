import { Head, router, usePage } from '@inertiajs/react';
import { Ban, Download, Eye, Search, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import CancelledReportController from '@/actions/App/Http/Controllers/CancelledReportController';
import PageHeader from '@/components/page-header';
import Pagination from '@/components/pagination';
import Panel, { TableHeading, TableScroll } from '@/components/panel';
import ReportPeriodBar from '@/components/report-period-bar';
import type { ReportPeriod } from '@/components/report-period-bar';
import {
    Dialog,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { formatDateOrdered, formatDateTime, formatPeso } from '@/lib/format';
import { formatUnits } from '@/lib/units';
import { cn, isSameSearch } from '@/lib/utils';
import type { CancelledRow, Paginated } from '@/types';

type CancelledType = 'order' | 'preorder';

type Filters = ReportPeriod & {
    type: CancelledType | null;
    search: string | null;
};

/**
 * Reports > Cancelled Orders (25 Nov 2026; renamed 27 Nov): the orders and preorders
 * cancelled in a period, newest first, with who cancelled them (the buyer,
 * a staff member, or expired) and why. View Details lists the items.
 */
export default function CancelledReport({
    rows,
    counts,
    filters,
}: {
    rows: Paginated<CancelledRow>;
    counts: Record<'all' | CancelledType, number>;
    filters: Filters;
}) {
    const { errors } = usePage<{ errors: Record<string, string> }>().props;
    const [search, setSearch] = useState(filters.search ?? '');
    const [viewing, setViewing] = useState<CancelledRow | null>(null);
    const firstRender = useRef(true);

    const show = (next: Partial<Filters>) => {
        const merged = { ...filters, ...next };
        const query: Record<string, string> = {};

        // All Time is the default, so it stays out of the address.
        if (merged.period !== 'all') {
            query.period = merged.period;
        }

        if (merged.period === 'custom') {
            query.date_from = merged.date_from;
            query.date_to = merged.date_to;
        }

        if (merged.type) {
            query.type = merged.type;
        }

        if (merged.search) {
            query.search = merged.search;
        }

        router.get(CancelledReportController.index().url, query, {
            preserveState: true,
            preserveScroll: true,
            replace: true,
        });
    };

    // Search as the Specialist types, after a short pause.
    useEffect(() => {
        if (firstRender.current) {
            firstRender.current = false;

            return;
        }

        if (isSameSearch(search, filters.search)) {
            return;
        }

        const timer = window.setTimeout(
            () => show({ search: search.trim() === '' ? null : search.trim() }),
            400,
        );

        return () => window.clearTimeout(timer);
        // Only the typed search starts a new search.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [search]);

    const exportUrl = CancelledReportController.export({
        query: {
            ...(filters.period !== 'all' ? { period: filters.period } : {}),
            ...(filters.period === 'custom'
                ? { date_from: filters.date_from, date_to: filters.date_to }
                : {}),
            ...(filters.type ? { type: filters.type } : {}),
            ...(filters.search ? { search: filters.search } : {}),
        },
    }).url;

    const cards: {
        value: CancelledType | null;
        label: string;
        count: number;
        unit: [string, string];
    }[] = [
        {
            value: 'order',
            label: 'Cancelled Orders',
            count: counts.order,
            unit: ['order', 'orders'],
        },
        {
            value: 'preorder',
            label: 'Cancelled Preorders',
            count: counts.preorder,
            unit: ['preorder', 'preorders'],
        },
    ];

    return (
        <>
            <Head title="Cancelled Orders" />

            <div className="space-y-6">
                <PageHeader
                    title="Cancelled Orders"
                    description="Orders and preorders cancelled in the period, with who cancelled them and why."
                />

                {/* The cards are the filter (27 Nov 2026); clicked again, every cancellation shows. */}
                <section className="grid gap-4 sm:grid-cols-2">
                    {cards.map((card) => {
                        const active = filters.type === card.value;

                        return (
                            <button
                                key={card.label}
                                type="button"
                                // Clicked again: every cancellation.
                                onClick={() =>
                                    show({ type: active ? null : card.value })
                                }
                                aria-pressed={active}
                                className={cn(
                                    'flex flex-col rounded-2xl border bg-white px-5 py-4 text-left shadow-sm transition hover:bg-slate-50',
                                    active
                                        ? 'border-[#0D6EFD] bg-blue-50 ring-2 ring-blue-100 hover:bg-blue-50'
                                        : 'border-slate-200',
                                )}
                            >
                                <span
                                    className={cn(
                                        'text-xs font-black tracking-wide uppercase',
                                        active
                                            ? 'text-blue-700'
                                            : 'text-slate-500',
                                    )}
                                >
                                    {card.label}
                                </span>
                                <span className="mt-1 flex items-baseline gap-2">
                                    <span
                                        className={cn(
                                            'text-xl font-black tracking-tight',
                                            card.count === 0
                                                ? 'text-slate-400'
                                                : 'text-red-600',
                                        )}
                                    >
                                        {card.count.toLocaleString('en-PH')}
                                    </span>
                                    <span className="text-xs font-bold whitespace-nowrap text-slate-500">
                                        ·{' '}
                                        {card.count === 1
                                            ? card.unit[0]
                                            : card.unit[1]}
                                    </span>
                                </span>
                            </button>
                        );
                    })}
                </section>

                {/* The period in its own card, as on the other reports. */}
                <Panel>
                    <ReportPeriodBar
                        filters={filters}
                        error={errors.date_from ?? errors.date_to}
                        onChange={show}
                    />
                </Panel>

                <Panel>
                    <div className="flex flex-col gap-2 border-b border-slate-100 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
                        <label className="flex h-11 w-full items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-slate-400 shadow-sm focus-within:border-blue-400 focus-within:ring-2 focus-within:ring-blue-100 sm:w-72">
                            <Search size={18} className="shrink-0" />
                            <input
                                type="search"
                                maxLength={120}
                                value={search}
                                onChange={(event) =>
                                    setSearch(event.target.value)
                                }
                                placeholder="Search reference, buyer or item"
                                className="w-full min-w-0 bg-transparent text-sm font-semibold text-slate-800 outline-none placeholder:font-normal placeholder:text-slate-400"
                                aria-label="Search reference, buyer or item"
                            />
                        </label>
                        <a
                            href={exportUrl}
                            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-black text-slate-700 shadow-sm transition hover:bg-slate-50"
                        >
                            <Download size={16} />
                            Export to Excel
                        </a>
                    </div>

                    {rows.data.length === 0 ? (
                        <div className="px-6 py-16 text-center">
                            <Ban size={44} className="mx-auto text-slate-300" />
                            <p className="mt-4 text-lg font-black text-slate-800">
                                {filters.search
                                    ? 'Nothing cancelled matches the search'
                                    : filters.type === 'order'
                                      ? 'No order was cancelled in this period'
                                      : filters.type === 'preorder'
                                        ? 'No preorder was cancelled in this period'
                                        : 'Nothing was cancelled in this period'}
                            </p>
                        </div>
                    ) : (
                        <TableScroll
                            stickyActions
                            className="max-h-none [&_th]:px-2.5"
                        >
                            <table className="w-full min-w-180">
                                <thead className="bg-slate-50">
                                    <tr>
                                        <TableHeading>
                                            Date Cancelled
                                        </TableHeading>
                                        <TableHeading>Reference</TableHeading>
                                        <TableHeading>Buyer</TableHeading>
                                        <TableHeading>Items</TableHeading>
                                        <TableHeading>
                                            Cancelled By
                                        </TableHeading>
                                        <TableHeading align="right">
                                            Actions
                                        </TableHeading>
                                    </tr>
                                </thead>
                                <tbody>
                                    {rows.data.map((row) => (
                                        <tr
                                            key={`${row.kind}-${row.id}`}
                                            onClick={() => setViewing(row)}
                                            className="cursor-pointer border-t border-slate-100 align-top text-sm transition hover:bg-slate-50"
                                        >
                                            <td className="px-2.5 py-4 text-slate-700">
                                                <p className="whitespace-nowrap">
                                                    {formatDateOrdered(
                                                        row.cancelled_at,
                                                    )}
                                                </p>
                                                <p className="text-xs whitespace-nowrap text-slate-500">
                                                    {formatTime(
                                                        row.cancelled_at,
                                                    )}
                                                </p>
                                            </td>
                                            <td className="px-2.5 py-4 whitespace-nowrap">
                                                <p className="font-black text-slate-900">
                                                    {row.number ??
                                                        typeLabel(
                                                            row.type_label,
                                                        )}
                                                </p>
                                                <p className="text-xs text-slate-500">
                                                    {row.number
                                                        ? typeLabel(
                                                              row.type_label,
                                                          )
                                                        : 'No reference'}
                                                    {row.was_paid
                                                        ? ' · paid'
                                                        : ''}
                                                </p>
                                            </td>
                                            <td className="px-2.5 py-4">
                                                <p className="font-bold text-slate-900">
                                                    {row.buyer_name}
                                                </p>
                                                {row.buyer_id && (
                                                    <p className="text-xs text-slate-500">
                                                        {row.buyer_id}
                                                    </p>
                                                )}
                                            </td>
                                            <td className="px-2.5 py-4 text-slate-700">
                                                <p className="line-clamp-2 min-w-36">
                                                    {row.items_text}
                                                </p>
                                                <p className="text-xs text-slate-500">
                                                    {formatUnits(
                                                        row.pieces,
                                                        'Piece',
                                                    )}
                                                </p>
                                            </td>
                                            <td className="px-2.5 py-4">
                                                <p className="font-bold text-slate-900">
                                                    {row.cancelled_by}
                                                </p>
                                                <p className="line-clamp-2 min-w-32 text-xs text-slate-500">
                                                    {row.reason ??
                                                        'No reason given'}
                                                </p>
                                            </td>
                                            <td className="px-2.5 py-4 text-right">
                                                <button
                                                    type="button"
                                                    onClick={(event) => {
                                                        event.stopPropagation();
                                                        setViewing(row);
                                                    }}
                                                    className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 text-sm font-black whitespace-nowrap text-blue-700 transition hover:bg-blue-100"
                                                >
                                                    <Eye size={15} />
                                                    View Details
                                                </button>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </TableScroll>
                    )}
                    <Pagination pagination={rows} itemName="cancellations" />
                </Panel>
            </div>

            <CancelledDetailsDialog
                row={viewing}
                onClose={() => setViewing(null)}
            />
        </>
    );
}

/** "Back order" from the preorder's kind, in title case on this report: "Back Order". */
function typeLabel(label: string): string {
    return label.replace(/\b\w/g, (letter) => letter.toUpperCase());
}

/** "8:31 PM" */
function formatTime(value: string | null): string {
    return value === null
        ? ''
        : new Intl.DateTimeFormat('en-PH', {
              hour: 'numeric',
              minute: '2-digit',
          }).format(new Date(value));
}
/** One cancelled order or preorder in full, with its items. */
function CancelledDetailsDialog({
    row,
    onClose,
}: {
    row: CancelledRow | null;
    onClose: () => void;
}) {
    return (
        <Dialog open={row !== null} onOpenChange={(open) => !open && onClose()}>
            <DialogContent className="flex max-h-[92vh] max-w-2xl flex-col gap-0 overflow-hidden rounded-3xl border-slate-200 p-0 [&>button:last-child]:hidden">
                {row && (
                    <>
                        <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-6 py-5">
                            <div>
                                <DialogTitle className="text-lg font-black text-slate-900">
                                    {row.number
                                        ? `${typeLabel(row.type_label)} ${row.number}`
                                        : `${typeLabel(row.type_label)} of ${row.items_text}`}
                                </DialogTitle>
                                <DialogDescription className="mt-1 text-sm text-slate-500">
                                    <span className="mr-2 inline-flex rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-black text-red-700">
                                        Cancelled
                                    </span>
                                    {row.buyer_name}
                                    {row.buyer_id ? ` · ${row.buyer_id}` : ''}
                                </DialogDescription>
                            </div>
                            <DialogClose className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-400 transition hover:bg-slate-100 hover:text-slate-700">
                                <X size={20} />
                                <span className="sr-only">Close</span>
                            </DialogClose>
                        </div>

                        <div className="overflow-y-auto">
                            <dl className="divide-y divide-slate-100 px-6 py-2 text-sm">
                                <Fact label="Date Placed">
                                    {formatDateTime(row.placed_at)}
                                </Fact>
                                <Fact label="Date Cancelled">
                                    {formatDateTime(row.cancelled_at)}
                                </Fact>
                                <Fact label="Cancelled By">
                                    {row.cancelled_by}
                                </Fact>
                                <Fact label="Reason">
                                    {row.reason ?? 'No reason given'}
                                </Fact>
                                {row.kind === 'order' && (
                                    <Fact label="Payment">
                                        {row.was_paid
                                            ? 'Paid at the cashier'
                                            : 'Not paid'}
                                    </Fact>
                                )}
                            </dl>

                            <div className="border-t border-slate-100 px-6 py-4">
                                <p className="text-sm font-black tracking-wide text-slate-700 uppercase">
                                    Items
                                </p>
                                <table className="mt-2 w-full text-sm">
                                    <thead className="text-left text-xs font-black tracking-wide text-slate-400 uppercase">
                                        <tr>
                                            <th className="py-2">Item</th>
                                            <th className="py-2 text-right">
                                                Qty
                                            </th>
                                            <th className="py-2 text-right">
                                                Amount
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {row.items.map((item, index) => (
                                            <tr
                                                key={index}
                                                className="border-t border-slate-100"
                                            >
                                                <td className="py-2.5 font-bold text-slate-900">
                                                    {item.name}
                                                    {item.variant_label && (
                                                        <span className="font-normal text-slate-500">
                                                            {' '}
                                                            ·{' '}
                                                            {item.variant_label}
                                                        </span>
                                                    )}
                                                </td>
                                                <td className="py-2.5 text-right whitespace-nowrap text-slate-700">
                                                    {formatUnits(
                                                        item.quantity,
                                                        item.unit_name,
                                                    )}
                                                </td>
                                                <td className="py-2.5 text-right font-bold whitespace-nowrap text-slate-900">
                                                    {formatPeso(
                                                        item.amount_centavos,
                                                    )}
                                                </td>
                                            </tr>
                                        ))}
                                        <tr className="border-t-2 border-slate-200">
                                            <td
                                                className="py-2.5 font-black text-slate-900"
                                                colSpan={2}
                                            >
                                                Total
                                            </td>
                                            <td className="py-2.5 text-right font-black whitespace-nowrap text-slate-900">
                                                {formatPeso(
                                                    row.amount_centavos,
                                                )}
                                            </td>
                                        </tr>
                                    </tbody>
                                </table>
                            </div>
                        </div>

                        <div className="flex justify-end border-t border-slate-100 px-6 py-4">
                            <DialogClose className="rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-black text-slate-700 transition hover:bg-slate-50">
                                Close
                            </DialogClose>
                        </div>
                    </>
                )}
            </DialogContent>
        </Dialog>
    );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div className="flex items-start justify-between gap-4 py-2.5">
            <dt className="text-slate-500">{label}</dt>
            <dd className="text-right font-bold text-slate-900">{children}</dd>
        </div>
    );
}
