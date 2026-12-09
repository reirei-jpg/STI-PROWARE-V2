import { ImageIcon, LoaderCircle, ShoppingCart } from 'lucide-react';
import { showToast } from '@/components/flash-popup';
import WishlistChoices from '@/components/wishlist-choices';
import { formatPeso } from '@/lib/format';
import { typedQuantity } from '@/lib/number-input';
import { formatUnits } from '@/lib/units';
import { cn } from '@/lib/utils';
import {
    chooseText,
    packOf,
    priceOf,
    problemOf,
    variantOf,
} from '@/lib/wishlist-lines';
import type {
    BuyableRow,
    WishlistLine,
    WishlistLines,
} from '@/lib/wishlist-lines';

const smallButton =
    'inline-flex h-9 items-center rounded-lg border border-slate-300 bg-white px-3 text-sm font-bold transition hover:bg-slate-50 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40';

/** What the ticked items cost now, and how much the sale takes off. */
export function totalsOf(items: BuyableRow[], lines: WishlistLines) {
    return items.reduce(
        (sum, item) => {
            const price = priceOf(item, lines[item.id]);
            const quantity = typedQuantity(lines[item.id].quantity) ?? 0;

            return {
                total: sum.total + (price?.now ?? 0) * quantity,
                saved:
                    sum.saved +
                    ((price?.normal ?? 0) - (price?.now ?? 0)) * quantity,
            };
        },
        { total: 0, saved: 0 },
    );
}

/**
 * The ticked wishlist items (9 Dec 2026, the user's chosen design): each
 * one's size, color and quantity, the total, and one button that adds them
 * all to the cart. The button is grey until every item is complete, and says
 * why. The list scrolls; the total and the button always stay in view.
 */
export default function WishlistSelection({
    selected,
    lines,
    refused,
    editingId,
    adding,
    allTicked,
    canTickAny,
    onEdit,
    onChange,
    onTickAll,
    onRemove,
    onAdd,
}: {
    selected: BuyableRow[];
    lines: WishlistLines;
    /** Why the server refused an item, by wishlist item id. */
    refused: Record<number, string>;
    editingId: number | null;
    adding: boolean;
    allTicked: boolean;
    canTickAny: boolean;
    onEdit: (id: number | null) => void;
    onChange: (id: number, line: WishlistLine) => void;
    onTickAll: () => void;
    onRemove: () => void;
    onAdd: () => void;
}) {
    const count = selected.length;
    const { total, saved } = totalsOf(selected, lines);
    const problems = selected.map((item) => ({
        item,
        text:
            refused[item.id] ??
            problemOf(item, lines[item.id], selected, lines),
    }));
    const editing = selected.find((item) => item.id === editingId);
    const incomplete = problems.find(({ text }) => text !== null);
    const whyNot = editing
        ? `Press Done or Cancel on the ${editing.product_name} first.`
        : count === 0
          ? 'Select at least one item first.'
          : incomplete
            ? variantOf(incomplete.item, lines[incomplete.item.id])
                ? // The reason is under the item itself.
                  `Change the ${incomplete.item.product_name} first.`
                : `${incomplete.item.product_name}: ${incomplete.text}`
            : null;

    return (
        <section
            id="wishlist-selected"
            aria-label="Selected items"
            className="flex scroll-mt-30 flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:sticky lg:top-29 lg:h-[calc(100dvh-12.25rem)] lg:min-h-100"
        >
            <div className="flex flex-wrap items-center gap-2 pb-2">
                <h2 className="mr-auto text-base font-black text-slate-900">
                    {count === 0
                        ? 'No items selected'
                        : `${count} ${count === 1 ? 'item' : 'items'} selected`}
                </h2>
                <button
                    type="button"
                    onClick={onTickAll}
                    disabled={!canTickAny}
                    title={
                        canTickAny
                            ? undefined
                            : 'None of these items can be added to the cart'
                    }
                    className={cn(smallButton, 'text-slate-700')}
                >
                    {allTicked ? 'Unselect All' : 'Select All'}
                </button>
                <button
                    type="button"
                    onClick={onRemove}
                    disabled={count === 0}
                    title={
                        count === 0
                            ? 'Select an item first'
                            : 'Remove from wishlist'
                    }
                    className={cn(
                        smallButton,
                        'text-red-700 enabled:hover:border-red-200 enabled:hover:bg-red-50',
                    )}
                >
                    Remove
                </button>
            </div>

            {count === 0 ? (
                <div className="flex flex-1 flex-col items-center justify-center px-4 py-8 text-center">
                    <ShoppingCart size={36} className="text-slate-300" />
                    <p className="mt-3 text-sm leading-6 text-slate-500">
                        Select the items you want, choose the size and color,
                        then add them to your cart together.
                    </p>
                </div>
            ) : (
                <ul
                    data-choices-scroll
                    className="-mr-2 min-h-0 flex-1 divide-y divide-slate-100 overflow-y-auto pr-2"
                >
                    {problems.map(({ item, text }) => (
                        <SelectedItem
                            key={item.id}
                            item={item}
                            line={lines[item.id]}
                            problem={text}
                            editing={editingId === item.id}
                            selected={selected}
                            lines={lines}
                            onEdit={onEdit}
                            onChange={onChange}
                        />
                    ))}
                </ul>
            )}

            <div data-keep-choices className="border-t border-slate-200 pt-3">
                <p className="flex items-end justify-between gap-2 text-sm font-bold text-slate-800">
                    <span>
                        Total
                        {saved > 0 && (
                            <span className="ml-2 text-emerald-700">
                                You save {formatPeso(saved)}
                            </span>
                        )}
                    </span>
                    <span className="text-2xl leading-7 font-black text-slate-900">
                        {formatPeso(total)}
                    </span>
                </p>
                {whyNot !== null && count > 0 && (
                    <p
                        aria-live="polite"
                        data-test="wishlist-why-not"
                        className="mt-1 text-sm font-bold text-red-600"
                    >
                        {whyNot}
                    </p>
                )}
                <button
                    type="button"
                    onClick={() =>
                        whyNot === null
                            ? onAdd()
                            : showToast({ type: 'info', message: whyNot })
                    }
                    disabled={adding}
                    aria-disabled={whyNot !== null}
                    className={cn(
                        'mt-2.5 inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl text-base font-black transition active:scale-98 disabled:cursor-wait disabled:opacity-70',
                        whyNot === null
                            ? 'bg-[#0D6EFD] text-white hover:bg-blue-700 hover:shadow-md'
                            : 'bg-slate-200 text-slate-500',
                    )}
                >
                    {adding ? (
                        <LoaderCircle size={19} className="animate-spin" />
                    ) : (
                        <ShoppingCart size={19} />
                    )}
                    {adding
                        ? 'Adding to Cart...'
                        : count > 1
                          ? `Add ${count} Items to Cart`
                          : 'Add to Cart'}
                </button>
            </div>
        </section>
    );
}

