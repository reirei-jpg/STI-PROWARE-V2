import { Head, Link, router, useRemember } from '@inertiajs/react';
import {
    ArrowLeft,
    ArrowDown,
    CalendarClock,
    Check,
    Heart,
    ImageIcon,
} from 'lucide-react';
import { useState } from 'react';
import WishlistController from '@/actions/App/Http/Controllers/WishlistController';
import ConfirmDialog from '@/components/confirm-dialog';
import { showToast } from '@/components/flash-popup';
import { usePreorder } from '@/components/preorder-dialog';
import { PriceLines, saleDiscount } from '@/components/storefront-tile';
import WishlistSelection, { totalsOf } from '@/components/wishlist-selection';
import { formatDateOrdered, formatPeso } from '@/lib/format';
import { cn } from '@/lib/utils';
import { canTick, startingLine } from '@/lib/wishlist-lines';
import type { WishlistLine, WishlistLines } from '@/lib/wishlist-lines';
import { home } from '@/routes';
import type { WishlistRow } from '@/types';

const TONES: Record<WishlistRow['status_tone'], string> = {
    green: 'text-emerald-700',
    amber: 'text-amber-700',
    red: 'text-red-600',
    blue: 'text-amber-700',
    slate: 'text-slate-500',
};

/** It has a Preorder button: a preorder item, or its saved size is out of stock. */
const canPreorder = (item: WishlistRow) => !item.can_buy && item.can_preorder;

const FILTERS: {
    value: string;
    label: string;
    has: (item: WishlistRow) => boolean;
    empty: string;
}[] = [
    { value: 'all', label: 'All', has: () => true, empty: '' },
    {
        value: 'on_sale',
        label: 'On Sale',
        has: (item) => item.on_sale,
        empty: 'None of your wishlist items are on sale right now.',
    },
    {
        value: 'available',
        label: 'Available',
        has: canTick,
        empty: 'None of your wishlist items are in stock right now.',
    },
    {
        value: 'preorder',
        label: 'Preorder',
        has: canPreorder,
        empty: 'None of your wishlist items are open for preorder right now.',
    },
];

/**
 * My Wishlist (9 Dec 2026, the user's chosen design): the saved items as
 * cards to tick, newest first. Each ticked item's size, color and quantity
 * is chosen beside them (WishlistSelection), then all go to the cart with
 * one button. A preorder item cannot be ticked; it has its own Preorder
 * button. Nothing is held: anyone can buy them. Items added to the cart stay
 * in the wishlist until they are ordered (or preordered) or removed.
 */
