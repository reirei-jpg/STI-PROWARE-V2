import { Head, Link, router } from '@inertiajs/react';
import {
    ArrowRight,
    Download,
    Eye,
    PackageCheck,
    Search,
    X,
} from 'lucide-react';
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

/** The status names on this report (27 Nov 2026). */
const statusLabels: Record<string, string> = {
    out_of_stock: 'Out of Stock',
    reorder: 'Below Reorder Point',
    on_order: 'Awaiting Delivery',
};

/**
 * Reports > Reorder Report (25 Nov 2026; redone 27 Nov like the Sales and
 * Inventory Reports): every size or color at or below its Reorder Point, Out
 * of Stock first, with the suggested quantity to order on the eStore. Four
 * cards are the filter; search on the left, Export to Excel on the right.
 * View Details shows how the Reorder Point and the suggested quantity were
 * worked out.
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

    const query = (next: Partial<Filters> = {}): Record<string, string> => {
        const merged = { ...filters, ...next };
        const values: Record<string, string> = {};

        if (merged.status) {
            values.status = merged.status;
        }

        if (merged.search) {
            values.search = merged.search;
        }

        return values;
    };

    const show = (next: Partial<Filters>) =>
        router.get(ReorderReportController.index().url, query(next), {
            preserveState: true,
            preserveScroll: true,
            replace: true,
        });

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

    const cards: {
        value: ReorderStatusFilter | null;
        label: string;
        tone: string;
    }[] = [
        { value: null, label: 'Items to Reorder', tone: 'text-slate-900' },
        { value: 'out_of_stock', label: 'Out of Stock', tone: 'text-red-600' },
        {
            value: 'reorder',
            label: 'Below Reorder Point',
            tone: 'text-amber-700',
        },
        {
            value: 'on_order',
            label: 'Awaiting Delivery',
            tone: 'text-blue-700',
        },
    ];

    return (
        <>
            <Head title="Reorder Report" />

            <div className="space-y-6">
                <PageHeader
                    title="Reorder Report"
                    description="Items at or below their reorder point, and the suggested quantity to order from the eStore."
                />

                <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    {cards.map((card) => {
                        const count = counts[card.value ?? 'all'];
                        const active = filters.status === card.value;

                        return (
                            <button
                                key={card.label}
                                type="button"
                                onClick={() => show({ status: card.value })}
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
                                            count === 0
                                                ? 'text-slate-400'
                                                : card.tone,
                                        )}
                                    >
                                        {count.toLocaleString('en-PH')}
                                    </span>
                                    <span className="text-xs font-bold text-slate-500">
                                        · {count === 1 ? 'item' : 'items'}
                                    </span>
                                </span>
                            </button>
                        );
                    })}
                </section>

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
                                placeholder="Search product or item code"
                                className="w-full min-w-0 bg-transparent text-sm font-semibold text-slate-800 outline-none placeholder:font-normal placeholder:text-slate-400"
                                aria-label="Search product or item code"
                            />
                        </label>
                        <a
                            href={
                                ReorderReportController.export({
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
                            <PackageCheck
                                size={44}
                                className="mx-auto text-slate-300"
                            />
                            <p className="mt-4 text-lg font-black text-slate-800">
                                {filters.search
                                    ? 'No item to reorder matches the search'
                                    : filters.status
                                      ? `No item is ${statusLabels[filters.status]?.toLowerCase()}`
                                      : 'Nothing needs reordering'}
                            </p>
                            {!filters.search && !filters.status && (
                                <p className="mt-1 text-sm text-slate-500">
                                    Every size and color has more stock than its
                                    reorder point.
                                </p>
                            )}
                        </div>
                    ) : (
                        <TableScroll
                            stickyActions
                            className="max-h-none [&_th]:px-2"
                        >
                            <table className="w-full min-w-180">
                                <thead className="bg-slate-50">
                                    <tr>
                                        <TableHeading>Item</TableHeading>
                                        <TableHeading>Status</TableHeading>
                                        <TableHeading align="right">
                                            Available Stock
                                        </TableHeading>
                                        <TableHeading align="right">
                                            Reorder Point
                                        </TableHeading>
                                        <TableHeading align="right">
                                            Awaiting Delivery
                                        </TableHeading>
                                        <TableHeading align="right">
                                            Suggested Qty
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
                                            className="cursor-pointer border-t border-slate-100 align-top text-sm transition hover:bg-slate-50"
                                        >
                                            <td className="min-w-32 px-2.5 py-4">
                                                <p className="font-black text-slate-900">
                                                    {row.product_name}
                                                </p>
                                                {row.variant_label && (
                                                    <p className="text-xs font-bold text-slate-600">
                                                        {row.variant_label}
                                                    </p>
                                                )}
                                                {row.item_code && (
                                                    <p className="mt-0.5 font-mono text-xs font-black whitespace-nowrap text-blue-700">
                                                        {row.item_code}
                                                    </p>
                                                )}
                                            </td>
                                            <td className="px-2.5 py-4">
                                                <StatusPill row={row} />
                                            </td>
                                            <td
                                                className={cn(
                                                    'px-2.5 py-4 text-right font-black whitespace-nowrap',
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
                                            <td className="px-2.5 py-4 text-right whitespace-nowrap text-slate-700">
                                                {formatUnits(
                                                    row.reorder.reorder_point,
                                                    'Piece',
                                                )}
                                            </td>
                                            <td className="px-2.5 py-4 text-right whitespace-nowrap text-slate-700">
                                                {row.reorder.on_order > 0
                                                    ? formatUnits(
                                                          row.reorder.on_order,
                                                          'Piece',
                                                      )
                                                    : '—'}
                                            </td>
                                            <td className="px-2.5 py-4 text-right">
                                                {row.reorder.suggested > 0 ? (
                                                    <span className="font-black whitespace-nowrap text-slate-900">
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
            {statusLabels[row.reorder.status] ?? row.reorder.status_label}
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
                            <Fact label="Stock on Hand">
                                {formatUnits(row.stock_on_hand, 'Piece')}
                            </Fact>
                            <Fact label="Reserved for Paid Orders">
                                {formatUnits(row.held_pieces, 'Piece')}
                            </Fact>
                            <Fact label="Available Stock" strong>
                                {formatUnits(row.free_to_sell, 'Piece')}
                            </Fact>
                            <Fact label="Reorder Point" strong>
                                {formatUnits(
                                    row.reorder.reorder_point,
                                    'Piece',
                                )}
                            </Fact>
                            <Fact label="Formula">
                                <span className="font-normal text-slate-600">
                                    {row.reorder.formula}
                                </span>
                            </Fact>
                            <Fact label="Used in the Last 30 Days">
                                {formatUnits(
                                    row.reorder.used_last_30_days,
                                    'Piece',
                                )}
                            </Fact>
                            <Fact label="Safety Stock">
                                {formatUnits(row.reorder.safety_stock, 'Piece')}
                            </Fact>
                            <Fact label="Lead Time (Head Office)">
                                {row.reorder.lead_days}{' '}
                                {row.reorder.lead_days === 1 ? 'day' : 'days'}
                            </Fact>
                            <Fact label="Awaiting Delivery (eStore)">
                                {formatUnits(row.reorder.on_order, 'Piece')}
                            </Fact>
                            <Fact label="Back Orders">
                                {formatUnits(row.reorder.back_ordered, 'Piece')}
                            </Fact>
                            <Fact label="Suggested Qty" strong>
                                {row.reorder.suggested > 0
                                    ? `${formatUnits(row.reorder.suggested, 'Piece')}${row.sent_by ? ` (by ${row.sent_by})` : ''}`
                                    : 'None: enough is already awaiting delivery from the eStore'}
                            </Fact>
                        </dl>

                        <div className="flex justify-end gap-3 border-t border-slate-100 px-6 py-4">
                            <DialogClose className="rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-black text-slate-700 transition hover:bg-slate-50">
                                Close
                            </DialogClose>
                            <Link
                                href={ProductStockController.choose({
                                    query: {
                                        product: row.product_id,
                                        variant: row.variant_id,
                                    },
                                })}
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
