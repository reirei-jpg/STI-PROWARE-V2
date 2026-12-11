import { useHttp } from '@inertiajs/react';
import { ChevronDown, History } from 'lucide-react';
import { Fragment, useEffect, useState } from 'react';
import ProductStockController from '@/actions/App/Http/Controllers/ProductStockController';
import { LINE_BUTTON, StatusTag, Tabs } from '@/components/new-look';
import type { StatusTone } from '@/components/new-look';
import {
    WINDOW,
    WindowFailed,
    WindowLoading,
    WindowTable,
    WindowTop,
} from '@/components/new-look-window';
import { productSummary } from '@/components/stock-products-box';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/dialog';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { formatDateOrdered } from '@/lib/format';
import { formatUnits } from '@/lib/units';
import { cn } from '@/lib/utils';
import { groupVariants } from '@/lib/variant-groups';
import type { VariantGroup } from '@/lib/variant-groups';
import type {
    Paginated,
    StockMovementRow,
    StockProduct,
    StockProductRow,
    StockVariant,
} from '@/types';

/** What the Stock History window shows. */
export type ProductHistory = {
    /** The product's row in the list (for the window's top). */
    row: StockProductRow | null;
    product: StockProduct;
    variants: StockVariant[];
    /** The size shown; null for every size. */
    variant: number | null;
    movements: Paginated<StockMovementRow>;
};

/** What was asked for: one size (null for every size) and the page. */
export type HistoryAsked = { variant: number | null; page: number };

/** More sizes than this are chosen from a list instead of a row. */
const MOST_IN_A_ROW = 8;

/** The same words as Stock Movements, with their colours. */
const entries: Record<string, { label: string; tone: StatusTone }> = {
    delivery: { label: 'Received', tone: 'green' },
    sale: { label: 'Sale', tone: 'blue' },
    order_cancelled: { label: 'Order Cancelled', tone: 'red' },
    release_undone: { label: 'Release Undone', tone: 'grey' },
    converted_to_held: { label: 'Reserved for Order', tone: 'grey' },
    free_promo: { label: 'Issued Free', tone: 'amber' },
    correction: { label: 'Adjustment', tone: 'grey' },
};

/**
 * The Stock History window opened in place (1 Dec 2026), e.g. from a
 * product on Products: the same window as Stock In > Stock History, loading
 * its own data, without leaving the page.
 */