export default function Wishlist({ items }: { items: WishlistRow[] }) {
    const preorder = usePreorder();
    const [filterValue, setFilterValue] = useState('all');
    const [lines, setLines] = useRemember<WishlistLines>({}, 'wishlist-lines');
    const [editingId, setEditingId] = useState<number | null>(null);
    const [refused, setRefused] = useState<Record<number, string>>({});
    const [adding, setAdding] = useState(false);
    // The items the "Remove?" question is about; the last ones stay while it closes.
    const [removing, setRemoving] = useState<WishlistRow[]>([]);
    const [asking, setAsking] = useState(false);
    const [busy, setBusy] = useState(false);

    const filter =
        FILTERS.find((each) => each.value === filterValue) ?? FILTERS[0];
    const shown = items.filter(filter.has);
    const tickable = shown.filter(canTick);
    const selected = items
        .filter(canTick)
        .filter((item) => lines[item.id] !== undefined);
    const allTicked =
        tickable.length > 0 &&
        tickable.every((item) => lines[item.id] !== undefined);

    const without = <T,>(record: Record<number, T>, ids: number[]) =>
        Object.fromEntries(
            Object.entries(record).filter(([id]) => !ids.includes(Number(id))),
        ) as Record<number, T>;

    const toggle = (item: WishlistRow) => {
        if (!canTick(item)) {
            showToast({ type: 'info', message: whyNotTickable(item) });

            return;
        }

        setRefused(without(refused, [item.id]));

        if (lines[item.id] !== undefined) {
            setLines(without(lines, [item.id]));
            setEditingId(null);

            return;
        }

        const line = startingLine(item);
        setLines({ ...lines, [item.id]: line });
        // Its choices open at once when a size or color is still to be chosen.
        setEditingId(line.variantId === null ? item.id : null);
    };

    const tickAll = () => {
        setEditingId(null);
        setRefused({});
        setLines(
            allTicked
                ? without(
                      lines,
                      tickable.map((item) => item.id),
                  )
                : {
                      ...Object.fromEntries(
                          tickable.map((item) => [item.id, startingLine(item)]),
                      ),
                      ...lines,
                  },
        );
    };

    const change = (id: number, line: WishlistLine) => {
        setLines({ ...lines, [id]: line });
        setRefused(without(refused, [id]));
        setEditingId(null);
    };

    const add = () => {
        const ids = selected.map((item) => item.id);

        router.post(
            WishlistController.addToCart().url,
            {
                items: ids.map((id) => ({
                    wishlist_item_id: id,
                    product_variant_id: lines[id].variantId,
                    product_pack_id: lines[id].unit || null,
                    quantity: lines[id].quantity.trim(),
                })),
            },
            {
                preserveScroll: true,
                preserveState: true,
                onStart: () => {
                    setAdding(true);
                    setRefused({});
                },
                onSuccess: () => setLines({}),
                onError: (errors) => {
                    const problems = Object.entries(errors).map(
                        ([field, message]) => ({
                            id: ids[Number(field.split('.')[1])],
                            message: String(message),
                        }),
                    );
                    setRefused(
                        Object.fromEntries(
                            problems
                                .filter(({ id }) => id !== undefined)
                                .map(({ id, message }) => [id, message]),
                        ),
                    );
                    showToast({
                        type: 'error',
                        message: `Nothing was added to your cart. ${problems[0]?.message ?? ''}`,
                    });
                },
                onFinish: () => setAdding(false),
            },
        );
    };

    const askToRemove = (rows: WishlistRow[]) => {
        setRemoving(rows);
        setAsking(true);
    };

    const remove = () => {
        const ids = removing.map((item) => item.id);

        router.delete(WishlistController.destroyMany().url, {
            data: { wishlist_item_ids: ids },
            preserveScroll: true,
            preserveState: true,
            onStart: () => setBusy(true),
            onSuccess: () => {
                setLines(without(lines, ids));
                setRefused(without(refused, ids));
            },
            onFinish: () => {
                setBusy(false);
                setAsking(false);
            },
        });
    };

    const removingName =
        removing.length === 1
            ? removing[0].variant_label
                ? `${removing[0].product_name} (${removing[0].variant_label})`
                : removing[0].product_name
            : `${removing.length} items`;

    return (
        <>
            <Head title="My Wishlist" />

            <div className="mb-3.5 flex flex-wrap items-center gap-x-4 gap-y-3">
                <h1 className="flex items-center gap-2.5 text-xl font-black tracking-tight text-slate-900">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-pink-500 text-white">
                        <Heart className="size-5" fill="currentColor" />
                    </span>
                    My Wishlist
                </h1>
                {items.length > 0 && (
                    <div className="order-last flex w-full flex-wrap gap-2 md:order-0 md:w-auto">
                        {FILTERS.map((each) => (
                            <button
                                key={each.value}
                                type="button"
                                onClick={() => setFilterValue(each.value)}
                                aria-pressed={each === filter}
                                className={cn(
                                    'h-10 rounded-lg border px-3.5 text-sm font-bold whitespace-nowrap transition active:scale-95',
                                    each === filter
                                        ? 'border-[#0D6EFD] bg-[#0D6EFD] text-white'
                                        : 'border-slate-200 bg-white text-slate-600 hover:bg-blue-50 hover:text-blue-700',
                                )}
                            >
                                {each.label} {items.filter(each.has).length}
                            </button>
                        ))}
                    </div>
                )}
                <Link
                    href={home()}
                    className="ml-auto inline-flex h-10 items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-black text-slate-800 transition hover:bg-slate-50 active:scale-95"
                >
                    <ArrowLeft size={17} />
                    Back to the Store
                </Link>
            </div>

            {items.length === 0 ? (
                <div className="rounded-3xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
                    <Heart size={40} className="mx-auto text-slate-300" />
                    <h2 className="mt-3 text-lg font-black text-slate-800">
                        Your wishlist is empty
                    </h2>
                    <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
                        Press the heart on an item in All Merchandise to save it
                        here for later.
                    </p>
                    <Link
                        href={home({ query: { view: 'merchandise' } })}
                        className="mt-5 inline-flex h-11 items-center rounded-xl bg-[#0D6EFD] px-5 text-sm font-black text-white transition hover:bg-blue-700 active:scale-95"
                    >
                        See All Merchandise
                    </Link>
                </div>
            ) : (
                <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_24.5rem]">
                    <div>
                        {shown.length === 0 ? (
                            <p className="rounded-2xl border border-dashed border-slate-300 px-6 py-10 text-center text-sm font-semibold text-slate-500">
                                {filter.empty}
                            </p>
                        ) : (
                            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                                {shown.map((item) => (
                                    <WishlistCard
                                        key={item.id}
                                        item={item}
                                        ticked={
                                            canTick(item) &&
                                            lines[item.id] !== undefined
                                        }
                                        onToggle={() => toggle(item)}
                                        onPreorder={() =>
                                            preorder(item.product)
                                        }
                                        onRemove={() => askToRemove([item])}
                                    />
                                ))}
                            </ul>
                        )}
                        <p className="mt-4 text-center text-sm text-slate-500">
                            Items in your wishlist are not reserved. Order early
                            while they are in stock. An item is removed from
                            your wishlist once you order it.
                        </p>

                        {/* On a phone the selected items are below the cards. */}
                        {selected.length > 0 && (
                            <button
                                type="button"
                                data-keep-choices
                                onClick={() =>
                                    document
                                        .getElementById('wishlist-selected')
                                        ?.scrollIntoView({ behavior: 'smooth' })
                                }
                                className="sticky bottom-3 z-10 mt-3 flex h-13 w-full items-center justify-between rounded-xl bg-[#0D4FB8] px-4 text-sm font-black text-white shadow-xl transition hover:bg-blue-800 active:scale-98 lg:hidden"
                            >
                                <span>
                                    {selected.length} selected ·{' '}
                                    {formatPeso(
                                        totalsOf(selected, lines).total,
                                    )}
                                </span>
                                <span className="inline-flex items-center gap-1.5">
                                    View
                                    <ArrowDown size={17} />
                                </span>
                            </button>
                        )}
                    </div>

                    <WishlistSelection
                        selected={selected}
                        lines={lines}
                        refused={refused}
                        editingId={editingId}
                        adding={adding}
                        allTicked={allTicked}
                        canTickAny={tickable.length > 0}
                        onEdit={setEditingId}
                        onChange={change}
                        onTickAll={tickAll}
                        onRemove={() => askToRemove(selected)}
                        onAdd={add}
                    />
                </div>
            )}

            <ConfirmDialog
                open={asking}
                title={`Remove ${removingName} from your wishlist?`}
                description={`You can add ${removing.length === 1 ? 'it' : 'them'} again from the store.`}
                cancelLabel={removing.length === 1 ? 'Keep It' : 'Keep Them'}
                confirmLabel="Remove"
                tone="red"
                busy={busy}
                onConfirm={remove}
                onClose={() => setAsking(false)}
            />
        </>
    );
}

