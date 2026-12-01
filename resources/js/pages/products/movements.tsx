import { Head, Link, router, usePage } from '@inertiajs/react';
import { ArrowRight, Download, Eye, History, Search, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import ProductStockController from '@/actions/App/Http/Controllers/ProductStockController';
import StockMovementController from '@/actions/App/Http/Controllers/StockMovementController';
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
import { formatDateOrdered, formatDateTime } from '@/lib/format';
import { formatUnits } from '@/lib/units';
import { cn, isSameSearch } from '@/lib/utils';
import type { Paginated } from '@/types';

type Group = 'received' | 'sold' | 'free' | 'adjusted';

type Entry = {
    id: number;
    created_at: string | null;
    product_id: number;
    product_name: string;
    variant_label: string | null;
    item_code: string | null;
    group: Group;
    type_label: string;
    quantity: number;
    balance_after: number;
    reference: string | null;
    note: string | null;
    recorded_by: string | null;
};

type Filters = ReportPeriod & { group: Group | null; search: string | null };

/** V1's colors: green in, blue sold, amber free, slate adjusted. */
const groupClasses: Record<Group, string> = {
    received: 'bg-emerald-100 text-emerald-800',
    sold: 'bg-blue-100 text-blue-700',
    free: 'bg-amber-100 text-amber-800',
    adjusted: 'bg-slate-100 text-slate-700',
};

const cards: { value: Group; label: string }[] = [
    { value: 'received', label: 'Received' },
    { value: 'sold', label: 'Sold' },
    { value: 'free', label: 'Issued Free' },
    { value: 'adjusted', label: 'Adjustments' },
];

/**
 * Products > Stock Movements (1 Dec 2026): every stock entry in the period,
 * one line each, newest first, with the balance after it and who recorded it.
 * The cards filter the list (clicked again: every entry); search on the left,
 * Export to Excel on the right; View Details shows the entry in full.
 */
export default function StockMovements({
    rows,
    counts,
    filters,
}: {
    rows: Paginated<Entry>;
    counts: Record<Group, { entries: number; pieces: number }>;
    filters: Filters;
}) {
    const { errors } = usePage<{ errors: Record<string, string> }>().props;
    const [search, setSearch] = useState(filters.search ?? '');
    const [viewing, setViewing] = useState<Entry | null>(null);
    const firstRender = useRef(true);

    const query = (next: Partial<Filters> = {}): Record<string, string> => {
        const merged = { ...filters, ...next };
        const values: Record<string, string> = {};

        // This Month is the default, so it stays out of the address.
        if (merged.period !== 'month') {
            values.period = merged.period;
        }

        if (merged.period === 'custom') {
            values.date_from = merged.date_from;
            values.date_to = merged.date_to;
        }

        if (merged.group) {
            values.group = merged.group;
        }

        if (merged.search) {
            values.search = merged.search;
        }

        return values;
    };

    const show = (next: Partial<Filters>) =>
        router.get(StockMovementController.index().url, query(next), {
            preserveState: true,
            preserveScroll: true,
            replace: true,
        });

    // Search as the user types, after a short pause.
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

    return (
        <>
            <Head title="Stock Movements" />

            <div className="space-y-6">
                <PageHeader
                    title="Stock Movements"
                    description="Every stock entry in the period: items received, sold, issued free or adjusted, with the balance after each."
                />

                <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    {cards.map((card) => {
                        const active = filters.group === card.value;
                        const count = counts[card.value];

                        return (
                            <button
                                key={card.value}
                                type="button"
                                // Clicked again: every entry.
                                onClick={() =>
                                    show({ group: active ? null : card.value })
                                }
                                aria-pressed={active}
                                className={cn(
                                    'flex flex-col rounded-2xl border bg-white px-5 py-4 text-left shadow-sm transition hover:bg-slate-50',
                                    active
                                        ? 'border-[#0D6EFD] ring-2 ring-blue-100'
                                        : 'border-slate-200',
                                )}
                            >
                                <span className="text-xs font-black tracking-wide text-slate-500 uppercase">
                                    {card.label}
                                </span>
                                <span className="mt-1 flex items-baseline gap-2">
                                    <span className="text-xl font-black tracking-tight text-slate-900">
                                        {formatUnits(count.pieces, 'Piece')}
                                    </span>
                                    <span className="text-xs font-bold whitespace-nowrap text-slate-500">
                                        · {count.entries}{' '}
                                        {count.entries === 1
                                            ? 'entry'
                                            : 'entries'}
                                    </span>
                                </span>
                            </button>
                        );
                    })}
                </section>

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
                                placeholder="Search product, item code or note"
                                className="w-full min-w-0 bg-transparent text-sm font-semibold text-slate-800 outline-none placeholder:font-normal placeholder:text-slate-400"
                                aria-label="Search product, item code or note"
                            />
                        </label>
                        <a
                            href={
                                StockMovementController.export({
                                    query: query(),
                                }).url
                            }
                            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-black text-slate-700 shadow-sm transition hover:bg-slate-50"
                        >
                            <Download size={16} />
                            Export to Excel
                        </a>
                    </div>

                    {rows.data.length === 0 ? (
                        <div className="px-6 py-16 text-center">
                            <History
                                size={44}
                                className="mx-auto text-slate-300"
                            />
                            <p className="mt-4 text-lg font-black text-slate-800">
                                {filters.search
                                    ? 'No stock entry matches the search'
                                    : 'No stock moved in this period'}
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
                                        <TableHeading>Date</TableHeading>
                                        <TableHeading>Product</TableHeading>
                                        <TableHeading>Entry</TableHeading>
                                        <TableHeading align="right">
                                            Pieces
                                        </TableHeading>
                                        <TableHeading align="right">
                                            Balance
                                        </TableHeading>
                                        <TableHeading>Reference</TableHeading>
                                        <TableHeading>Recorded By</TableHeading>
                                        <TableHeading align="right">
                                            Actions
                                        </TableHeading>
                                    </tr>
                                </thead>
                                <tbody>
                                    {rows.data.map((row) => (
                                        <tr
                                            key={row.id}
                                            onClick={() => setViewing(row)}
                                            className="cursor-pointer border-t border-slate-100 align-top text-sm transition hover:bg-slate-50"
                                        >
                                            <td className="px-2.5 py-4 text-slate-700">
                                                <p className="whitespace-nowrap">
                                                    {formatDateOrdered(
                                                        row.created_at,
                                                    )}
                                                </p>
                                                <p className="text-xs whitespace-nowrap text-slate-500">
                                                    {formatTime(row.created_at)}
                                                </p>
                                            </td>
                                            <td className="min-w-36 px-2.5 py-4">
                                                <p className="font-black text-slate-900">
                                                    {row.product_name}
                                                </p>
                                                {row.variant_label && (
                                                    <p className="text-xs font-bold text-slate-600">
                                                        {row.variant_label}
                                                    </p>
                                                )}
                                                {row.item_code && (
                                                    <p className="font-mono text-xs font-black whitespace-nowrap text-blue-700">
                                                        {row.item_code}
                                                    </p>
                                                )}
                                            </td>
                                            <td className="px-2.5 py-4">
                                                <EntryPill row={row} />
                                            </td>
                                            <td
                                                className={cn(
                                                    'px-2.5 py-4 text-right font-black whitespace-nowrap',
                                                    row.quantity < 0
                                                        ? 'text-red-600'
                                                        : 'text-emerald-700',
                                                )}
                                            >
                                                {row.quantity > 0 ? '+' : ''}
                                                {row.quantity.toLocaleString(
                                                    'en-PH',
                                                )}
                                            </td>
                                            <td className="px-2.5 py-4 text-right whitespace-nowrap text-slate-700">
                                                {formatUnits(
                                                    row.balance_after,
                                                    'Piece',
                                                )}
                                            </td>
                                            <td className="px-2.5 py-4 text-slate-700">
                                                {row.reference ?? '—'}
                                            </td>
                                            <td className="px-2.5 py-4 text-slate-700">
                                                {row.recorded_by ?? '—'}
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
                    <Pagination pagination={rows} itemName="entries" />
                </Panel>
            </div>

            <EntryDialog row={viewing} onClose={() => setViewing(null)} />
        </>
    );
}

function EntryPill({ row }: { row: Entry }) {
    return (
        <span
            className={cn(
                'inline-flex rounded-full px-2.5 py-1 text-xs font-black whitespace-nowrap',
                groupClasses[row.group],
            )}
        >
            {row.type_label}
        </span>
    );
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

/** One stock entry in full, with a way to the product's Stock History. */
function EntryDialog({
    row,
    onClose,
}: {
    row: Entry | null;
    onClose: () => void;
}) {
    return (
        <Dialog open={row !== null} onOpenChange={(open) => !open && onClose()}>
            <DialogContent className="max-w-lg gap-0 rounded-3xl border-slate-200 p-0 [&>button:last-child]:hidden">
                {row && (
                    <>
                        <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-6 py-5">
                            <div>
                                <DialogTitle className="text-lg font-black text-slate-900">
                                    {row.product_name}
                                    {row.variant_label
                                        ? ` · ${row.variant_label}`
                                        : ''}
                                </DialogTitle>
                                <DialogDescription className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-500">
                                    <EntryPill row={row} />
                                    {row.item_code && (
                                        <span className="font-mono">
                                            {row.item_code}
                                        </span>
                                    )}
                                </DialogDescription>
                            </div>
                            <DialogClose className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-400 transition hover:bg-slate-100 hover:text-slate-700">
                                <X size={20} />
                                <span className="sr-only">Close</span>
                            </DialogClose>
                        </div>

                        <dl className="divide-y divide-slate-100 px-6 py-2 text-sm">
                            <Fact label="Date">
                                {formatDateTime(row.created_at)}
                            </Fact>
                            <Fact label="Entry">{row.type_label}</Fact>
                            <Fact label="Pieces">
                                {row.quantity > 0 ? '+' : ''}
                                {row.quantity.toLocaleString('en-PH')}
                            </Fact>
                            <Fact label="Balance After">
                                {formatUnits(row.balance_after, 'Piece')}
                            </Fact>
                            <Fact label="Reference">
                                {row.reference ?? '—'}
                            </Fact>
                            <Fact label="Note">{row.note ?? '—'}</Fact>
                            <Fact label="Recorded By">
                                {row.recorded_by ?? '—'}
                            </Fact>
                        </dl>

                        <div className="flex justify-end gap-3 border-t border-slate-100 px-6 py-4">
                            <DialogClose className="rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-black text-slate-700 transition hover:bg-slate-50">
                                Close
                            </DialogClose>
                            <Link
                                href={ProductStockController.index(
                                    row.product_id,
                                )}
                                className="inline-flex items-center gap-2 rounded-xl bg-[#0D6EFD] px-5 py-3 text-sm font-black text-white shadow-sm transition hover:bg-blue-700"
                            >
                                Open Stock History
                                <ArrowRight size={16} />
                            </Link>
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
