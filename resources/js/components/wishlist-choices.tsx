import { ChevronDown, Search } from 'lucide-react';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import QuantityInput from '@/components/quantity-input';
import { stockLeft } from '@/components/stock-left';
import { formatPeso } from '@/lib/format';
import { quantityProblem } from '@/lib/number-input';
import { choiceIsOpen, pickChoice, pickedVariant } from '@/lib/option-picker';
import type { Picked, ProductOption } from '@/lib/option-picker';
import { formatUnits } from '@/lib/units';
import { cn } from '@/lib/utils';
import { mostOf, problemOf, variantOf } from '@/lib/wishlist-lines';
import type {
    BuyableRow,
    WishlistLine,
    WishlistLines,
    WishlistVariant,
} from '@/lib/wishlist-lines';

/** More choices than this become a list with a search. */
const MOST_BUTTONS = 10;

const inStock = (variant: WishlistVariant) => variant.stock_pieces > 0;

/**
 * Choosing a ticked wishlist item's color, size and quantity (9 Dec 2026).
 * Done keeps the choice. Cancel, Esc or a click outside puts back what was
 * chosen before. A click on something marked data-keep-choices (the Add to
 * Cart button, which says to press Done first) or on a message pop-up is
 * not a click outside.
 */
export default function WishlistChoices({
    item,
    line,
    items,
    lines,
    onDone,
    onCancel,
    showQuantity = true,
    className,
}: {
    item: BuyableRow;
    line: WishlistLine;
    items: BuyableRow[];
    lines: WishlistLines;
    onDone: (line: WishlistLine) => void;
    onCancel: () => void;
    /** The quantity is chosen here (the table has its own column). */
    showQuantity?: boolean;
    className?: string;
}) {
    const { options, variants, buy_packs: packs } = item.choices;
    const box = useRef<HTMLDivElement>(null);
    const [picked, setPicked] = useState<Picked>(() => ({
        // An option with one choice needs no picking.
        ...Object.fromEntries(
            options
                .filter((option) => option.choices.length === 1)
                .map((option) => [option.name, option.choices[0]]),
        ),
        ...variantOf(item, line)?.choices,
    }));
    const [unit, setUnit] = useState(line.unit);
    const [quantity, setQuantity] = useState(line.quantity);
    // Said after a click on something that cannot be chosen, or on Done too early.
    const [note, setNote] = useState<string | null>(null);

    const cancel = useEffectEvent(onCancel);

    useEffect(() => {
        // All of it stays in view, also when a list opens or a message appears.
        const growing = new ResizeObserver(() =>
            box.current?.scrollIntoView({
                block: 'nearest',
                behavior: 'smooth',
            }),
        );

        if (box.current) {
            growing.observe(box.current);
        }

        const clickOutside = (event: MouseEvent) => {
            const target = event.target as Element;

            if (
                !box.current?.contains(target) &&
                // The list's own scroll bar.
                !target.matches('[data-choices-scroll]') &&
                target.closest('[data-keep-choices], [data-message-popup]') ===
                    null
            ) {
                cancel();
            }
        };
        const escape = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                cancel();
            }
        };

        // First, so a click on another item's button closes this one before it opens that one.
        document.addEventListener('click', clickOutside, true);
        document.addEventListener('keydown', escape);

        return () => {
            growing.disconnect();
            document.removeEventListener('click', clickOutside, true);
            document.removeEventListener('keydown', escape);
        };
    }, []);

    const variant =
        variants.length === 1
            ? variants[0]
            : pickedVariant(variants, options, picked);
    const draft: WishlistLine = {
        variantId: variant?.id ?? null,
        unit,
        quantity,
    };
    const missing = options
        .filter((option) => picked[option.name] === undefined)
        .map((option) => option.name.toLowerCase());
    const problem =
        missing.length > 0
            ? `Choose the ${missing.join(' and ')} first.`
            : problemOf(item, draft, items, lines);
    const { most } = mostOf(item, draft, items, lines);
    const tooMany =
        variant !== undefined &&
        inStock(variant) &&
        quantityProblem(quantity) === null &&
        problem !== null;
    const soldByPiece = variants.some(
        (each) => each.buy_price_centavos !== null,
    );

    const pick = (option: ProductOption, choice: string) => {
        if (!choiceIsOpen(variants, {}, option.name, choice, inStock)) {
            setNote(`${choice} is out of stock.`);

            return;
        }

        const next = pickChoice(
            variants,
            options,
            picked,
            option.name,
            choice,
            inStock,
        );
        const cleared = Object.keys(picked).filter(
            (name) => next[name] === undefined,
        );
        setPicked(next);
        setNote(
            cleared.length > 0
                ? `${picked[cleared[0]]} is out of stock in ${choice}. Choose another ${cleared[0].toLowerCase()}.`
                : null,
        );
    };

    return (
        <div
            ref={box}
            role="group"
            aria-label={`Choose for ${item.product_name}`}
            className={cn(
                'mt-2 scroll-mt-30 scroll-mb-4 space-y-2.5 rounded-xl border-[1.5px] border-blue-300 bg-[#F5F9FF] p-3 lg:scroll-my-0',
                className,
            )}
        >
            {variants.length > 1 &&
                options.map((option) => {
                    const choices = option.choices.map((choice) => ({
                        choice,
                        sold: choiceIsOpen(
                            variants,
                            {},
                            option.name,
                            choice,
                            inStock,
                        ),
                        fits: choiceIsOpen(
                            variants,
                            picked,
                            option.name,
                            choice,
                            inStock,
                        ),
                        // With the other choices made so far.
                        pieces: variants
                            .filter(
                                (each) =>
                                    each.choices[option.name] === choice &&
                                    Object.entries(picked).every(
                                        ([name, value]) =>
                                            name === option.name ||
                                            each.choices[name] === value,
                                    ),
                            )
                            .reduce((sum, each) => sum + each.stock_pieces, 0),
                    }));

                    return (
                        <section key={option.name}>
                            <p className="mb-1.5 text-xs font-bold text-slate-600">
                                {option.name}
                            </p>
                            {choices.length > MOST_BUTTONS ? (
                                <ChoiceList
                                    name={option.name}
                                    chosen={picked[option.name]}
                                    choices={choices}
                                    onPick={(choice) => pick(option, choice)}
                                />
                            ) : (
                                <div className="flex flex-wrap gap-1.5">
                                    {choices.map(({ choice, sold, fits }) => (
                                        <ChoiceButton
                                            key={choice}
                                            chosen={
                                                picked[option.name] === choice
                                            }
                                            out={!sold}
                                            light={!fits}
                                            title={
                                                !sold
                                                    ? 'Out of stock'
                                                    : !fits
                                                      ? 'Out of stock with your other choice'
                                                      : undefined
                                            }
                                            onClick={() => pick(option, choice)}
                                        >
                                            {choice}
                                        </ChoiceButton>
                                    ))}
                                </div>
                            )}
                        </section>
                    );
                })}

            {(soldByPiece ? 1 : 0) + packs.length > 1 && (
                <section>
                    <p className="mb-1.5 text-xs font-bold text-slate-600">
                        Buy by
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                        {soldByPiece && (
                            <ChoiceButton
                                chosen={unit === ''}
                                onClick={() => setUnit('')}
                            >
                                Piece
                            </ChoiceButton>
                        )}
                        {packs.map((pack) => (
                            <ChoiceButton
                                key={pack.id}
                                chosen={unit === String(pack.id)}
                                onClick={() => setUnit(String(pack.id))}
                            >
                                {pack.name} of {pack.pieces} ·{' '}
                                {formatPeso(pack.price_centavos)}
                            </ChoiceButton>
                        ))}
                    </div>
                </section>
            )}

            <div aria-live="polite" className="text-xs font-bold">
                {note !== null ? (
                    <p className="text-red-600">{note}</p>
                ) : tooMany ? (
                    <p className="text-red-600">{problem}</p>
                ) : (
                    variant && (
                        <p className={stockLeft(variant).tone}>
                            {stockLeft(variant).text}
                            {variants.length > 1 && ` in ${variant.label}`}
                        </p>
                    )
                )}
            </div>

            <div className="flex flex-wrap items-end justify-between gap-2">
                {showQuantity && (
                    <div>
                        <p className="mb-1.5 text-xs font-bold text-slate-600">
                            Quantity
                        </p>
                        <QuantityInput
                            value={quantity}
                            onChange={(value) => {
                                setQuantity(value);
                                setNote(null);
                            }}
                            label={`How many ${item.product_name}`}
                            most={variant ? most : item.choices.most_per_item}
                            small
                            keepTyped
                            invalid={tooMany}
                        />
                    </div>
                )}
                <div className="ml-auto flex gap-1.5">
                    <button
                        type="button"
                        onClick={onCancel}
                        className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm font-bold text-slate-700 transition hover:bg-slate-100 active:scale-95"
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        onClick={() =>
                            problem === null ? onDone(draft) : setNote(problem)
                        }
                        aria-disabled={problem !== null}
                        className={cn(
                            'h-9 rounded-lg px-4 text-sm font-black transition active:scale-95',
                            problem === null
                                ? 'bg-[#0D6EFD] text-white hover:bg-blue-700'
                                : 'bg-slate-200 text-slate-500',
                        )}
                    >
                        Done
                    </button>
                </div>
            </div>
        </div>
    );
}

