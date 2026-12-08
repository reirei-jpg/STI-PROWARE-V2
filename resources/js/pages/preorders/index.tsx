import { Head, router } from '@inertiajs/react';
import type { LucideIcon } from 'lucide-react';
import {
    CalendarClock,
    Download,
    Eye,
    ImageIcon,
    PackageCheck,
    PackageSearch,
    Search,
    ShoppingCart,
    X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import PreorderController from '@/actions/App/Http/Controllers/PreorderController';
import NotRestockedDialog from '@/components/not-restocked-dialog';
import type { NotRestockedTarget } from '@/components/not-restocked-dialog';
import PageHeader from '@/components/page-header';
import Pagination from '@/components/pagination';
import Panel, { TableHeading, TableScroll } from '@/components/panel';
import PreorderCloseDateDialog from '@/components/preorder-close-date-dialog';
import type { CloseDateTarget } from '@/components/preorder-close-date-dialog';
import PreorderDetailsDialog from '@/components/preorder-details-dialog';
import PreorderStageBadge, {
    PreorderWhen,
} from '@/components/preorder-stage-badge';
import { formatUnits } from '@/lib/units';
import { cn, isSameSearch } from '@/lib/utils';
import type {
    Paginated,
    PreorderDetails,
    PreorderProductSummary,
    PreorderStage,
    PreorderStageNumbers,
} from '@/types';

type Stage = 'all' | PreorderStage;

/**
 * The cards, which choose the list, as on Orders (6 Dec 2026): each in its
 * stage's colour with its own icon; the chosen one is tinted in its colour,
 * and clicked again shows All.
 */
const cards: {
    value: PreorderStage;
    label: string;
    icon: LucideIcon;
    tone: string;
    iconBox: string;
    chosen: string;
    valueText: (summary: Record<PreorderStage, PreorderStageNumbers>) => string;
}[] = [
    {
        value: 'to_order',
        label: 'To order in eStore',
        icon: ShoppingCart,
        tone: 'text-amber-700',
        iconBox: 'bg-amber-100',
        chosen: 'border-amber-500 bg-amber-50 ring-2 ring-amber-100 hover:bg-amber-50',
        valueText: (summary) => formatUnits(summary.to_order.pieces, 'Piece'),
    },
    {
        value: 'sold_out',
        label: 'Back Orders',
        icon: PackageSearch,
        tone: 'text-orange-700',
        iconBox: 'bg-orange-100',
        chosen: 'border-orange-500 bg-orange-50 ring-2 ring-orange-100 hover:bg-orange-50',
        valueText: (summary) => formatUnits(summary.sold_out.pieces, 'Piece'),
    },
    {
        value: 'open',
        label: 'Taking Preorders',
        icon: CalendarClock,
        tone: 'text-blue-700',
        iconBox: 'bg-blue-100',
        chosen: 'border-blue-500 bg-blue-50 ring-2 ring-blue-100 hover:bg-blue-50',
        valueText: (summary) => productCount(summary.open.products),
    },
    {
        value: 'arrived',
        label: 'Arrived',
        icon: PackageCheck,
        tone: 'text-emerald-700',
        iconBox: 'bg-emerald-100',
        chosen: 'border-emerald-500 bg-emerald-50 ring-2 ring-emerald-100 hover:bg-emerald-50',
        valueText: (summary) => productCount(summary.arrived.products),
    },
];

function productCount(count: number): string {
    return `${count.toLocaleString('en-PH')} ${count === 1 ? 'product' : 'products'}`;
}

/** One line above the table on what it shows. */
const notes: Record<Stage, string> = {
    all: 'Every preorder product: to order and back orders first, then those taking preorders (closing soonest), then arrived.',
    to_order:
        'Preorders closed. Order these pieces in the eStore, then set the product to Available when they arrive.',
    sold_out:
        'Sold-out sizes buyers wait for. They are told when a delivery restocks them.',
    open: 'These can still be preordered. Closing soonest first.',
    arrived:
        'For sale now. The buyers who preordered were notified; nothing is held for them.',
};

const exportButton =
    'inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-black whitespace-nowrap text-slate-700 shadow-sm transition hover:bg-slate-50';

/**
 * The Specialist's Preorders page (new look 6 Dec 2026, from the approved
 * pictures, laid out as Orders): the search by product name on top with
 * Export to Excel (what to order in the eStore) on its right; 4 coloured
 * cards that choose the list (To order in eStore by default, Back Orders,
 * Taking Preorders, Arrived; the chosen one clicked again shows All); one
 * line on what the list shows (for Back Orders also Export to Excel and a
 * line with what waits for stock and how earlier back orders ended); and
 * the table, whose View Details shows what to order, who preordered,
 * changes the date or marks a size as not restocked.
 */
export default function PreordersIndex({
    products,
    filters,
    summary,
    backOrders,
    details,
    today,
}: {
    products: Paginated<PreorderProductSummary>;
    filters: { search: string | null; stage: Stage };
    summary: Record<PreorderStage, PreorderStageNumbers>;
    /** Back orders by status (panel revision A2). */
    backOrders: Record<
        'pending' | 'filled' | 'cancelled' | 'not_restocked',
        { label: string; pieces: number; buyers: number; sizes: number }
    >;
    details?: PreorderDetails | null;
    today: string;
}) {
    const [search, setSearch] = useState(filters.search ?? '');
    const [viewingId, setViewingId] = useState<number | null>(null);
    const [changing, setChanging] = useState<CloseDateTarget | null>(null);
    const [notRestocking, setNotRestocking] =
        useState<NotRestockedTarget | null>(null);
    const firstRender = useRef(true);
    const piecesToOrder = summary.to_order.pieces + summary.sold_out.pieces;

    const showList = (stage: Stage, term: string) =>
        router.get(
            PreorderController.index().url,
            {
                // To order in eStore is the default, so it stays out of the address.
                ...(stage === 'to_order' ? {} : { stage }),
                ...(term.trim() === '' ? {} : { search: term.trim() }),
            },
            { preserveState: true, preserveScroll: true, replace: true },
        );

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
            () => showList(filters.stage, search),
            400,
        );

        return () => window.clearTimeout(timer);
        // Only the typed search starts a new search.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [search]);

    // The popup opens at once and fills in when its details arrive.
    const openDetails = (product: PreorderProductSummary) => {
        setViewingId(product.id);
        router.reload({ data: { details: product.id }, only: ['details'] });
    };

    // After a size was marked or allowed again: the open popup is refreshed.
    const refreshDetails = () => {
        if (viewingId !== null) {
            router.reload({
                data: { details: viewingId },
                only: ['details', 'products', 'summary'],
            });
        }
    };

    return (
        <>
            <Head title="Preorders" />

            <div className="space-y-4">
                <PageHeader
                    title="Preorders"
                    description="Students reserve Preorder products and sold-out sizes; order that many in the eStore; when they arrive, the students are notified."
                />

                <section className="flex flex-col gap-2.5 rounded-2xl border border-slate-200 bg-white p-2.5 shadow-sm sm:flex-row">
                    <label className="flex h-11 flex-1 items-center gap-2 rounded-xl border border-slate-200 px-3 text-slate-400 focus-within:border-blue-400 focus-within:ring-2 focus-within:ring-blue-100">
                        <Search size={18} className="shrink-0" />
                        <input
                            type="search"
                            maxLength={120}
                            value={search}
                            onChange={(event) => setSearch(event.target.value)}
                            placeholder="Search by product name"
                            className="w-full min-w-0 bg-transparent text-sm font-semibold text-slate-800 outline-none placeholder:font-normal placeholder:text-slate-400"
                            aria-label="Search by product name"
                        />
                    </label>
                    {piecesToOrder > 0 ? (
                        <a
                            href={PreorderController.export().url}
                            data-test="export-to-order"
                            className={exportButton}
                            title="The products whose preorders closed and the sold-out sizes students wait for, per size or color, with a total per product"
                        >
                            <Download size={16} />
                            Export to Excel
                        </a>
                    ) : (
                        <span
                            className={cn(
                                exportButton,
                                'cursor-not-allowed bg-slate-100 text-slate-400 shadow-none hover:bg-slate-100',
                            )}
                            title="No closed preorders or sold-out sizes with pieces to order"
                        >
                            <Download size={16} />
                            Export to Excel
                        </span>
                    )}
                </section>

                <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                    {cards.map((card) => {
                        const active = filters.stage === card.value;
                        const Icon = card.icon;

                        return (
                            <button
                                key={card.value}
                                type="button"
                                data-test={`card-${card.value}`}
                                // The chosen card clicked again shows every product.
                                onClick={() =>
                                    showList(
                                        active ? 'all' : card.value,
                                        search,
                                    )
                                }
                                aria-pressed={active}
                                className={cn(
                                    'flex items-center justify-between gap-3 rounded-2xl border bg-white px-5 py-3 text-left shadow-sm transition hover:bg-slate-50',
                                    active ? card.chosen : 'border-slate-200',
                                )}
                            >
                                <span className="flex flex-col">
                                    <span
                                        className={cn(
                                            'text-xs font-black tracking-wide uppercase',
                                            card.tone,
                                        )}
                                    >
                                        {card.label}
                                    </span>
                                    <span className="mt-0.5 text-xl font-black tracking-tight text-slate-900">
                                        {card.valueText(summary)}
                                    </span>
                                </span>
                                <span
                                    className={cn(
                                        'flex size-10 shrink-0 items-center justify-center rounded-xl',
                                        card.iconBox,
                                        card.tone,
                                    )}
                                >
                                    <Icon size={20} />
                                </span>
                            </button>
                        );
                    })}
                </section>

                <Panel>
                    <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-5 py-3">
                        <p className="text-sm text-slate-500">
                            {notes[filters.stage]}
                        </p>
                        {filters.stage === 'sold_out' && (
                            <a
                                href={PreorderController.exportBackOrders().url}
                                data-test="export-back-orders"
                                className={cn(exportButton, 'ml-auto h-9')}
                            >
                                <Download size={15} />
                                Export to Excel
                            </a>
                        )}
                    </div>

                    {filters.stage === 'sold_out' && (
                        <BackOrderLine backOrders={backOrders} />
                    )}

                    {products.data.length === 0 ? (
                        <div className="px-6 py-16 text-center">
                            <CalendarClock
                                size={44}
                                className="mx-auto text-slate-300"
                            />
                            <h3 className="mt-4 text-lg font-black text-slate-800">
                                {filters.search
                                    ? 'No product matches your search'
                                    : 'Nothing here'}
                            </h3>
                            <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-500">
                                {filters.search
                                    ? `Nothing matches "${filters.search}"${filters.stage === 'all' ? '' : ' in this list'}. Try another product name${filters.stage === 'all' ? '' : ', or search all preorders'}.`
                                    : filters.stage === 'all'
                                      ? 'Set a product to Preorder (with a close date) on its Edit Product page. It shows under Preorder in the store, and students and STI staff can preorder it.'
                                      : 'No preorder products are in this list now.'}
                            </p>
                            {filters.search ? (
                                <div className="mt-6 flex flex-wrap justify-center gap-2">
                                    {filters.stage !== 'all' && (
                                        <button
                                            type="button"
                                            onClick={() =>
                                                showList('all', search)
                                            }
                                            className="inline-flex items-center gap-2 rounded-xl bg-[#0D6EFD] px-5 py-3 text-sm font-black text-white shadow-sm transition hover:bg-blue-700"
                                        >
                                            <Search size={17} />
                                            Search all preorders
                                        </button>
                                    )}
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setSearch('');
                                            showList(filters.stage, '');
                                        }}
                                        className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-black text-slate-700 shadow-sm transition hover:bg-slate-50"
                                    >
                                        <X size={17} />
                                        Clear search
                                    </button>
                                </div>
                            ) : (
                                filters.stage !== 'all' && (
                                    <button
                                        type="button"
                                        onClick={() => showList('all', '')}
                                        className="mt-6 inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-black text-slate-700 shadow-sm transition hover:bg-slate-50"
                                    >
                                        Show all preorders
                                    </button>
                                )
                            )}
                        </div>
                    ) : (
                        <>
                            <TableScroll stickyActions>
                                <table className="w-full min-w-225">
                                    <thead className="bg-slate-50">
                                        <tr>
                                            <TableHeading>Product</TableHeading>
                                            <TableHeading>Stage</TableHeading>
                                            <TableHeading>Date</TableHeading>
                                            <TableHeading>
                                                Per Size / Color
                                            </TableHeading>
                                            <TableHeading align="right">
                                                Students
                                            </TableHeading>
                                            <TableHeading align="right">
                                                Pieces
                                            </TableHeading>
                                            <TableHeading align="right">
                                                Actions
                                            </TableHeading>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {products.data.map((product) => (
                                            <PreorderTableRow
                                                key={product.id}
                                                product={product}
                                                today={today}
                                                onView={() =>
                                                    openDetails(product)
                                                }
                                            />
                                        ))}
                                    </tbody>
                                </table>
                            </TableScroll>

                            <Pagination
                                pagination={products}
                                itemName="products"
                            />
                        </>
                    )}
                </Panel>
            </div>

            <PreorderDetailsDialog
                open={viewingId !== null}
                // Another product's details (from before) count as loading.
                details={
                    details === null || details?.id === viewingId
                        ? details
                        : undefined
                }
                today={today}
                onClose={() => setViewingId(null)}
                onChangeDate={(product) => {
                    setViewingId(null);
                    setChanging(product);
                }}
                onMarkNotRestocked={setNotRestocking}
                onChanged={refreshDetails}
            />

            <PreorderCloseDateDialog
                product={changing}
                today={today}
                onClose={() => setChanging(null)}
            />

            <NotRestockedDialog
                target={notRestocking}
                onClose={() => setNotRestocking(null)}
                onDone={() => {
                    setNotRestocking(null);
                    refreshDetails();
                }}
            />
        </>
    );
}

