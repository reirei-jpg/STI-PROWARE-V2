import { Head, router, usePage } from '@inertiajs/react';
import {
    Eye,
    Gift,
    History,
    PackagePlus,
    SearchX,
    ShoppingBag,
    SlidersHorizontal,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import StockMovementController from '@/actions/App/Http/Controllers/StockMovementController';
import ChooseDates from '@/components/choose-dates';
import InputError from '@/components/input-error';
import {
    BOX,
    Cards,
    ExportButton,
    FigureCard,
    LINE_BUTTON,
    NothingHere,
    PageTop,
    SearchBar,
    SOLID_BUTTON,
    StatusTag,
    Tabs,
} from '@/components/new-look';
import type { StatusTone } from '@/components/new-look';
import { WINDOW, WindowTop } from '@/components/new-look-window';
import Pagination from '@/components/pagination';
import { TableScroll } from '@/components/panel';
import { reportPeriods } from '@/components/report-period-bar';
import type { ReportPeriod } from '@/components/report-period-bar';
import StockHistoryDialog, { When } from '@/components/stock-history-dialog';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/dialog';
import { formatDateTime } from '@/lib/format';
import { counted, formatUnits } from '@/lib/units';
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
    /** The buyer of a sale or cancelled order. */
    buyer: string | null;
    /** An adjustment's reason, e.g. Recount. */
    reason_label: string | null;
    /** What was typed, or who got a free piece. */
    details: string | null;
    note: string | null;
    recorded_by: string | null;
};

type GroupCount = {
    entries: number;
    pieces: number;
    added: number;
    removed: number;
};

type Filters = ReportPeriod & { group: Group | null; search: string | null };

const cards: { value: Group; label: string; icon: LucideIcon }[] = [
    { value: 'received', label: 'Received', icon: PackagePlus },
    { value: 'sold', label: 'Sold', icon: ShoppingBag },
    { value: 'free', label: 'Issued Free', icon: Gift },
    { value: 'adjusted', label: 'Adjustments', icon: SlidersHorizontal },
];

/** The same colours as the Stock History window; any other entry is grey. */
const tones: Record<string, StatusTone> = {
    Received: 'green',
    Sale: 'blue',
    'Order Cancelled': 'red',
    'Issued Free': 'amber',
};

const SEARCH_LABEL = 'Search product, item code or note';

/** Where the entry came from: the order, or the SI # and DR # of a delivery. */
const referenceParts = (row: Entry): string[] =>
    row.reference?.split(' · ') ?? [];

/** "M · PRWB01-01-M", under the product's name. */
const variantLine = (row: Entry): string =>
    [row.variant_label, row.item_code].filter(Boolean).join(' · ');

/**
 * Stock Movements (the new look, 11 Dec 2026, from the approved pictures):
 * every stock entry in the period, newest first, with the balance after it
 * and who recorded it. The cards choose the kind of entry (clicked again:
 * every entry); then in one box the period, the search with Export to Excel,
 * and the list. View shows the entry in full, with its Stock History.
 */