/** Said when a card without a tick box is clicked. */
function whyNotTickable(item: WishlistRow): string {
    if (canPreorder(item)) {
        return item.product.status === 'preorder'
            ? `${item.product_name} is a preorder item, so it does not go in the cart. Press Preorder to get it.`
            : `${item.product_name} is out of stock. Press Preorder to be notified when it is back.`;
    }

    return item.product.status === 'preorder'
        ? `Preorders for ${item.product_name} are closed. It can be added to the cart once it arrives.`
        : `${item.product_name} cannot be added to the cart: ${item.status_text.toLowerCase()}.`;
}

/** "Preorder until Dec 20", "Black / M · 4 pcs left", "27 pcs left"… */
function statusOf(item: WishlistRow): string {
    if (item.product.status === 'preorder') {
        const closes = item.product.preorders_close_on;

        return !item.product.accepts_preorders
            ? 'Preorders closed'
            : closes
              ? `Until ${formatDateOrdered(closes).replace(/, \d{4}$/, '')}`
              : 'Open for preorder';
    }

    const status = canPreorder(item) ? 'Out of stock' : item.status_text;

    return item.variant_label ? `${item.variant_label} · ${status}` : status;
}

function WishlistCard({
    item,
    ticked,
    onToggle,
    onPreorder,
    onRemove,
}: {
    item: WishlistRow;
    ticked: boolean;
    onToggle: () => void;
    onPreorder: () => void;
    onRemove: () => void;
}) {
    const tickable = canTick(item);
    const percentOff = item.on_sale ? saleDiscount(item.price) : null;

    return (
        <li
            data-test="wishlist-item"
            className={cn(
                'group relative flex flex-col overflow-hidden rounded-2xl border-[1.5px] bg-white transition duration-200 hover:-translate-y-1 hover:shadow-lg motion-reduce:hover:translate-y-0',
                ticked
                    ? 'border-[#0D6EFD] ring-2 ring-blue-200'
                    : 'border-slate-200 hover:border-blue-300',
            )}
        >
            <button
                type="button"
                role={tickable ? 'checkbox' : undefined}
                aria-checked={tickable ? ticked : undefined}
                aria-label={
                    tickable ? `Select ${item.product_name}` : item.product_name
                }
                onClick={onToggle}
                className="flex flex-1 flex-col text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-500"
            >
                <span className="relative flex aspect-4/3 w-full items-center justify-center overflow-hidden bg-slate-100 text-slate-300">
                    {item.photo_url ? (
                        <img
                            src={item.photo_url}
                            alt=""
                            loading="lazy"
                            className={cn(
                                'h-full w-full object-cover transition duration-300 group-hover:scale-105',
                                !tickable && !canPreorder(item) && 'grayscale',
                            )}
                        />
                    ) : (
                        <ImageIcon size={36} />
                    )}
                    {tickable && (
                        <span
                            className={cn(
                                'absolute top-2.5 left-2.5 flex size-8 items-center justify-center rounded-lg border-2 shadow-md transition',
                                ticked
                                    ? 'border-[#0D6EFD] bg-[#0D6EFD] text-white'
                                    : 'border-slate-300 bg-white group-hover:border-[#0D6EFD]',
                            )}
                        >
                            {ticked && <Check size={19} strokeWidth={3} />}
                        </span>
                    )}
                    {item.on_sale ? (
                        <span className="absolute bottom-2.5 left-2.5 rounded-lg bg-red-600 px-2 py-1 text-[11px] font-black text-white shadow-sm">
                            SALE{percentOff !== null && ` −${percentOff}%`}
                        </span>
                    ) : (
                        item.product.status === 'preorder' && (
                            <span className="absolute bottom-2.5 left-2.5 rounded-lg bg-amber-400 px-2 py-1 text-[11px] font-black text-amber-950 shadow-sm">
                                PREORDER
                            </span>
                        )
                    )}
                </span>
                <span className="block w-full px-3 pt-2.5 pb-3">
                    <span className="block truncate text-sm font-black text-slate-900 group-hover:text-blue-700">
                        {item.product_name}
                    </span>
                    <PriceLines price={item.price} />
                    <span
                        className={cn(
                            'mt-0.5 block truncate text-xs font-bold',
                            canPreorder(item) && 'mb-11 sm:mr-24 sm:mb-0',
                            TONES[item.status_tone],
                        )}
                        title={statusOf(item)}
                    >
                        {statusOf(item)}
                    </span>
                </span>
            </button>

            <button
                type="button"
                onClick={onRemove}
                aria-label={`Remove ${item.product_name} from your wishlist`}
                title="Remove from wishlist"
                className="absolute top-2 right-2 flex size-10 items-center justify-center rounded-full bg-white text-pink-500 shadow-md transition hover:scale-115 hover:shadow-lg active:scale-90"
            >
                <Heart size={19} fill="currentColor" />
            </button>

            {canPreorder(item) && (
                <button
                    type="button"
                    onClick={onPreorder}
                    className="absolute right-2.5 bottom-2.5 left-2.5 inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-amber-400 px-3 text-sm font-black text-amber-950 transition hover:bg-amber-300 hover:shadow-md active:scale-95 sm:left-auto"
                >
                    <CalendarClock size={15} className="hidden xl:block" />
                    Preorder
                </button>
            )}
        </li>
    );
}
