import { Head, Link, router } from '@inertiajs/react';
import { ArrowRight, Eye, PackageCheck, Search, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import ProductStockController from '@/actions/App/Http/Controllers/ProductStockController';
import ReorderReportController from '@/actions/App/Http/Controllers/ReorderReportController';
import PageHeader from '@/components/page-header';
import Pagination from '@/components/pagination';
import Panel, { TableHeading, TableScroll } from '@/components/panel';
import {
    Dialog,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { formatUnits } from '@/lib/units';
import { cn, isSameSearch } from '@/lib/utils';
import type {
    Paginated,
    ReorderProductRow,
    ReorderStatusFilter,
} from '@/types';

type Filters = { status: ReorderStatusFilter | null; search: string | null };

/** V1's colors: red out of stock, amber waiting to be ordered, blue on its way. */
const statusClasses: Record<string, string> = {
    out_of_stock: 'bg-red-100 text-red-700',
    reorder: 'bg-amber-100 text-amber-800',
    on_order: 'bg-blue-100 text-blue-700',
};

/**
 * Reports > Reorder Report (25 Nov 2026; renamed 27 Nov): every size or color at
 * or below its Reorder Point, Out of stock first, with what to order on the
 * eStore. View Details shows how the Reorder Point and the suggested order
 * were worked out.
 */
export default function ReorderProducts({
    rows,
    counts,
    filters,
}: {
    rows: Paginated<ReorderProductRow>;
    counts: Record<'all' | ReorderStatusFilter, number>;
    filters: Filters;
}) {
    const [search, setSearch] = useState(filters.search ?? '');
    const [viewing, setViewing] = useState<ReorderProductRow | null>(null);
    const firstRender = useRef(true);

    const show = (next: Partial<Filters>) => {
        const merged = { ...filters, ...next };
        const query: Record<string, string> = {};

        if (merged.status) {
            query.status = merged.status;
        }

        if (merged.search) {
            query.search = merged.search;
        }

        router.get(ReorderReportController.index().url, query, {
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

    const choices: { value: ReorderStatusFilter | null; label: string }[] = [
        { value: null, label: 'All' },
        { value: 'out_of_stock', label: 'Out of stock' },
        { value: 'reorder', label: 'Reorder now' },
        { value: 'on_order', label: 'On order' },
    ];

    return (
        <>
            <Head title="Reorder Report" />

            <div className="space-y-6">
                <PageHeader
                    title="Reorder Report"
                    description="Sizes and colors at or below their Reorder Point, with how many to order on the eStore. Out of stock first."
                />

                <Panel>
                    <div className="flex flex-col gap-3 border-b border-slate-100 px-6 py-4 lg:flex-row lg:items-center lg:justify-between">
                        <div className="inline-flex flex-wrap rounded-xl border border-slate-200 bg-slate-50 p-1">
                            {choices.map((choice) => (
                                <button
                                    key={choice.label}
                                    type="button"
                                    onClick={() =>
                                        show({ status: choice.value })
                                    }
                                    aria-pressed={
                                        filters.status === choice.value
                                    }
                                    className={cn(
                                        'rounded-lg px-3.5 py-2 text-sm font-black transition',
                                        filters.status === choice.value
                                            ? 'bg-[#0D6EFD] text-white shadow-sm'
                                            : 'text-slate-600 hover:bg-white',
                                    )}
                                >
                                    {choice.label} (
                                    {counts[choice.value ?? 'all']})
                                </button>
                            ))}
                        </div>
                        <label className="flex h-11 w-full items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-slate-400 shadow-sm focus-within:border-blue-400 focus-within:ring-2 focus-within:ring-blue-100 lg:w-80">
                            <Search size={18} className="shrink-0" />
                            <input
                                type="search"
                                maxLength={120}
                                value={search}
                                onChange={(event) =>
                                    setSearch(event.target.value)
                                }
                                placeholder="Search product or item code"
                                className="w-full min-w-0 bg-transparent text-sm font-semibold text-slate-800 outline-none placeholder:font-normal placeholder:text-slate-400"
                                aria-label="Search product or item code"
                            />
                        </label>
                    </div>

                    {rows.data.length === 0 ? (
                        <div className="px-6 py-16 text-center">
                            <PackageCheck
                                size={44}
                                className="mx-auto text-slate-300"
                            />
                            <p className="mt-4 text-lg font-black text-slate-800">
                                {filters.search
                                    ? 'No item to reorder matches the search'
                                    : filters.status
                                      ? `No item is ${choices.find((choice) => choice.value === filters.status)?.label.toLowerCase()}`
                                      : 'Nothing needs reordering'}
                            </p>
                            {!filters.search && !filters.status && (
                                <p className="mt-1 text-sm text-slate-500">
                                    Every size and color has more pieces than
                                    its Reorder Point.
                                </p>
                            )}
                        </div>
                    ) : (
                        <TableScroll stickyActions className="max-h-none">
                            <table className="w-full min-w-220">
                                <thead className="bg-slate-50">
                                    <tr>
                                        <TableHeading>Item</TableHeading>
                                        <TableHeading>Status</TableHeading>
                                        <TableHeading align="right">
                                            Free to Sell
                                        </TableHeading>
                                        <TableHeading align="right">
                                            Reorder Point
                                        </TableHeading>
                                        <TableHeading align="right">
                                            On Order
                                        </TableHeading>
                                        <TableHeading align="right">
                                            Suggested Order
                                        </TableHeading>
                                        <TableHeading align="right">
                                            Actions
                                        </TableHeading>
                                    </tr>
                                </thead>
                                <tbody>
                                    {rows.data.map((row) => (
                                        <tr
                                            key={row.variant_id}
                                            onClick={() => setViewing(row)}
                                            className="cursor-pointer border-t border-slate-100 text-sm transition hover:bg-slate-50"
                                        >
                                            <td className="px-5 py-4">
                                                <p className="min-w-40 font-black text-slate-900">
                                                    {row.product_name}
                                                    {row.variant_label && (
                                                        <span className="font-bold text-slate-600">
                                                            {' '}
                                                            ·{' '}
                                                            {row.variant_label}
                                                        </span>
                                                    )}
                                                </p>
                                                {row.item_code && (
                                                    <p className="mt-0.5 font-mono text-xs text-slate-500">
                                                        {row.item_code}
                                                    </p>
                                                )}
                                            </td>
                                            <td className="px-5 py-4">
                                                <StatusPill row={row} />
                                            </td>
                                            <td
                                                className={cn(
                                                    'px-5 py-4 text-right text-base font-black whitespace-nowrap',
                                                    row.free_to_sell === 0
                                                        ? 'text-red-600'
                                                        : 'text-slate-900',
                                                )}
                                            >
                                                {formatUnits(
                                                    row.free_to_sell,
                                                    'Piece',
                                                )}
                                            </td>
                                            <td className="px-5 py-4 text-right whitespace-nowrap text-slate-700">
                                                {formatUnits(
                                                    row.reorder.reorder_point,
                                                    'Piece',
                                                )}
                                            </td>
                                            <td className="px-5 py-4 text-right whitespace-nowrap text-slate-700">
                                                {row.reorder.on_order > 0
                                                    ? formatUnits(
                                                          row.reorder.on_order,
                                                          'Piece',
                                                      )
                                                    : '—'}
                                            </td>
                                            <td className="px-5 py-4 text-right whitespace-nowrap">
                                                {row.reorder.suggested > 0 ? (
                                                    <span className="font-black text-slate-900">
                                                        {formatUnits(
                                                            row.reorder
                                                                .suggested,
                                                            'Piece',
                                                        )}
                                                    </span>
                                                ) : (
                                                    <span className="text-slate-500">
                                                        Already ordered
                                                    </span>
                                                )}
                                                {row.sent_by &&
                                                    row.reorder.suggested >
                                                        0 && (
                                                        <span className="block text-xs text-slate-500">
                                                            by {row.sent_by}
                                                        </span>
                                                    )}
                                            </td>
                                            <td className="px-5 py-4 text-right">
                                                <button
                                                    type="button"
                                                    onClick={(event) => {
                                                        event.stopPropagation();
                                                        setViewing(row);
                                                    }}
                                                    className="inline-flex h-10 items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3.5 text-sm font-black whitespace-nowrap text-blue-700 transition hover:bg-blue-100"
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
                    <Pagination pagination={rows} itemName="items" />
                </Panel>
            </div>

            <ReorderDetailsDialog
                row={viewing}
                onClose={() => setViewing(null)}
            />
        </>
    );
}

function StatusPill({ row }: { row: ReorderProductRow }) {
    return (
        <span
            className={cn(
                'inline-flex rounded-full px-2.5 py-1 text-xs font-black whitespace-nowrap',
                statusClasses[row.reorder.status] ??
                    'bg-slate-100 text-slate-700',
            )}
        >
            {row.reorder.status_label}
        </span>
    );
}

/** One item in full: its stock, how its Reorder Point was worked out, and what to order. */
function ReorderDetailsDialog({
    row,
    onClose,
}: {
    row: ReorderProductRow | null;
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
                                    <StatusPill row={row} />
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
                            <Fact label="On the shelf">
                                {formatUnits(row.stock_on_hand, 'Piece')}
                            </Fact>
                            <Fact label="Set aside for paid orders">
                                {formatUnits(row.held_pieces, 'Piece')}
                            </Fact>
                            <Fact label="Free to sell" strong>
                                {formatUnits(row.free_to_sell, 'Piece')}
                            </Fact>
                            <Fact label="Reorder Point" strong>
                                {formatUnits(
                                    row.reorder.reorder_point,
                                    'Piece',
                                )}
                            </Fact>
                            <Fact label="How it was worked out">
                                <span className="font-normal text-slate-600">
                                    {row.reorder.formula}
                                </span>
                            </Fact>
                            <Fact label="Used in the last 30 days">
                                {formatUnits(
                                    row.reorder.used_last_30_days,
                                    'Piece',
                                )}
                            </Fact>
                            <Fact label="Safety stock">
                                {formatUnits(row.reorder.safety_stock, 'Piece')}
                            </Fact>
                            <Fact label="Days Head Office takes to deliver">
                                {row.reorder.lead_days}{' '}
                                {row.reorder.lead_days === 1 ? 'day' : 'days'}
                            </Fact>
                            <Fact label="Still coming on eStore orders">
                                {formatUnits(row.reorder.on_order, 'Piece')}
                            </Fact>
                            <Fact label="Waiting on back orders">
                                {formatUnits(row.reorder.back_ordered, 'Piece')}
                            </Fact>
                            <Fact label="Suggested order" strong>
                                {row.reorder.suggested > 0
                                    ? `${formatUnits(row.reorder.suggested, 'Piece')}${row.sent_by ? ` (by ${row.sent_by})` : ''}`
                                    : 'None: enough is already on eStore orders'}
                            </Fact>
                        </dl>

                        <div className="flex justify-end gap-3 border-t border-slate-100 px-6 py-4">
                            <DialogClose className="rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-black text-slate-700 transition hover:bg-slate-50">
                                Close
                            </DialogClose>
                            <Link
                                href={ProductStockController.index(
                                    row.product_id,
                                    { query: { variant: row.variant_id } },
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

function Fact({
    label,
    strong = false,
    children,
}: {
    label: string;
    strong?: boolean;
    children: ReactNode;
}) {
    return (
        <div className="flex items-start justify-between gap-4 py-2.5">
            <dt className="text-slate-500">{label}</dt>
            <dd
                className={cn(
                    'text-right text-slate-900',
                    strong ? 'font-black' : 'font-bold',
                )}
            >
                {children}
            </dd>
        </div>
    );
}