export default function StockMovements({
    rows,
    counts,
    filters,
}: {
    rows: Paginated<Entry>;
    counts: Record<Group, GroupCount>;
    filters: Filters;
}) {
    const { errors } = usePage<{ errors: Record<string, string> }>().props;
    const [search, setSearch] = useState(filters.search ?? '');
    const [loading, setLoading] = useState(false);
    const [viewing, setViewing] = useState<Entry | null>(null);
    const [opened, setOpened] = useState<'entry' | 'history' | null>(null);
    const firstRender = useRef(true);

    const query = (next: Partial<Filters> = {}): Record<string, string> => {
        const merged = { ...filters, ...next };
        const values: Record<string, string> = {};

        // All Time is the default, so it stays out of the address.
        if (merged.period !== 'all') {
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
            onStart: () => setLoading(true),
            onFinish: () => setLoading(false),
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

    const view = (row: Entry) => {
        setViewing(row);
        setOpened('entry');
    };

    return (
        <>
            <Head title="Stock Movements" />

            <EntryWindow
                open={opened === 'entry'}
                row={viewing}
                onHistory={() => setOpened('history')}
                onClose={() => setOpened(null)}
            />
            {/* Closed again, it goes back to the entry it was opened from. */}
            <StockHistoryDialog
                productId={
                    opened === 'history' ? (viewing?.product_id ?? null) : null
                }
                onClose={() => setOpened('entry')}
            />

            <div className="space-y-3.5">
                <PageTop title="Stock Movements" />

                <Cards>
                    {cards.map((card) => {
                        const active = filters.group === card.value;
                        const count = counts[card.value];

                        return (
                            <FigureCard
                                key={card.value}
                                label={card.label}
                                value={
                                    card.value === 'adjusted' &&
                                    count.entries > 0 ? (
                                        <TakenAndAdded
                                            count={count}
                                            coloured={!active}
                                        />
                                    ) : (
                                        formatUnits(count.pieces, 'Piece')
                                    )
                                }
                                detail={counted(
                                    count.entries,
                                    'entry',
                                    'entries',
                                )}
                                icon={card.icon}
                                active={active}
                                testId={`card-${card.value}`}
                                // The chosen card clicked again shows every entry.
                                onClick={() =>
                                    show({ group: active ? null : card.value })
                                }
                            />
                        );
                    })}
                </Cards>

                <section className={BOX}>
                    <div className="space-y-3 px-4.5 py-3">
                        <div className="relative flex max-w-full flex-wrap items-center gap-2">
                            <Tabs
                                label="Period"
                                options={reportPeriods}
                                value={
                                    filters.period === 'custom'
                                        ? null
                                        : filters.period
                                }
                                testId="period"
                                onChange={(period) => show({ period })}
                            />
                            <ChooseDates
                                filters={filters}
                                maxDays={null}
                                onChange={show}
                            />
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <SearchBar
                                value={search}
                                onChange={setSearch}
                                loading={loading}
                                found={
                                    isSameSearch(search, filters.search)
                                        ? rows.total
                                        : null
                                }
                                maxLength={120}
                                placeholder={SEARCH_LABEL}
                                label={SEARCH_LABEL}
                            />
                            <ExportButton
                                href={
                                    StockMovementController.export({
                                        query: query(),
                                    }).url
                                }
                                nothing={
                                    rows.total === 0
                                        ? 'Nothing to export.'
                                        : null
                                }
                                testId="export"
                            />
                        </div>
                        <InputError
                            message={
                                errors.search ??
                                errors.date_from ??
                                errors.date_to
                            }
                        />
                    </div>

                    <div
                        aria-busy={loading}
                        className={cn(
                            'overflow-hidden rounded-b-[21px] border-t border-slate-200 transition-opacity',
                            loading && 'pointer-events-none opacity-50',
                        )}
                    >
                        {rows.data.length === 0 ? (
                            <EmptyList
                                filters={filters}
                                onClearSearch={() => {
                                    setSearch('');
                                    show({ search: null });
                                }}
                            />
                        ) : (
                            <TableScroll
                                stickyActions
                                className="max-h-none [&_tbody_td:last-child]:shadow-none [&_tbody_tr:hover_td:last-child]:bg-slate-50 [&_thead_th]:shadow-none"
                            >
                                <table className="w-full min-w-230 text-sm tabular-nums">
                                    <thead>
                                        <tr className="text-left text-[13px] text-slate-500 [&>th]:px-3.5 [&>th]:py-2.25 [&>th]:font-medium [&>th]:whitespace-nowrap [&>th:first-child]:pl-4.5 [&>th:last-child]:pr-4.5">
                                            <th>Date</th>
                                            <th>Product</th>
                                            <th>Entry</th>
                                            <th className="text-right">
                                                Pieces
                                            </th>
                                            <th className="text-right">
                                                Balance
                                            </th>
                                            <th>Reference</th>
                                            <th>Recorded By</th>
                                            <th>
                                                <span className="sr-only">
                                                    View
                                                </span>
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {rows.data.map((row) => (
                                            <EntryLine
                                                key={row.id}
                                                row={row}
                                                onView={() => view(row)}
                                            />
                                        ))}
                                    </tbody>
                                </table>
                            </TableScroll>
                        )}
                        <Pagination pagination={rows} itemName="entries" />
                    </div>
                </section>
            </div>
        </>
    );
}

StockMovements.layout = { newLook: true };

/** Adjustments take out and add pieces, shown apart: "−451 / +4 pcs". */
function TakenAndAdded({
    count,
    coloured,
}: {
    count: GroupCount;
    /** Red and green; not on the chosen card, where the figure is yellow. */
    coloured: boolean;
}) {
    return (
        <>
            <span className={cn(coloured && 'text-red-700')}>
                −{count.removed.toLocaleString('en-PH')}
            </span>
            <span className={cn(coloured && 'text-slate-300')}>{' / '}</span>
            <span className={cn(coloured && 'text-green-700')}>
                +{count.added.toLocaleString('en-PH')}
            </span>
            {' pcs'}
        </>
    );
}

/** One entry: when, the product, what happened, the pieces and balance, where it came from, who recorded it and View. */
function EntryLine({ row, onView }: { row: Entry; onView: () => void }) {
    const [reference, ...more] = referenceParts(row);
    const underReference = row.buyer ?? more.join(' · ');

    return (
        <tr
            data-test="entry-row"
            onClick={onView}
            className="cursor-pointer border-t border-slate-200 align-top transition hover:bg-slate-50 [&>td]:px-3.5 [&>td]:py-2.25 [&>td:first-child]:pl-4.5 [&>td:last-child]:pr-4.5"
        >
            <td className="whitespace-nowrap">
                <When at={row.created_at} />
            </td>
            <td className="min-w-44">
                <span className="block font-semibold">{row.product_name}</span>
                <span className="block text-[13px] text-slate-500">
                    {variantLine(row)}
                </span>
            </td>
            <td className="max-w-60">
                <EntryTag row={row} />
                {row.details && (
                    <span
                        className="mt-0.75 line-clamp-2 text-[13px] break-words text-slate-500"
                        title={row.details}
                    >
                        {row.group === 'adjusted'
                            ? `“${row.details}”`
                            : row.details}
                    </span>
                )}
            </td>
            <td className="text-right whitespace-nowrap">
                <Pieces quantity={row.quantity} />
            </td>
            <td className="text-right whitespace-nowrap">
                {formatUnits(row.balance_after, 'Piece')}
            </td>
            <td className="whitespace-nowrap">
                {reference ?? <span className="text-slate-400">—</span>}
                {underReference && (
                    <span
                        className="block max-w-40 truncate text-[13px] text-slate-500"
                        title={underReference}
                    >
                        {underReference}
                    </span>
                )}
            </td>
            <td className="whitespace-nowrap">{row.recorded_by ?? '—'}</td>
            <td className="text-right">
                <button
                    type="button"
                    data-test="view-entry"
                    onClick={(event) => {
                        event.stopPropagation();
                        onView();
                    }}
                    aria-label={`View the entry of ${row.product_name}`}
                    className={cn(SOLID_BUTTON, 'h-8 px-3 text-[13px]')}
                >
                    <Eye size={14} />
                    <span className="hidden sm:inline">View</span>
                </button>
            </td>
        </tr>
    );
}

/** "Sale", "Adjustment · Recount". */
function EntryTag({ row }: { row: Entry }) {
    return (
        <StatusTag tone={tones[row.type_label] ?? 'grey'}>
            {row.type_label}
            {row.reason_label && ` · ${row.reason_label}`}
        </StatusTag>
    );
}

/** "−2" in red, "+10" in green. */
function Pieces({ quantity }: { quantity: number }) {
    return (
        <span
            className={cn(
                'font-semibold',
                quantity < 0 ? 'text-red-700' : 'text-green-700',
            )}
        >
            {quantity < 0 ? '−' : '+'}
            {Math.abs(quantity).toLocaleString('en-PH')}
        </span>
    );
}

/** One stock entry in full, with a way to the product's Stock History. */
function EntryWindow({
    open,
    row,
    onHistory,
    onClose,
}: {
    open: boolean;
    /** Kept while the window closes, so it does not go empty first. */
    row: Entry | null;
    onHistory: () => void;
    onClose: () => void;
}) {
    return (
        <Dialog
            open={open && row !== null}
            onOpenChange={(isOpen) => !isOpen && onClose()}
        >
            <DialogContent className={cn(WINDOW, 'sm:max-w-160')}>
                {row && (
                    <>
                        <WindowTop
                            icon={History}
                            title={`Stock Entry · ${row.product_name}`}
                            detail={variantLine(row)}
                        />

                        <div className="min-h-0 overflow-y-auto px-6 py-4.5">
                            <dl
                                data-test="entry-facts"
                                className="divide-y divide-slate-100 overflow-hidden rounded-[14px] border border-slate-200 text-sm tabular-nums"
                            >
                                <Fact label="Entry">
                                    <EntryTag row={row} />
                                </Fact>
                                <Details row={row} />
                                <Fact label="Pieces">
                                    <Pieces quantity={row.quantity} />
                                </Fact>
                                <Fact label="Balance After">
                                    {formatUnits(row.balance_after, 'Piece')}
                                </Fact>
                                {referenceParts(row).map((part) => {
                                    // "SI # 123" and "DR # 456" of a delivery; else the order.
                                    const [, paper, number] =
                                        /^(SI #|DR #) (.+)$/.exec(part) ?? [];

                                    return (
                                        <Fact
                                            key={part}
                                            label={paper ?? 'Order'}
                                        >
                                            {number ?? part}
                                        </Fact>
                                    );
                                })}
                                {row.buyer && (
                                    <Fact label="Buyer">{row.buyer}</Fact>
                                )}
                                <Fact label="Date">
                                    {formatDateTime(row.created_at)}
                                </Fact>
                                <Fact label="Recorded By">
                                    {row.recorded_by ?? '—'}
                                </Fact>
                            </dl>
                        </div>

                        <footer className="flex flex-wrap justify-end gap-2 border-t border-slate-200 px-6 py-3.5">
                            <button
                                type="button"
                                data-test="open-history"
                                onClick={onHistory}
                                className={cn(
                                    SOLID_BUTTON,
                                    'h-9.5 px-4 text-sm',
                                )}
                            >
                                <History size={16} />
                                Stock History
                            </button>
                            <DialogClose
                                className={cn(
                                    LINE_BUTTON,
                                    'h-9.5 px-4 text-sm',
                                )}
                            >
                                Close
                            </DialogClose>
                        </footer>
                    </>
                )}
            </DialogContent>
        </Dialog>
    );
}

/** What was typed with the entry, or who the free piece was issued to. */
function Details({ row }: { row: Entry }) {
    if (!row.details) {
        return null;
    }

    if (row.group === 'adjusted') {
        return <Fact label="Reason Given">{row.details}</Fact>;
    }

    const recipient = /^Issued to (.+)$/.exec(row.details)?.[1];

    return (
        <Fact label={recipient ? 'Issued To' : 'Note'}>
            {recipient ?? row.details}
        </Fact>
    );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div className="flex items-start justify-between gap-6 px-4 py-2.5">
            <dt className="shrink-0 text-slate-500">{label}</dt>
            <dd className="min-w-0 text-right font-medium break-words">
                {children}
            </dd>
        </div>
    );
}

/** The message shown when the list is empty. */
function EmptyList({
    filters,
    onClearSearch,
}: {
    filters: Filters;
    onClearSearch: () => void;
}) {
    if (filters.search) {
        return (
            <NothingHere
                icon={SearchX}
                title={`No entries match "${filters.search}"`}
                detail="Check the words typed, or choose another card or period."
            >
                <button
                    type="button"
                    data-test="clear-search"
                    onClick={onClearSearch}
                    className={cn(SOLID_BUTTON, 'mt-4 h-9 px-3.75 text-sm')}
                >
                    Clear search
                </button>
            </NothingHere>
        );
    }

    if (filters.group === null && filters.period === 'all') {
        return (
            <NothingHere
                icon={History}
                title="No stock entries yet"
                detail="Pieces received, sold, issued free or adjusted appear here."
            />
        );
    }

    return (
        <NothingHere
            icon={History}
            title="No stock entries here"
            detail="Choose another card or period, or All Time."
        />
    );
}
