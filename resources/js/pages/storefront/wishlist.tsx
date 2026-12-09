import { Head, Link, router, useRemember } from '@inertiajs/react';
import {
    ArrowLeft,
    CalendarClock,
    ChevronDown,
    Heart,
    ImageIcon,
    LoaderCircle,
    Search,
    ShoppingCart,
    Trash2,
    TriangleAlert,
    X,
} from 'lucide-react';
import { useState } from 'react';
import WishlistController from '@/actions/App/Http/Controllers/WishlistController';
import ConfirmDialog from '@/components/confirm-dialog';
import { showToast } from '@/components/flash-popup';
import { usePreorder } from '@/components/preorder-dialog';
import QuantityInput from '@/components/quantity-input';
import { Checkbox } from '@/components/ui/checkbox';
import WishlistChoices from '@/components/wishlist-choices';
import { totalsOf } from '@/components/wishlist-selection';
import { formatDateOrdered, formatPeso } from '@/lib/format';
import { typedQuantity } from '@/lib/number-input';
import { cn } from '@/lib/utils';
import {
    canTick,
    chooseText,
    mostOf,
    packOf,
    priceOf,
    problemOf,
    startingLine,
    variantOf,
} from '@/lib/wishlist-lines';
import type {
    BuyableRow,
    WishlistLine,
    WishlistLines,
} from '@/lib/wishlist-lines';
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

type Tab = 'all' | 'on_sale' | 'available' | 'preorder';

const TABS: {
    value: Tab;
    label: string;
    has: (item: WishlistRow) => boolean;
}[] = [
    { value: 'all', label: 'All', has: () => true },
    { value: 'on_sale', label: 'On Sale', has: (item) => item.on_sale },
    { value: 'available', label: 'Available', has: canTick },
    { value: 'preorder', label: 'Preorder', has: canPreorder },
];

/** The columns on a computer (10 Dec 2026, the same table as the cart). */
const COLUMNS =
    'lg:grid-cols-[26px_minmax(0,1fr)_128px_104px_120px_150px_150px]';

/**
 * My Wishlist (10 Dec 2026, the user's chosen table, like the cart and My
 * Preorders): the tabs and the search in one box, one row per saved item
 * with its color or size, price, quantity and stock, and the bar at the
 * bottom: Place Order orders the ticked items at once (the cart is left as
 * it is), Add to Cart puts them in the cart. A preorder item cannot be
 * ticked; it has its own Preorder button. Items leave the wishlist once
 * they are ordered.
 */