/**
 * Back Orders only (panel revision A2, one line from the approved picture):
 * what waits for stock now, then how earlier back orders ended.
 */
function BackOrderLine({
    backOrders,
}: {
    backOrders: Record<
        'pending' | 'filled' | 'cancelled' | 'not_restocked',
        { pieces: number; buyers: number; sizes: number }
    >;
}) {
    const ended: {
        key: 'filled' | 'cancelled' | 'not_restocked';
        word: string;
        tone: string;
    }[] = [
        { key: 'filled', word: 'filled', tone: 'text-emerald-700' },
        { key: 'cancelled', word: 'cancelled', tone: 'text-red-700' },
        { key: 'not_restocked', word: 'not restocked', tone: 'text-slate-700' },
    ];

    return (
        <div
            data-test="back-order-line"
            className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-slate-200 bg-slate-50 px-5 py-2.5 text-sm font-bold text-slate-500"
        >
            <span className="text-amber-700">
                Waiting for stock:{' '}
                <b className="font-black">
                    {formatUnits(backOrders.pending.pieces, 'Piece')}
                </b>
            </span>
            <span className="h-4 w-px bg-slate-300" aria-hidden />
            <span>Earlier back orders:</span>
            {ended.map((outcome) => (
                <span key={outcome.key}>
                    <b className={cn('font-black', outcome.tone)}>
                        {backOrders[outcome.key].pieces.toLocaleString('en-PH')}
                    </b>{' '}
                    {outcome.word}
                </span>
            ))}
        </div>
    );
}