export default function StockHistoryDialog({
    productId,
    onClose,
}: {
    /** The product to show; null when closed. */
    productId: number | null;
    onClose: () => void;
}) {
    const http = useHttp<Record<string, never>, ProductHistory>({});
    const [history, setHistory] = useState<ProductHistory | null>(null);
    const [asked, setAsked] = useState<HistoryAsked>({
        variant: null,
        page: 1,
    });
    const [loading, setLoading] = useState(false);
    const [failed, setFailed] = useState(false);

    const load = (id: number, next: HistoryAsked) => {
        const failedToLoad = () => {
            setFailed(true);

            return false;
        };

        setAsked(next);
        setFailed(false);
        setLoading(true);
        // The product's data address, with the size and page asked for.
        const url = ProductStockController.show(id, {
            query: {
                variant: next.variant ?? undefined,
                page: next.page > 1 ? next.page : undefined,
            },
        }).url;

        void http
            .get(url, {
                onSuccess: (response) => setHistory(response),
                onHttpException: failedToLoad,
                onNetworkError: failedToLoad,
            })
            .catch(failedToLoad)
            .finally(() => setLoading(false));
    };

    useEffect(() => {
        if (productId === null) {
            return;
        }

        setHistory(null);
        load(productId, { variant: null, page: 1 });
        // Load once per opened product; http changes on every render.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [productId]);

    // Another product's history (from before) counts as loading.
    const shown =
        productId !== null && history?.product.id === productId
            ? history
            : null;

    return (
        <StockHistoryWindow
            open={productId !== null}
            row={shown?.row ?? null}
            history={shown}
            asked={asked}
            loading={loading}
            failed={failed}
            onAsk={(next) => productId !== null && load(productId, next)}
            onClose={onClose}
        />
    );
}

/**
 * The window (the new look, 11 Dec 2026, from the approved pictures): the
 * product's sizes with their pieces, each a filter, and every change to its
 * stock, newest first, 10 at a time.
 */
export function StockHistoryWindow({
    open,
    row,
    history,
    asked,
    loading,
    failed,
    onAsk,
    onClose,
}: {
    open: boolean;
    /** The product, for the window's top; null until it is known. */
    row: StockProductRow | null;
    history: ProductHistory | null;
    asked: HistoryAsked;
    loading: boolean;
    failed: boolean;
    onAsk: (next: HistoryAsked) => void;
    onClose: () => void;
}) {
    const movements = history?.movements ?? null;

    return (
        <Dialog open={open} onOpenChange={(isOpen) => !isOpen && onClose()}>
            <DialogContent className={cn(WINDOW, 'sm:max-w-5xl')}>
                <WindowTop
                    icon={History}
                    title={
                        row ? `Stock History · ${row.name}` : 'Stock History'
                    }
                    detail={
                        row
                            ? productSummary(row)
                            : 'Every change to the stock, newest first.'
                    }
                />

                {failed ? (
                    <WindowFailed
                        title="The stock history could not be loaded"
                        onRetry={() => onAsk(asked)}
                    />
                ) : history === null ? (
                    <WindowLoading text="Loading the stock history..." />
                ) : (
                    <HistoryBody
                        history={history}
                        asked={asked}
                        loading={loading}
                        onAsk={onAsk}
                    />
                )}

                <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-6 py-3.5">
                    <p
                        role="status"
                        data-test="history-count"
                        className="text-sm text-slate-500"
                    >
                        {!failed &&
                            movements !== null &&
                            movements.total > 0 &&
                            `${movements.from}–${movements.to} of ${movements.total.toLocaleString('en-PH')} ${movements.total === 1 ? 'entry' : 'entries'}`}
                    </p>
                    <div className="flex gap-2">
                        {!failed &&
                            movements !== null &&
                            movements.last_page > 1 && (
                                <>
                                    <button
                                        type="button"
                                        data-test="history-previous"
                                        disabled={
                                            loading ||
                                            movements.current_page <= 1
                                        }
                                        onClick={() =>
                                            onAsk({
                                                ...asked,
                                                page:
                                                    movements.current_page - 1,
                                            })
                                        }
                                        className={FOOT_BUTTON}
                                    >
                                        Previous
                                    </button>
                                    <button
                                        type="button"
                                        data-test="history-next"
                                        disabled={
                                            loading ||
                                            movements.current_page >=
                                                movements.last_page
                                        }
                                        onClick={() =>
                                            onAsk({
                                                ...asked,
                                                page:
                                                    movements.current_page + 1,
                                            })
                                        }
                                        className={FOOT_BUTTON}
                                    >
                                        Next
                                    </button>
                                </>
                            )}
                        <DialogClose className={FOOT_BUTTON}>Close</DialogClose>
                    </div>
                </footer>
            </DialogContent>
        </Dialog>
    );
}

const FOOT_BUTTON = cn(
    LINE_BUTTON,
    'h-9.5 px-4 text-sm disabled:pointer-events-none disabled:opacity-45',
);

function HistoryBody({
    history,
    asked,
    loading,
    onAsk,
}: {
    history: ProductHistory;
    asked: HistoryAsked;
    loading: boolean;
    onAsk: (next: HistoryAsked) => void;
}) {
    const { product, variants, movements } = history;
    const groups = groupVariants(variants);
    // Each size's name inside its group, by its full name in the entries.
    const names = new Map(
        groups.flatMap((group) =>
            group.items.map(({ variant, label }) => [
                variant.label,
                { label, group: group.name },
            ]),
        ),
    );

    return (
        <div className="min-h-0 flex-1 space-y-3.5 overflow-y-auto px-6 py-4">
            {product.has_options && (
                <VariantChoice
                    groups={groups}
                    total={product.stock_on_hand}
                    chosen={asked.variant}
                    loading={loading}
                    onChoose={(variant) => onAsk({ variant, page: 1 })}
                />
            )}

            <div
                aria-busy={loading}
                className={cn('transition-opacity', loading && 'opacity-50')}
            >
                {movements.data.length === 0 ? (
                    <div
                        data-test="no-entries"
                        className="rounded-[14px] border border-slate-200 px-6 py-12 text-center"
                    >
                        <p className="text-base font-semibold">
                            No change to this stock yet
                        </p>
                        <p className="mt-1 text-sm text-slate-500">
                            Pieces received, sold, issued free or adjusted
                            appear here.
                        </p>
                    </div>
                ) : (
                    <WindowTable
                        className="min-w-190"
                        headings={
                            <>
                                <th>Date</th>
                                {product.has_options && <th>Variant</th>}
                                <th>Entry</th>
                                <th className="text-right">Pieces</th>
                                <th className="text-right">Balance</th>
                                <th>Recorded By</th>
                            </>
                        }
                    >
                        {movements.data.map((movement) => {
                            const name = names.get(movement.variant_label);

                            return (
                                <tr
                                    key={movement.id}
                                    data-test="history-row"
                                    className="border-t border-slate-100 align-top [&>td]:px-3.5 [&>td]:py-2.25"
                                >
                                    <td className="whitespace-nowrap">
                                        <When at={movement.created_at} />
                                    </td>
                                    {product.has_options && (
                                        <td>
                                            <span className="block font-semibold whitespace-nowrap">
                                                {name?.label ??
                                                    movement.variant_label}
                                            </span>
                                            {name?.group && (
                                                <span className="block text-[13px] text-slate-500">
                                                    {name.group}
                                                </span>
                                            )}
                                        </td>
                                    )}
                                    <td>
                                        <Entry movement={movement} />
                                    </td>
                                    <td
                                        className={cn(
                                            'text-right font-semibold whitespace-nowrap',
                                            movement.quantity > 0
                                                ? 'text-green-700'
                                                : 'text-red-700',
                                        )}
                                    >
                                        {movement.quantity > 0 ? '+' : '−'}
                                        {Math.abs(
                                            movement.quantity,
                                        ).toLocaleString('en-PH')}
                                    </td>
                                    <td className="text-right whitespace-nowrap">
                                        {formatUnits(
                                            movement.balance_after,
                                            'Piece',
                                        )}
                                    </td>
                                    <td className="whitespace-nowrap">
                                        {movement.recorded_by ?? '—'}
                                    </td>
                                </tr>
                            );
                        })}
                    </WindowTable>
                )}
            </div>
        </div>
    );
}

/** A size's pieces: red when none are left, amber when low. */
function Pieces({ variant }: { variant: StockVariant }) {
    return (
        <span
            className={cn(
                'tabular-nums',
                variant.stock_on_hand <= 0
                    ? 'text-red-700'
                    : variant.reorder?.status === 'reorder' && 'text-amber-700',
            )}
        >
            {formatUnits(variant.stock_on_hand, 'Piece')}
        </span>
    );
}

/**
 * The sizes to choose from, with their pieces: one row of them, or a list
 * when they are many or are grouped by Program (or another option).
 */
function VariantChoice({
    groups,
    total,
    chosen,
    loading,
    onChoose,
}: {
    groups: VariantGroup<StockVariant>[];
    total: number;
    chosen: number | null;
    loading: boolean;
    onChoose: (variant: number | null) => void;
}) {
    const items = groups.flatMap((group) =>
        group.items.map((item) => ({ ...item, group: group.name })),
    );
    const all = formatUnits(total, 'Piece');

    if (items.length <= MOST_IN_A_ROW && groups[0]?.name == null) {
        return (
            <Tabs
                label="Variant"
                testId="variant"
                options={[
                    { value: 'all', label: 'All', extra: <span>{all}</span> },
                    ...items.map(({ variant, label }) => ({
                        value: String(variant.id),
                        label,
                        extra: <Pieces variant={variant} />,
                    })),
                ]}
                value={chosen === null ? 'all' : String(chosen)}
                onChange={(value) =>
                    !loading && onChoose(value === 'all' ? null : Number(value))
                }
            />
        );
    }

    const shown = items.find(({ variant }) => variant.id === chosen);
    const choice = (on: boolean) =>
        cn(
            'cursor-pointer justify-between gap-4 rounded-lg px-2.5 py-2 text-sm focus:bg-slate-100 focus:text-slate-950',
            on && 'bg-slate-100 font-medium',
        );

    return (
        <DropdownMenu>
            <DropdownMenuTrigger
                disabled={loading}
                data-test="variant-list"
                aria-label="Choose a variant"
                className="flex h-9.5 w-full max-w-100 items-center gap-2.5 rounded-[9px] border border-slate-200 bg-white px-3 text-left text-sm font-medium shadow-[0_1px_2px_rgba(15,23,42,0.05)] transition outline-none hover:border-slate-300 hover:bg-slate-50 focus-visible:border-[#16397f] focus-visible:ring-4 focus-visible:ring-blue-100 disabled:cursor-wait data-[state=open]:border-[#16397f] data-[state=open]:ring-4 data-[state=open]:ring-blue-100"
            >
                <span className="min-w-0 flex-1 truncate">
                    {shown
                        ? [shown.group, shown.label].filter(Boolean).join(' · ')
                        : 'All variants'}
                </span>
                <span className="shrink-0 text-slate-500">
                    {shown ? <Pieces variant={shown.variant} /> : all}
                </span>
                <ChevronDown size={16} className="shrink-0 text-slate-500" />
            </DropdownMenuTrigger>
            <DropdownMenuContent
                align="start"
                className="max-h-[min(25rem,var(--radix-dropdown-menu-content-available-height))] w-(--radix-dropdown-menu-trigger-width) overflow-y-auto rounded-xl border-slate-200 p-1.5 shadow-[0_18px_40px_-12px_rgba(15,23,42,0.35)]"
            >
                <DropdownMenuItem
                    data-test="variant-all"
                    onSelect={() => chosen !== null && onChoose(null)}
                    className={choice(chosen === null)}
                >
                    All variants
                    <span className="text-slate-500">{all}</span>
                </DropdownMenuItem>
                {groups.map((group) => (
                    <Fragment key={group.name ?? 'all'}>
                        {group.name && (
                            <DropdownMenuLabel className="px-2.5 pt-2 pb-1 text-[13px] font-semibold text-[#0b1f4d]">
                                {group.name}
                            </DropdownMenuLabel>
                        )}
                        {group.items.map(({ variant, label }) => (
                            <DropdownMenuItem
                                key={variant.id}
                                data-test={`variant-${variant.id}`}
                                onSelect={() =>
                                    chosen !== variant.id &&
                                    onChoose(variant.id)
                                }
                                className={cn(
                                    choice(chosen === variant.id),
                                    group.name && 'pl-5',
                                )}
                            >
                                {label}
                                <Pieces variant={variant} />
                            </DropdownMenuItem>
                        ))}
                    </Fragment>
                ))}
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

/** The day, with the time under it. */
export function When({ at }: { at: string | null }) {
    if (at === null) {
        return <>—</>;
    }

    return (
        <>
            <span className="block">{formatDateOrdered(at)}</span>
            <span className="block text-[13px] text-slate-500">
                {new Date(at).toLocaleTimeString('en-PH', {
                    hour: 'numeric',
                    minute: '2-digit',
                })}
            </span>
        </>
    );
}

/**
 * What happened, in the words of Stock Movements: "Adjustment · Recount"
 * with what was typed under it, "Received" with the eStore order and
 * receipt, or "Sale" with the order and buyer.
 */
function Entry({ movement }: { movement: StockMovementRow }) {
    const entry = entries[movement.type];
    const detail = [
        movement.order &&
            `${movement.order.number} · ${movement.order.student_name}`,
        movement.delivery?.order_number &&
            `Order #${movement.delivery.order_number}`,
        movement.delivery?.sales_invoice_number &&
            `SI # ${movement.delivery.sales_invoice_number}`,
        // Pieces given free say who received them; the rest is as typed.
        movement.note &&
            (entry?.label === 'Issued Free'
                ? movement.note
                : `“${movement.note}”`),
    ].filter(Boolean);

    return (
        <>
            <StatusTag tone={entry?.tone ?? 'grey'}>
                {entry?.label ?? movement.type_label}
                {movement.reason_label && ` · ${movement.reason_label}`}
            </StatusTag>
            {detail.length > 0 && (
                <span className="mt-0.75 block text-[13px] break-words text-slate-500">
                    {detail.join(' · ')}
                </span>
            )}
        </>
    );
}