export default function Wishlist({ items }: { items: WishlistRow[] }) {
    const preorder = usePreorder();
    const [tab, setTab] = useState<Tab>('all');
    const [search, setSearch] = useState('');
    // Each item's color, size and quantity, chosen in the table.
    const [choices, setChoices] = useRemember<WishlistLines>(
        {},
        'wishlist-choices',
    );
    const [ticked, setTicked] = useRemember<number[]>([], 'wishlist-ticked');
    const [editingId, setEditingId] = useState<number | null>(null);
    const [refused, setRefused] = useState<Record<number, string>>({});
    const [sending, setSending] = useState<'cart' | 'order' | null>(null);
    const [removing, setRemoving] = useState<WishlistRow[]>([]);
    const [asking, setAsking] = useState(false);
    const [busy, setBusy] = useState(false);

    const lineOf = (item: BuyableRow): WishlistLine =>
        choices[item.id] ?? startingLine(item);
    const filter = TABS.find((each) => each.value === tab) ?? TABS[0];
    const words = search.trim().toLowerCase();
    const shown = items.filter(
        (item) =>
            filter.has(item) &&
            (words === '' || item.product_name.toLowerCase().includes(words)),
    );
    const selected = items
        .filter(canTick)
        .filter((item) => ticked.includes(item.id));
    const lines: WishlistLines = Object.fromEntries(
        selected.map((item) => [item.id, lineOf(item)]),
    );
    const tickable = shown.filter(canTick);
    const allTicked =
        tickable.length > 0 &&
        tickable.every((item) => ticked.includes(item.id));
    const { total, saved } = totalsOf(selected, lines);
    const editing = selected.find((item) => item.id === editingId);
    const problems = selected.map((item) => ({
        item,
        text:
            refused[item.id] ??
            problemOf(item, lines[item.id], selected, lines),
    }));
    const incomplete = problems.find(({ text }) => text !== null);
    const whyNot = editing
        ? `Press Done or Cancel on the ${editing.product_name} first.`
        : selected.length === 0
          ? 'Select an item first.'
          : incomplete
            ? `${incomplete.item.product_name}: ${incomplete.text}`
            : null;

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

        if (ticked.includes(item.id)) {
            setTicked(ticked.filter((id) => id !== item.id));
            setEditingId(null);

            return;
        }

        setTicked([...ticked, item.id]);
        // Its choices open at once when a size or color is still to be chosen.
        setEditingId(lineOf(item).variantId === null ? item.id : null);
    };

    const tickAll = () => {
        setEditingId(null);
        setRefused({});
        setTicked(
            allTicked
                ? ticked.filter(
                      (id) => !tickable.some((item) => item.id === id),
                  )
                : [...new Set([...ticked, ...tickable.map((item) => item.id)])],
        );
    };

    const change = (item: BuyableRow, line: WishlistLine) => {
        setChoices({ ...choices, [item.id]: line });
        setRefused(without(refused, [item.id]));
    };

    const send = (kind: 'cart' | 'order') => {
        if (whyNot !== null) {
            showToast({ type: 'info', message: whyNot });

            return;
        }

        const ids = selected.map((item) => item.id);

        router.post(
            kind === 'order'
                ? WishlistController.placeOrder().url
                : WishlistController.addToCart().url,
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
                preserveState: kind === 'cart',
                onStart: () => {
                    setSending(kind);
                    setRefused({});
                },
                onSuccess: () => {
                    setTicked([]);
                    setChoices(without(choices, ids));
                },
                onError: (errors) => {
                    const messages = Object.entries(errors);
                    setRefused(
                        Object.fromEntries(
                            messages
                                .map(([field, message]) => [
                                    ids[Number(field.split('.')[1])],
                                    String(message),
                                ])
                                .filter(([id]) => id !== undefined),
                        ),
                    );
                    showToast({
                        type: 'error',
                        message: `${kind === 'order' ? 'The order was not placed.' : 'Nothing was added to your cart.'} ${String(messages[0]?.[1] ?? '')}`,
                    });
                },
                onFinish: () => setSending(null),
            },
        );
    };

    const askToRemove = (rows: WishlistRow[]) => {
        if (rows.length === 0) {
            showToast({ type: 'info', message: 'Select an item first.' });

            return;
        }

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
                setTicked(ticked.filter((id) => !ids.includes(id)));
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

            <div className="mb-3.5 flex flex-wrap items-center gap-x-3 gap-y-3">
                <h1 className="flex items-center gap-2.5 text-xl font-black tracking-tight text-slate-900">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-pink-500 text-white">
                        <Heart className="size-5" fill="currentColor" />
                    </span>
                    My Wishlist
                </h1>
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
                <>
                    <div className="rounded-2xl border border-[#dbe3ee] bg-white shadow-[0_1px_4px_rgba(15,23,42,.05)]">
                        <nav
                            aria-label="Wishlist filter"
                            className="flex [scrollbar-width:none] gap-0.5 overflow-x-auto px-2"
                        >
                            {TABS.map((each) => {
                                const open = each.value === tab;

                                return (
                                    <button
                                        key={each.value}
                                        type="button"
                                        onClick={() => setTab(each.value)}
                                        aria-pressed={open}
                                        className={cn(
                                            'flex h-[54px] shrink-0 items-center gap-2 border-b-3 px-3.5 font-extrabold whitespace-nowrap transition',
                                            open
                                                ? 'border-[#0D6EFD] text-[#0D4FB8]'
                                                : 'border-transparent text-slate-600 hover:text-slate-900',
                                        )}
                                    >
                                        {each.label}
                                        <span
                                            className={cn(
                                                'inline-flex h-5 min-w-[22px] items-center justify-center rounded-full px-1.5 text-[11.5px] font-black',
                                                open
                                                    ? 'bg-[#0D6EFD] text-white'
                                                    : 'bg-[#eef2f7] text-slate-600',
                                            )}
                                        >
                                            {items.filter(each.has).length}
                                        </span>
                                    </button>
                                );
                            })}
                        </nav>
                        <div className="px-4 pt-1 pb-3">
                            <label className="flex h-10 w-full max-w-80 items-center gap-2 rounded-[11px] border-[1.5px] border-slate-200 px-3 text-slate-400 transition focus-within:border-blue-400">
                                <Search size={16} />
                                <input
                                    value={search}
                                    onChange={(event) =>
                                        setSearch(event.target.value)
                                    }
                                    maxLength={100}
                                    placeholder="Search your wishlist"
                                    aria-label="Search your wishlist"
                                    className="w-full bg-transparent text-sm text-slate-800 outline-none placeholder:text-slate-400"
                                />
                                {search !== '' && (
                                    <button
                                        type="button"
                                        onClick={() => setSearch('')}
                                        aria-label="Clear the search"
                                        title="Clear the search"
                                        className="flex size-6 shrink-0 items-center justify-center rounded-full text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
                                    >
                                        <X size={14} />
                                    </button>
                                )}
                            </label>
                        </div>
                    </div>

                    <div className="mt-3 rounded-[18px] border border-[#dbe3ee] bg-white shadow-[0_1px_4px_rgba(15,23,42,.06)]">
                        <div
                            className={cn(
                                'hidden h-11 items-center gap-3.5 rounded-t-[17px] bg-blue-50 px-[18px] text-[13px] font-extrabold text-blue-800 lg:grid',
                                COLUMNS,
                            )}
                        >
                            <Checkbox
                                checked={allTicked}
                                onCheckedChange={tickAll}
                                disabled={tickable.length === 0}
                                aria-label="Select all"
                                className="size-[22px] bg-white"
                            />
                            <span>Product</span>
                            <span>Color / Size</span>
                            <span className="text-center">Unit Price</span>
                            <span className="text-center">Quantity</span>
                            <span>Stock</span>
                            <span />
                        </div>

                        {shown.length === 0 ? (
                            <div className="px-6 py-12 text-center">
                                <p className="text-sm font-semibold text-slate-500">
                                    {words !== ''
                                        ? `No wishlist items match “${search.trim()}”.`
                                        : 'No wishlist items here.'}
                                </p>
                                <button
                                    type="button"
                                    onClick={() =>
                                        words !== ''
                                            ? setSearch('')
                                            : setTab('all')
                                    }
                                    className="mt-3 inline-flex h-10 items-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-black text-slate-800 transition hover:bg-slate-50 active:scale-95"
                                >
                                    {words !== ''
                                        ? 'Clear the Search'
                                        : 'Show All'}
                                </button>
                            </div>
                        ) : (
                            <ul className="divide-y divide-[#eef2f7]">
                                {shown.map((item) => (
                                    <WishlistLineRow
                                        key={item.id}
                                        item={item}
                                        ticked={
                                            canTick(item) &&
                                            ticked.includes(item.id)
                                        }
                                        line={
                                            canTick(item) ? lineOf(item) : null
                                        }
                                        problem={
                                            problems.find(
                                                (each) =>
                                                    each.item.id === item.id,
                                            )?.text ?? null
                                        }
                                        selected={selected}
                                        lines={lines}
                                        editing={editingId === item.id}
                                        onToggle={() => toggle(item)}
                                        onEdit={(open) =>
                                            setEditingId(open ? item.id : null)
                                        }
                                        onChange={(line) =>
                                            canTick(item) && change(item, line)
                                        }
                                        onPreorder={() =>
                                            preorder(item.product)
                                        }
                                        onRemove={() => askToRemove([item])}
                                    />
                                ))}
                            </ul>
                        )}
                    </div>

                    <div
                        data-keep-choices
                        className="sticky bottom-3 z-20 mt-3 flex flex-wrap items-center gap-x-4 gap-y-2.5 rounded-[18px] border border-[#dbe3ee] bg-white py-2.5 pr-3 pl-[18px] shadow-[0_-2px_18px_rgba(15,23,42,.10)]"
                    >
                        <label className="flex cursor-pointer items-center gap-2.5 text-sm font-extrabold text-slate-800">
                            <Checkbox
                                checked={allTicked}
                                onCheckedChange={tickAll}
                                disabled={tickable.length === 0}
                                className="size-[22px]"
                            />
                            Select All
                        </label>
                        <button
                            type="button"
                            onClick={() => askToRemove(selected)}
                            aria-disabled={selected.length === 0}
                            className={cn(
                                'inline-flex h-[38px] items-center rounded-[10px] border-[1.5px] px-3.5 text-[13.5px] font-extrabold transition active:scale-95',
                                selected.length === 0
                                    ? 'border-slate-200 text-slate-400'
                                    : 'border-red-200 text-red-700 hover:bg-red-50',
                            )}
                        >
                            Remove
                        </button>
                        <span className="ml-auto text-[15px] font-extrabold text-slate-600 max-sm:hidden">
                            Total
                        </span>
                        <span className="text-right leading-[1.1] max-sm:ml-auto">
                            <strong className="block text-[27px] font-black tracking-tight text-[#0f2a63]">
                                {formatPeso(total)}
                            </strong>
                            {saved > 0 && (
                                <span className="text-[12.5px] font-extrabold text-emerald-700">
                                    You save {formatPeso(saved)}
                                </span>
                            )}
                        </span>
                        <button
                            type="button"
                            onClick={() => send('cart')}
                            disabled={sending !== null}
                            aria-disabled={whyNot !== null}
                            className={cn(
                                'inline-flex h-[54px] items-center justify-center gap-2 rounded-[14px] border-[1.5px] bg-white px-[18px] text-[15px] font-black transition active:scale-95 disabled:cursor-wait disabled:opacity-70 max-sm:flex-1 max-sm:px-2',
                                whyNot === null
                                    ? 'border-blue-300 text-blue-700 hover:bg-blue-50'
                                    : 'border-slate-200 text-slate-400',
                            )}
                        >
                            {sending === 'cart' ? (
                                <LoaderCircle
                                    size={18}
                                    className="animate-spin"
                                />
                            ) : (
                                <ShoppingCart size={18} />
                            )}
                            Add to Cart
                        </button>
                        <button
                            type="button"
                            onClick={() => send('order')}
                            disabled={sending !== null}
                            aria-disabled={whyNot !== null}
                            className={cn(
                                'inline-flex h-[54px] w-[214px] items-center justify-center gap-2.5 rounded-[14px] text-base font-black transition active:scale-95 disabled:cursor-wait disabled:opacity-80 max-sm:w-auto max-sm:flex-1',
                                whyNot === null
                                    ? 'bg-linear-to-b from-[#16397f] to-[#0f2a63] text-white shadow-[0_8px_18px_rgba(15,42,99,.32),inset_0_1px_0_rgba(255,255,255,.12)] hover:-translate-y-0.5 hover:from-[#1d4aa3] hover:to-[#16397f]'
                                    : 'bg-slate-200 text-slate-500',
                            )}
                        >
                            {sending === 'order' ? (
                                <LoaderCircle
                                    size={19}
                                    className="animate-spin"
                                />
                            ) : (
                                <ShoppingCart size={19} />
                            )}
                            {sending === 'order'
                                ? 'Placing Order...'
                                : 'Place Order'}
                            {whyNot === null && sending === null && (
                                <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-[#FFD400] px-1.5 text-[13px] font-black text-slate-900">
                                    {selected.length}
                                </span>
                            )}
                        </button>
                    </div>
                </>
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

/** Said when a row without a tick box is clicked. */
function whyNotTickable(item: WishlistRow): string {
    if (canPreorder(item)) {
        return item.product.status === 'preorder'
            ? `${item.product_name} is a preorder item, so it cannot be ordered here. Press Preorder to get it.`
            : `${item.product_name} is out of stock. Press Preorder to be notified when it is back.`;
    }

    return item.product.status === 'preorder'
        ? `Preorders for ${item.product_name} are closed. It can be ordered once it arrives.`
        : `${item.product_name} cannot be ordered: ${item.status_text.toLowerCase()}.`;
}

/** "Preorder until Dec 20", "Only 4 pcs left", "Out of stock"… */
function stockOf(item: WishlistRow): string {
    if (item.product.status === 'preorder') {
        const closes = item.product.preorders_close_on;

        return !item.product.accepts_preorders
            ? 'Preorders closed'
            : closes
              ? `Preorder until ${formatDateOrdered(closes).replace(/, \d{4}$/, '')}`
              : 'Open for preorder';
    }

    return canPreorder(item)
        ? `${item.variant_label ? `${item.variant_label}: o` : 'O'}ut of stock`
        : item.status_text;
}

function WishlistLineRow({
    item,
    ticked,
    line,
    problem,
    selected,
    lines,
    editing,
    onToggle,
    onEdit,
    onChange,
    onPreorder,
    onRemove,
}: {
    item: WishlistRow;
    ticked: boolean;
    line: WishlistLine | null;
    problem: string | null;
    selected: BuyableRow[];
    lines: WishlistLines;
    editing: boolean;
    onToggle: () => void;
    onEdit: (open: boolean) => void;
    onChange: (line: WishlistLine) => void;
    onPreorder: () => void;
    onRemove: () => void;
}) {
    const buyable = canTick(item) && line !== null;
    const variant = buyable ? variantOf(item, line) : undefined;
    const pack = buyable ? packOf(item, line) : undefined;
    const price = buyable ? priceOf(item, line) : null;
    // The stock and limits counted with the other ticked items, when it is ticked.
    const others = ticked ? selected : [...selected, item as BuyableRow];
    const otherLines =
        ticked || !buyable ? lines : { ...lines, [item.id]: line };
    const hasChoices =
        buyable &&
        (item.choices.variants.length > 1 ||
            item.choices.buy_packs.length +
                (item.choices.variants.some(
                    (each) => each.buy_price_centavos !== null,
                )
                    ? 1
                    : 0) >
                1);
    const choiceText =
        [
            buyable && item.choices.variants.length > 1
                ? variant?.label
                : undefined,
            pack ? `${pack.name} of ${pack.pieces}` : undefined,
        ]
            .filter(Boolean)
            .join(' · ') || 'By the piece';
    const most =
        buyable && variant ? mostOf(item, line, others, otherLines).most : 99;
    const normalPiece = item.price.piece_centavos;
    const salePiece = item.price.sale_centavos;
    const shownPrice = price
        ? price.now
        : (salePiece ?? normalPiece ?? item.price.packs[0]?.price_centavos);
    const oldPrice = price
        ? price.normal > price.now
            ? price.normal
            : null
        : salePiece !== null && normalPiece !== null
          ? normalPiece
          : null;
    const missing = buyable && variant === undefined;

    return (
        <li
            data-test="wishlist-item"
            className={cn(
                'relative grid grid-cols-[26px_minmax(0,1fr)] items-center gap-x-3.5 gap-y-2 px-[18px] py-3 last:rounded-b-[17px]',
                COLUMNS,
                ticked && 'bg-[#fbfdff]',
                ticked && problem !== null && !missing && 'bg-red-50/60',
            )}
        >
            {buyable ? (
                <Checkbox
                    checked={ticked}
                    onCheckedChange={onToggle}
                    aria-label={`Select ${item.product_name}`}
                    className="size-[22px]"
                />
            ) : (
                <button
                    type="button"
                    onClick={onToggle}
                    aria-label={`Why ${item.product_name} cannot be selected`}
                    title="Preorder items are not ordered from here"
                    className="size-[22px] rounded-[7px] border-2 border-dashed border-slate-300 bg-slate-100"
                />
            )}

            <div className="flex min-w-0 items-center gap-3.5">
                <span className="flex size-[62px] shrink-0 items-center justify-center overflow-hidden rounded-[11px] border border-slate-200 bg-slate-100 text-slate-300">
                    {item.photo_url ? (
                        <img
                            src={item.photo_url}
                            alt=""
                            className={cn(
                                'h-full w-full object-cover',
                                !buyable && !canPreorder(item) && 'grayscale',
                            )}
                        />
                    ) : (
                        <ImageIcon size={22} />
                    )}
                </span>
                <span className="min-w-0">
                    <b className="line-clamp-2 block text-[15px] leading-snug font-black text-slate-900">
                        {item.product_name}
                    </b>
                    {ticked && problem !== null && !missing && (
                        <span className="mt-0.5 flex items-start gap-1 text-[13px] font-bold text-red-700">
                            <TriangleAlert
                                size={14}
                                className="mt-0.5 shrink-0"
                            />
                            {problem}
                        </span>
                    )}
                </span>
            </div>

            <div className="relative max-lg:col-start-2">
                {hasChoices ? (
                    <>
                        <button
                            type="button"
                            onClick={() => onEdit(!editing)}
                            aria-expanded={editing}
                            title="Choose the color or size"
                            className={cn(
                                'inline-flex h-8 w-[118px] items-center justify-between gap-1.5 rounded-[9px] border-[1.5px] bg-white px-2.5 text-[13px] font-bold transition active:scale-95',
                                editing
                                    ? 'border-[#0D6EFD] text-blue-700'
                                    : missing
                                      ? 'border-red-300 text-red-600 hover:border-red-400'
                                      : 'border-slate-300 text-slate-700 hover:border-[#0D6EFD] hover:text-blue-700',
                            )}
                        >
                            <span className="truncate">
                                {missing ? chooseText(item) : choiceText}
                            </span>
                            <ChevronDown
                                size={14}
                                className={cn(
                                    'shrink-0 transition',
                                    editing && 'rotate-180',
                                )}
                            />
                        </button>
                        {editing && buyable && (
                            <WishlistChoices
                                item={item}
                                line={line}
                                items={others}
                                lines={otherLines}
                                showQuantity={false}
                                className="absolute top-9 left-0 z-30 w-[330px] max-w-[calc(100vw-3rem)] bg-white shadow-[0_18px_44px_rgba(15,23,42,.28)] max-lg:-left-2"
                                onDone={(next) => {
                                    onChange(next);
                                    onEdit(false);
                                }}
                                onCancel={() => onEdit(false)}
                            />
                        )}
                    </>
                ) : (
                    <span className="text-[13px] font-semibold text-slate-400">
                        {canPreorder(item) && item.product.status === 'preorder'
                            ? 'Choose later'
                            : (item.variant_label ?? '—')}
                    </span>
                )}
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 max-lg:col-start-2 lg:contents">
                <p className="leading-tight lg:text-center">
                    {oldPrice !== null && (
                        <span className="block text-xs font-semibold text-red-600 line-through">
                            {formatPeso(oldPrice)}
                        </span>
                    )}
                    <b className="font-extrabold text-slate-900">
                        {shownPrice !== undefined && shownPrice !== null
                            ? formatPeso(shownPrice)
                            : '—'}
                    </b>
                </p>

                <div className="flex justify-center">
                    {buyable ? (
                        <QuantityInput
                            value={line.quantity}
                            onChange={(value) =>
                                onChange({ ...line, quantity: value })
                            }
                            label={`How many ${item.product_name}`}
                            most={Math.max(1, most)}
                            small
                            keepTyped
                            invalid={
                                variant !== undefined &&
                                (typedQuantity(line.quantity) ?? 0) > most
                            }
                        />
                    ) : (
                        <span className="text-slate-400">—</span>
                    )}
                </div>

                <span
                    className={cn(
                        'text-[13px] font-extrabold',
                        canPreorder(item) && item.product.status !== 'preorder'
                            ? 'text-red-600'
                            : TONES[item.status_tone],
                    )}
                >
                    {stockOf(item)}
                </span>

                <div className="flex justify-end gap-1.5 max-lg:ml-auto">
                    {canPreorder(item) && (
                        <button
                            type="button"
                            onClick={onPreorder}
                            className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#FFC107] px-3 text-[13px] font-black text-amber-950 transition hover:bg-amber-300 active:scale-95"
                        >
                            <CalendarClock size={14} />
                            Preorder
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={onRemove}
                        aria-label={`Remove ${item.product_name} from your wishlist`}
                        title="Remove from wishlist"
                        className="flex size-9 shrink-0 items-center justify-center rounded-[10px] border-[1.5px] border-red-200 bg-white text-red-600 transition hover:bg-red-50 active:scale-90"
                    >
                        <Trash2 size={16} />
                    </button>
                </div>
            </div>
        </li>
    );
}
