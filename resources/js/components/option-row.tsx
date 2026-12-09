import { choiceIsOpen } from '@/lib/option-picker';
import type {
    Picked,
    PickableVariant,
    ProductOption,
} from '@/lib/option-picker';
import { cn } from '@/lib/utils';

/**
 * One option of a product as a row of choices, e.g. "Color: Black, White,
 * Blue". A choice that does not go with the others chosen is lighter but
 * can still be picked (the others are then cleared); one that is not sold
 * or has no stock at all is crossed out. With `isOut`, a choice that is
 * out of stock (with the others chosen) is crossed out but can still be
 * picked, e.g. to preorder it.
 */
export default function OptionRow<V extends PickableVariant>({
    option,
    picked,
    variants,
    canPick,
    isOut,
    onPick,
    tone = 'blue',
    solid = false,
    photoFor,
}: {
    option: ProductOption;
    picked: Picked;
    variants: V[];
    canPick: (variant: V) => boolean;
    isOut?: (variant: V) => boolean;
    onPick: (choice: string) => void;
    tone?: 'blue' | 'amber';
    /** The Add to Cart window's look (9 Dec 2026): the choice is filled blue, an out-of-stock one amber; the heading has no "· chosen". */
    solid?: boolean;
    /** A small photo beside a choice (a color with its own photo). */
    photoFor?: (choice: string) => string | undefined;
}) {
    return (
        <section className="space-y-2">
            <p
                className={
                    solid
                        ? 'text-xs font-bold text-slate-600'
                        : 'text-sm font-black text-slate-700'
                }
            >
                {option.name}
                {!solid && picked[option.name] && (
                    <span className="ml-1.5 font-semibold text-slate-500">
                        · {picked[option.name]}
                    </span>
                )}
            </p>
            <div className="flex flex-wrap gap-2">
                {option.choices.map((choice) => {
                    const chosen = picked[option.name] === choice;
                    const sold = choiceIsOpen(
                        variants,
                        {},
                        option.name,
                        choice,
                        canPick,
                    );
                    const fitsOthers = choiceIsOpen(
                        variants,
                        picked,
                        option.name,
                        choice,
                        canPick,
                    );
                    // Every size that fits is out of stock (still pickable).
                    const out =
                        isOut !== undefined &&
                        sold &&
                        !choiceIsOpen(
                            variants,
                            fitsOthers ? picked : {},
                            option.name,
                            choice,
                            (variant) => canPick(variant) && !isOut(variant),
                        );

                    return (
                        <button
                            key={choice}
                            type="button"
                            disabled={!sold}
                            onClick={() => onPick(choice)}
                            title={
                                !sold
                                    ? 'Not available'
                                    : !fitsOthers
                                      ? 'Not available with your other choice'
                                      : out
                                        ? 'Out of stock'
                                        : undefined
                            }
                            className={cn(
                                solid
                                    ? 'inline-flex min-h-9.5 min-w-11.5 items-center justify-center gap-2 rounded-[11px] border-[1.5px] px-3 py-1 text-sm font-bold transition active:scale-95'
                                    : 'min-w-14 rounded-xl border px-3 py-2 text-sm font-bold transition',
                                solid && chosen && out
                                    ? 'border-amber-500 bg-amber-50 text-amber-900'
                                    : solid && chosen
                                      ? 'border-[#0D6EFD] bg-[#0D6EFD] text-white'
                                      : solid
                                        ? 'border-slate-300 bg-white text-slate-800 hover:border-[#0D6EFD] hover:bg-[#F5F9FF] hover:text-blue-700'
                                        : chosen
                                          ? tone === 'amber'
                                              ? 'border-amber-500 bg-amber-50 text-amber-900'
                                              : 'border-[#0D6EFD] bg-blue-50 text-blue-800'
                                          : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300',
                                !chosen &&
                                    sold &&
                                    !fitsOthers &&
                                    'border-dashed text-slate-400',
                                out &&
                                    !(solid && chosen) &&
                                    'line-through decoration-slate-400',
                                out &&
                                    !chosen &&
                                    'border-dashed text-slate-400',
                                !sold &&
                                    'cursor-not-allowed border-dashed bg-slate-50 text-slate-400 line-through hover:border-slate-200',
                            )}
                        >
                            {photoFor?.(choice) && (
                                <img
                                    src={photoFor(choice)}
                                    alt=""
                                    className="-ml-1.5 size-6 rounded-md object-cover"
                                />
                            )}
                            {choice}
                        </button>
                    );
                })}
            </div>
        </section>
    );
}