function ChoiceButton({
    chosen,
    out = false,
    light = false,
    title,
    onClick,
    children,
}: {
    chosen: boolean;
    /** Out of stock: crossed out, and a click says so. */
    out?: boolean;
    /** Out of stock with the other choice made. */
    light?: boolean;
    title?: string;
    onClick: () => void;
    children: React.ReactNode;
}) {
    return (
        <button
            type="button"
            onClick={onClick}
            aria-pressed={chosen}
            aria-disabled={out}
            title={title}
            className={cn(
                'min-h-9 min-w-11 rounded-lg border px-2.5 py-1 text-sm font-bold transition active:scale-95',
                chosen
                    ? 'border-[#0D6EFD] bg-[#0D6EFD] text-white'
                    : 'border-slate-300 bg-white text-slate-800 hover:border-[#0D6EFD] hover:text-blue-700',
                !chosen &&
                    (out || light) &&
                    'border-dashed text-slate-400 hover:border-slate-300 hover:text-slate-500',
                out && 'line-through',
            )}
        >
            {children}
        </button>
    );
}

/** An option with many choices, as a list with a search and the pieces left. */
function ChoiceList({
    name,
    chosen,
    choices,
    onPick,
}: {
    name: string;
    chosen: string | undefined;
    choices: { choice: string; sold: boolean; pieces: number }[];
    onPick: (choice: string) => void;
}) {
    const [open, setOpen] = useState(false);
    const [term, setTerm] = useState('');
    const matches = choices.filter(({ choice }) =>
        choice.toLowerCase().includes(term.trim().toLowerCase()),
    );

    return (
        <>
            <button
                type="button"
                onClick={() => setOpen(!open)}
                aria-expanded={open}
                className="flex h-10 w-full items-center justify-between rounded-lg border border-slate-300 bg-white px-3 text-sm font-bold text-slate-800 transition hover:border-[#0D6EFD]"
            >
                {chosen ?? `Choose the ${name.toLowerCase()}`}
                <ChevronDown
                    size={17}
                    className={cn('transition', open && 'rotate-180')}
                />
            </button>
            {open && (
                <div className="mt-1 rounded-xl border border-slate-300 bg-white p-2 shadow-lg">
                    <label className="flex h-9 items-center gap-2 rounded-lg border border-slate-200 px-2.5 text-slate-400 focus-within:border-blue-400">
                        <Search size={15} />
                        <input
                            autoFocus
                            value={term}
                            maxLength={60}
                            onChange={(event) => setTerm(event.target.value)}
                            placeholder={`Search ${choices.length} choices`}
                            aria-label={`Search ${name}`}
                            className="w-full bg-transparent text-sm text-slate-800 outline-none"
                        />
                    </label>
                    <div className="mt-1 max-h-48 overflow-y-auto">
                        {matches.map(({ choice, sold, pieces }) => (
                            <button
                                key={choice}
                                type="button"
                                onClick={() => {
                                    onPick(choice);

                                    if (sold) {
                                        setOpen(false);
                                        setTerm('');
                                    }
                                }}
                                aria-disabled={!sold}
                                className={cn(
                                    'flex min-h-9 w-full items-center justify-between gap-2 rounded-md px-2.5 text-left text-sm font-bold transition',
                                    choice === chosen
                                        ? 'bg-[#0D6EFD] text-white'
                                        : sold
                                          ? 'hover:bg-blue-50'
                                          : 'text-slate-400',
                                )}
                            >
                                {choice}
                                <span
                                    className={cn(
                                        'shrink-0 text-xs',
                                        choice !== chosen &&
                                            (pieces > 0
                                                ? 'text-emerald-700'
                                                : 'text-red-600'),
                                    )}
                                >
                                    {pieces > 0
                                        ? `${formatUnits(pieces, 'Piece')} left`
                                        : 'Out of stock'}
                                </span>
                            </button>
                        ))}
                        {matches.length === 0 && (
                            <p className="px-2.5 py-3 text-sm text-slate-500">
                                Nothing matches &ldquo;{term.trim()}&rdquo;.
                            </p>
                        )}
                    </div>
                </div>
            )}
        </>
    );
}