function SelectedItem({
    item,
    line,
    problem,
    editing,
    selected,
    lines,
    onEdit,
    onChange,
}: {
    item: BuyableRow;
    line: WishlistLine;
    problem: string | null;
    editing: boolean;
    selected: BuyableRow[];
    lines: WishlistLines;
    onEdit: (id: number | null) => void;
    onChange: (id: number, line: WishlistLine) => void;
}) {
    const variant = variantOf(item, line);
    const pack = packOf(item, line);
    const price = priceOf(item, line);
    const chosen = [
        item.choices.variants.length > 1 ? variant?.label : undefined,
        formatUnits(
            typedQuantity(line.quantity) ?? 0,
            pack ? `${pack.name}` : 'Piece',
        ),
    ].filter((part) => part !== undefined);

    return (
        <li className="py-2.5">
            <div className="flex items-center gap-3">
                <span className="flex size-15 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-slate-100 text-slate-300">
                    {item.photo_url ? (
                        <img
                            src={item.photo_url}
                            alt=""
                            className="h-full w-full object-cover"
                        />
                    ) : (
                        <ImageIcon size={20} />
                    )}
                </span>
                <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-black text-slate-900">
                        {item.product_name}
                    </p>
                    <p
                        className={cn(
                            'text-sm font-semibold',
                            variant === undefined
                                ? 'text-red-600'
                                : 'text-slate-600',
                        )}
                    >
                        {variant === undefined
                            ? chooseText(item)
                            : chosen.join(' · ')}
                    </p>
                </div>
                <div className="shrink-0 text-right">
                    {price && (
                        <p className="text-sm font-black text-slate-900">
                            {formatPeso(
                                price.now * (typedQuantity(line.quantity) ?? 0),
                            )}
                        </p>
                    )}
                    {!editing && (
                        <button
                            type="button"
                            onClick={() => onEdit(item.id)}
                            aria-label={`${variant === undefined ? 'Choose' : 'Change'}: ${item.product_name}`}
                            className="mt-1 inline-flex h-8 items-center rounded-lg border border-slate-300 bg-white px-2.5 text-sm font-bold text-slate-800 transition hover:border-[#0D6EFD] hover:text-blue-700 active:scale-95"
                        >
                            {variant === undefined ? 'Choose' : 'Change'}
                        </button>
                    )}
                </div>
            </div>
            {!editing && problem !== null && variant !== undefined && (
                <p className="mt-1.5 text-sm font-bold text-red-600">
                    {problem}
                </p>
            )}
            {editing && (
                <WishlistChoices
                    item={item}
                    line={line}
                    items={selected}
                    lines={lines}
                    onDone={(next) => onChange(item.id, next)}
                    onCancel={() => onEdit(null)}
                />
            )}
        </li>
    );
}