/** One product: photo and name, stage, its date, sizes, totals, View Details. */
function PreorderTableRow({
    product,
    today,
    onView,
}: {
    product: PreorderProductSummary;
    today: string;
    onView: () => void;
}) {
    const withPreorders = product.variants.filter(
        (variant) => variant.pieces > 0,
    );
    const oneSize =
        product.variants.length === 1 && product.variants[0].label === null;

    return (
        <tr className="border-t border-slate-100 text-sm transition hover:bg-slate-50/70">
            <td className="px-4 py-4">
                <div className="flex items-center gap-3">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-slate-100 text-slate-300">
                        {product.photo_url ? (
                            <img
                                src={product.photo_url}
                                alt=""
                                className="h-full w-full object-cover"
                            />
                        ) : (
                            <ImageIcon size={18} />
                        )}
                    </div>
                    <p
                        className="max-w-36 truncate font-black text-slate-900"
                        title={product.name}
                    >
                        {product.name}
                    </p>
                </div>
            </td>
            <td className="px-4 py-4">
                <PreorderStageBadge stage={product.stage} />
            </td>
            <td className="min-w-32 px-4 py-4">
                <PreorderWhen product={product} today={today} />
            </td>
            <td className="px-4 py-4">
                {withPreorders.length === 0 ? (
                    <span className="text-slate-400">No preorders yet</span>
                ) : oneSize ? (
                    <span className="text-slate-600">One size</span>
                ) : (
                    <div className="flex max-w-48 flex-wrap gap-1.5">
                        {withPreorders.map((variant) => (
                            <span
                                key={variant.id}
                                className="rounded-lg bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-700"
                            >
                                {variant.label}{' '}
                                <span className="text-slate-900">
                                    {variant.pieces}
                                </span>
                            </span>
                        ))}
                    </div>
                )}
            </td>
            <td className="px-4 py-4 text-right font-bold text-slate-700">
                {product.students_count.toLocaleString('en-PH')}
            </td>
            <td
                className={cn(
                    'px-4 py-4 text-right text-base font-black',
                    product.stage === 'to_order' || product.stage === 'sold_out'
                        ? 'text-amber-700'
                        : 'text-slate-900',
                )}
            >
                {formatUnits(product.pieces_total, 'Piece')}
                {product.stage !== 'arrived' && (
                    <span className="block text-xs font-bold text-emerald-700">
                        {product.paid_pieces} paid
                    </span>
                )}
            </td>
            <td className="px-4 py-4 text-right">
                <button
                    type="button"
                    onClick={onView}
                    className="inline-flex h-10 items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3.5 text-sm font-black whitespace-nowrap text-blue-700 transition hover:bg-blue-100"
                >
                    <Eye size={15} />
                    View Details
                </button>
            </td>
        </tr>
    );
}
