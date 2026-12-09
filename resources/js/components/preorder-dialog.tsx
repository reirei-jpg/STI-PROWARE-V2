import { useForm, useHttp, usePage } from '@inertiajs/react';
import {
    CalendarClock,
    Clock,
    Heart,
    LoaderCircle,
    Plus,
    Trash2,
    Truck,
} from 'lucide-react';
import { createContext, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import StorefrontController from '@/actions/App/Http/Controllers/StorefrontController';
import StudentPreorderController from '@/actions/App/Http/Controllers/StudentPreorderController';
import WishlistController from '@/actions/App/Http/Controllers/WishlistController';
import { PickerTop, StockPill } from '@/components/add-to-cart-dialog';
import { showToast } from '@/components/flash-popup';
import InputError from '@/components/input-error';
import OptionRow from '@/components/option-row';
import QuantityInput from '@/components/quantity-input';
import { useSignInPrompt } from '@/components/sign-in-prompt';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { formatDateOrdered, formatPeso } from '@/lib/format';
import { MAX_PER_ITEM, typedQuantity } from '@/lib/number-input';
import { pickChoice, pickedVariant, startingPicks } from '@/lib/option-picker';
import type { Picked } from '@/lib/option-picker';
import { PREORDER_PRICE_MAY_CHANGE } from '@/lib/preorder-price';
import { isBuyer, NOT_A_BUYER } from '@/lib/roles';
import { formatUnits } from '@/lib/units';
import { cn } from '@/lib/utils';
import type {
    StorefrontProductDetails,
    StorefrontTileProduct,
    User,
} from '@/types';

const PreorderContext = createContext<(product: StorefrontTileProduct) => void>(
    () => {},
);

/**
 * The Preorder button's behaviour on the storefront: a signed-out visitor is
 * asked to sign in; a signed-in student gets the Preorder form. Wrap the
 * storefront in this provider (inside the sign-in prompt) and call
 * `usePreorder()` to start a preorder.
 */
export function PreorderProvider({ children }: { children: ReactNode }) {
    const { auth } = usePage<{ auth: { user: User | null } }>().props;
    const openSignIn = useSignInPrompt();
    const [product, setProduct] = useState<StorefrontTileProduct | null>(null);

    const start = (chosen: StorefrontTileProduct) => {
        if (auth.user === null) {
            openSignIn();

            return;
        }

        setProduct(chosen);
    };

    return (
        <PreorderContext.Provider value={start}>
            {children}
            <PreorderDialog
                product={product}
                isStudent={isBuyer(auth.user)}
                onClose={() => setProduct(null)}
            />
        </PreorderContext.Provider>
    );
}

export function usePreorder(): (product: StorefrontTileProduct) => void {
    return useContext(PreorderContext);
}

/** "Dec 20" (the year only when it is not this year). */
function shortDate(date: string): string {
    return formatDateOrdered(date).replace(`, ${new Date().getFullYear()}`, '');
}

/**
 * The Preorder window (10 Dec 2026, the user's chosen design: the Add to
 * Cart window in yellow). A preorder is a reservation, paid at the cashier
 * with its preorder slip, that tells the PROWARE office how many to order:
 * of a Coming Soon product, or of an item for sale that is out of stock
 * (only its sizes that can be preordered; the student is notified when it
 * is back in stock).
 */
function PreorderDialog({
    product,
    isStudent,
    onClose,
}: {
    product: StorefrontTileProduct | null;
    isStudent: boolean;
    onClose: () => void;
}) {
    const http = useHttp<Record<string, never>, StorefrontProductDetails>({});
    const [details, setDetails] = useState<StorefrontProductDetails | null>(
        null,
    );
    const [failed, setFailed] = useState(false);

    const load = () => {
        if (product === null) {
            return;
        }

        setDetails(null);
        setFailed(false);

        void http
            .get(StorefrontController.show(product.id).url, {
                onSuccess: (response) => setDetails(response),
                onHttpException: () => {
                    setFailed(true);

                    return false;
                },
                onNetworkError: () => {
                    setFailed(true);

                    return false;
                },
            })
            .catch(() => setFailed(true));
    };

    useEffect(() => {
        if (product === null || !isStudent || !product.accepts_preorders) {
            return;
        }

        load();
        // Load once per opened product; `http` changes on every render.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [product?.id, isStudent]);

    const message = (text: ReactNode) => (
        <div className="px-6 py-8 text-center text-sm leading-6 text-slate-600">
            {text}
        </div>
    );

    return (
        <Dialog
            open={product !== null}
            onOpenChange={(open) => !open && onClose()}
        >
            <DialogContent className="flex max-h-[92vh] flex-col gap-0 overflow-hidden rounded-[22px] border-slate-200 p-0 sm:max-w-[500px] [&>button:last-child]:hidden">
                {product &&
                    (isStudent &&
                    product.accepts_preorders &&
                    details !== null ? (
                        <PreorderForm details={details} onClose={onClose} />
                    ) : (
                        <>
                            <PickerTop
                                photoUrl={product.photo_url}
                                name={product.name}
                                preorder
                            />
                            {!isStudent
                                ? message(NOT_A_BUYER)
                                : !product.accepts_preorders
                                  ? message(
                                        `Preorders for this item are closed${product.preorders_close_on ? ` (the last day was ${formatDateOrdered(product.preorders_close_on)})` : ''}.`,
                                    )
                                  : failed
                                    ? message(
                                          <>
                                              The item could not be loaded.
                                              Check your internet connection and
                                              try again.
                                              <button
                                                  type="button"
                                                  onClick={load}
                                                  className="mx-auto mt-3 flex h-10 items-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-black text-slate-800 transition hover:bg-slate-50 active:scale-95"
                                              >
                                                  Try Again
                                              </button>
                                          </>,
                                      )
                                    : message(
                                          <span className="flex items-center justify-center gap-2 text-slate-500">
                                              <LoaderCircle
                                                  size={18}
                                                  className="animate-spin"
                                              />
                                              Loading...
                                          </span>,
                                      )}
                        </>
                    ))}
            </DialogContent>
        </Dialog>
    );
}

type PreorderLine = { product_variant_id: string; quantity: string };

function PreorderForm({
    details,
    onClose,
}: {
    details: StorefrontProductDetails;
    onClose: () => void;
}) {
    // An item for sale that is out of stock: only its sizes that can be
    // preordered. A Coming Soon product: any size, nothing is in stock yet.
    const restock = details.status !== 'preorder';
    // The most of one size this buyer can preorder (BuyerLimit on the server).
    const limit = details.most_per_item ?? MAX_PER_ITEM;
    const canPreorder = (variant: { can_preorder: boolean }) =>
        !restock || variant.can_preorder;
    // Nothing chosen yet, except an option with only one choice.
    const nothingPicked = (): Picked =>
        Object.fromEntries(
            details.options
                .filter((option) => option.choices.length === 1)
                .map((option) => [option.name, option.choices[0]]),
        );
    const [picked, setPicked] = useState<Picked>(() =>
        startingPicks(details.variants, canPreorder),
    );
    const [quantityText, setQuantityText] = useState('1');
    // The sizes kept with "+ Another Size": one Preorder button sends them all.
    const form = useForm<{ items: PreorderLine[] }>({ items: [] });
    const wishlistForm = useForm({ product_variant_id: '' });
    const { data, setData, processing, errors } = form;
    const hasChoices = details.variants.length > 1;
    const quantity = typedQuantity(quantityText) ?? 0;
    const listing = data.items.length > 0;
    // The product's Most per buyer: pieces this buyer can still get, all
    // sizes together, less what this preorder already lists (null: none).
    const perBuyerLeft = details.per_buyer_left ?? null;
    const productMost = (except?: PreorderLine) =>
        perBuyerLeft === null
            ? limit
            : Math.min(
                  limit,
                  Math.max(
                      0,
                      perBuyerLeft -
                          data.items
                              .filter((line) => line !== except)
                              .reduce(
                                  (sum, line) =>
                                      sum + (typedQuantity(line.quantity) ?? 0),
                                  0,
                              ),
                  ),
              );
    // Adding to a size already listed adds to it, so all listed pieces count.
    const chosenMost = productMost();
    const stoppedByProduct = perBuyerLeft !== null && chosenMost < limit;
    const perBuyerText =
        details.most_per_buyer === null
            ? ''
            : `Each buyer can get at most ${formatUnits(details.most_per_buyer, 'Piece')} of this item`;
    const chosen = pickedVariant(details.variants, details.options, picked);
    const chosenId =
        chosen !== undefined && canPreorder(chosen) ? String(chosen.id) : '';
    const variantOf = (variantId: string) =>
        details.variants.find((variant) => String(variant.id) === variantId);
    const labelOf = (variantId: string) =>
        hasChoices ? (variantOf(variantId)?.label ?? '') : 'Piece';
    const existing = data.items.find(
        (line) => line.product_variant_id === chosenId,
    );
    const canAddChosen =
        chosenId !== '' && quantity >= 1 && quantity <= chosenMost;
    // The choice being made now goes in too, once it is complete.
    const liveLine: PreorderLine | null =
        canAddChosen && existing === undefined
            ? { product_variant_id: chosenId, quantity: String(quantity) }
            : null;
    const lines: PreorderLine[] = liveLine
        ? [...data.items, liveLine]
        : data.items;
    const totalPieces = lines.reduce(
        (sum, line) => sum + (typedQuantity(line.quantity) ?? 0),
        0,
    );
    // The early-bird price for the next pieces preordered, then the price.
    const earlyBird =
        !restock && details.early_bird && details.early_bird.pieces_left > 0
            ? details.early_bird
            : null;
    const lineCosts = lines.map((line) => ({
        line,
        pieces: typedQuantity(line.quantity) ?? 0,
        price:
            variantOf(line.product_variant_id)?.sale_price_centavos ??
            variantOf(line.product_variant_id)?.price_centavos ??
            details.price.piece_centavos ??
            0,
    }));
    const { total } = lineCosts.reduce(
        (sum, { pieces, price }) => {
            const early = earlyBird
                ? Math.min(pieces, Math.max(0, sum.earlyLeft))
                : 0;

            return {
                total:
                    sum.total +
                    early * (earlyBird?.price_centavos ?? 0) +
                    (pieces - early) * price,
                earlyLeft: sum.earlyLeft - early,
            };
        },
        { total: 0, earlyLeft: earlyBird?.pieces_left ?? 0 },
    );
    const errorFor = (index: number) =>
        errors[`items.${index}.product_variant_id` as keyof typeof errors] ??
        errors[`items.${index}.quantity` as keyof typeof errors];
    const listErrors = lines
        .map((_, index) => errorFor(index))
        .filter((message) => message !== undefined);
    const missingText =
        details.options
            .filter((option) => !picked[option.name])
            .map((option) => option.name.toLowerCase())
            .join(' and ') || 'size or color';
    const wrongLine = lines.some((line) => {
        const typed = typedQuantity(line.quantity) ?? 0;

        return typed < 1 || typed > productMost(line);
    });
    // Why Preorder cannot be pressed yet (said when it is pressed).
    const whyNot =
        lines.length > 0
            ? wrongLine
                ? 'Fix the quantity first.'
                : null
            : chosenMost === 0
              ? `${perBuyerText}. You have reached it.`
              : chosen === undefined
                ? `Choose the ${missingText} first.`
                : chosenId === ''
                  ? `${chosen.label} cannot be preordered. Choose another ${hasChoices ? 'size or color' : 'item'}.`
                  : 'Fix the quantity first.';
    const anotherText = details.options.some(
        (option) => option.name.toLowerCase() === 'size',
    )
        ? 'Another Size'
        : `Another ${details.options[0]?.name ?? 'Choice'}`;

    const resetPick = () => {
        setPicked(nothingPicked());
        setQuantityText('1');
    };

    const addChosen = () => {
        if (!canAddChosen) {
            showToast({
                type: 'info',
                message: listing
                    ? `Choose the next ${anotherText.replace('Another ', '').toLowerCase()} first.`
                    : (whyNot ?? `Choose the ${missingText} first.`),
            });

            return;
        }

        setData(
            'items',
            existing
                ? data.items.map((line) =>
                      line === existing
                          ? {
                                ...line,
                                quantity: String(
                                    Math.min(
                                        limit,
                                        (typedQuantity(line.quantity) ?? 0) +
                                            quantity,
                                    ),
                                ),
                            }
                          : line,
                  )
                : [
                      ...data.items,
                      {
                          product_variant_id: chosenId,
                          quantity: String(quantity),
                      },
                  ],
        );
        form.clearErrors();
        resetPick();
    };

    // Add to Wishlist: the size chosen now (or the item without one).
    const addToWishlist = () => {
        if (hasChoices && chosen === undefined) {
            showToast({
                type: 'info',
                message: `Choose the ${missingText} first.`,
            });

            return;
        }

        wishlistForm.transform(() => ({
            product_variant_id: chosen ? String(chosen.id) : '',
        }));
        wishlistForm.post(WishlistController.store(details.id).url, {
            preserveScroll: true,
            onSuccess: () => (listing ? resetPick() : onClose()),
        });
    };

    const stock = restock
        ? details.available_soon
            ? { text: 'Available soon', tone: 'text-blue-700' }
            : { text: 'Out of stock', tone: 'text-red-600' }
        : null;

    const perBuyerNote = stoppedByProduct && (
        <p
            data-test="quantity-problem"
            className={cn(
                'text-sm font-bold',
                chosenMost === 0 || quantity > chosenMost
                    ? 'text-red-600'
                    : 'text-amber-700',
            )}
        >
            {chosenMost === 0
                ? `${perBuyerText}. You have reached it with ${listing ? 'this preorder, your cart, orders or preorders' : 'your cart, orders or preorders'}.`
                : `${perBuyerText}. You can preorder ${formatUnits(chosenMost, 'Piece')} more.`}
        </p>
    );

    const anotherButton = hasChoices && (
        <button
            type="button"
            onClick={addChosen}
            aria-disabled={!canAddChosen}
            title={
                canAddChosen
                    ? 'Keep this choice and choose another'
                    : 'Choose the size or color first'
            }
            className={cn(
                'inline-flex h-10 items-center gap-1.5 rounded-[11px] border-[1.5px] border-dashed bg-white px-3 text-[13px] font-extrabold transition active:scale-95',
                canAddChosen
                    ? 'border-blue-300 text-blue-700 hover:border-[#0D6EFD] hover:bg-[#F5F9FF]'
                    : 'border-slate-300 text-slate-400',
            )}
        >
            <Plus size={15} />
            {anotherText}
        </button>
    );

    return (
        <form
            onSubmit={(event) => {
                event.preventDefault();

                if (whyNot !== null) {
                    showToast({ type: 'info', message: whyNot });

                    return;
                }

                form.transform(() => ({ items: lines }));
                form.post(StudentPreorderController.store(details.id).url, {
                    preserveScroll: true,
                    onSuccess: onClose,
                });
            }}
            className="flex min-h-0 flex-col"
        >
            <PickerTop
                photoUrl={details.photo_url}
                name={details.name}
                preorder
            >
                <p className="mt-1 text-[25px] leading-tight font-black tracking-tight text-slate-900">
                    {formatPeso(
                        (chosen?.sale_price_centavos ??
                            chosen?.price_centavos ??
                            details.price.piece_centavos) ||
                            0,
                    )}
                </p>
                {!restock && details.early_bird && (
                    <p
                        className={cn(
                            'text-[12.5px] font-extrabold',
                            earlyBird ? 'text-emerald-700' : 'text-slate-500',
                        )}
                    >
                        {earlyBird
                            ? `Early bird: ${formatPeso(earlyBird.price_centavos)} each · ${earlyBird.pieces_left} left`
                            : 'All early-bird pieces are taken'}
                    </p>
                )}
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {stock && <StockPill text={stock.text} tone={stock.tone} />}
                    {!restock && details.preorders_close_on && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-white px-2.5 py-0.5 text-xs font-extrabold text-amber-700">
                            <Clock size={13} />
                            Closes {shortDate(details.preorders_close_on)}
                        </span>
                    )}
                    {!restock && details.expected_arrival && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-blue-100 bg-white px-2.5 py-0.5 text-xs font-extrabold text-blue-700">
                            <Truck size={13} />
                            Arrives {details.expected_arrival}
                        </span>
                    )}
                    {details.most_per_buyer !== null && (
                        <span
                            data-test="per-buyer-limit"
                            className="inline-flex items-center rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-xs font-bold text-slate-600"
                        >
                            Limit:{' '}
                            {formatUnits(details.most_per_buyer, 'Piece')} per
                            buyer
                            {perBuyerLeft !== null &&
                                perBuyerLeft < details.most_per_buyer &&
                                (perBuyerLeft === 0
                                    ? ' · limit reached'
                                    : ` · ${formatUnits(perBuyerLeft, 'Piece')} more`)}
                        </span>
                    )}
                </div>
            </PickerTop>

            <div className="space-y-3 overflow-y-auto px-[18px] pt-1 pb-3.5">
                {hasChoices &&
                    details.options.map((option) => (
                        <OptionRow
                            key={option.name}
                            option={option}
                            picked={picked}
                            variants={details.variants}
                            canPick={canPreorder}
                            solid
                            onPick={(choice) =>
                                setPicked(
                                    pickChoice(
                                        details.variants,
                                        details.options,
                                        picked,
                                        option.name,
                                        choice,
                                        canPreorder,
                                    ),
                                )
                            }
                        />
                    ))}

                {listing ? (
                    <section className="space-y-2">
                        <ul className="divide-y divide-[#eef2f7] rounded-[14px] border border-slate-200 bg-[#fbfdff] px-2.5">
                            {lineCosts.map(({ line, pieces }, index) => {
                                const isLive = line === liveLine;

                                return (
                                    <li
                                        key={`${line.product_variant_id}-${isLive ? 'now' : 'kept'}`}
                                        className="space-y-1 py-2"
                                    >
                                        <div className="flex items-center gap-2.5">
                                            {details.photo_url ? (
                                                <img
                                                    src={details.photo_url}
                                                    alt=""
                                                    className="size-9 shrink-0 rounded-[9px] object-cover"
                                                />
                                            ) : (
                                                <span className="size-9 shrink-0 rounded-[9px] bg-slate-100" />
                                            )}
                                            <span className="min-w-0 flex-1 leading-tight">
                                                <b className="block truncate text-[13.5px] font-black text-slate-900">
                                                    {labelOf(
                                                        line.product_variant_id,
                                                    )}
                                                </b>
                                                <span className="text-xs font-bold text-slate-500">
                                                    {formatUnits(
                                                        pieces,
                                                        'Piece',
                                                    )}
                                                </span>
                                            </span>
                                            <QuantityInput
                                                value={line.quantity}
                                                onChange={(value) =>
                                                    isLive
                                                        ? setQuantityText(value)
                                                        : setData(
                                                              'items',
                                                              data.items.map(
                                                                  (other) =>
                                                                      other ===
                                                                      line
                                                                          ? {
                                                                                ...other,
                                                                                quantity:
                                                                                    value,
                                                                            }
                                                                          : other,
                                                              ),
                                                          )
                                                }
                                                label={`How many ${labelOf(line.product_variant_id)}`}
                                                most={Math.max(
                                                    1,
                                                    isLive
                                                        ? chosenMost
                                                        : productMost(line),
                                                )}
                                                small
                                                tone="amber"
                                            />
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    isLive
                                                        ? resetPick()
                                                        : setData(
                                                              'items',
                                                              data.items.filter(
                                                                  (other) =>
                                                                      other !==
                                                                      line,
                                                              ),
                                                          )
                                                }
                                                aria-label={`Remove ${labelOf(line.product_variant_id)}`}
                                                title="Remove"
                                                className="flex size-9 shrink-0 items-center justify-center rounded-[9px] border-[1.5px] border-red-200 bg-white text-red-600 transition hover:bg-red-50 active:scale-90"
                                            >
                                                <Trash2 size={15} />
                                            </button>
                                        </div>
                                        <InputError message={errorFor(index)} />
                                    </li>
                                );
                            })}
                        </ul>
                        {perBuyerNote}
                        <div className="flex justify-end">{anotherButton}</div>
                    </section>
                ) : (
                    <section className="space-y-2">
                        <p className="text-xs font-bold text-slate-600">
                            Quantity
                        </p>
                        <div className="flex flex-wrap items-center gap-2">
                            <QuantityInput
                                value={quantityText}
                                onChange={setQuantityText}
                                label="How many"
                                tone="amber"
                                most={Math.max(1, chosenMost)}
                            />
                            {anotherButton && (
                                <span className="ml-auto">{anotherButton}</span>
                            )}
                        </div>
                        {perBuyerNote}
                    </section>
                )}

                {!listing &&
                    listErrors.map((message) => (
                        <InputError key={message} message={message} />
                    ))}
                <InputError message={errors.items} />
                <InputError message={wishlistForm.errors.product_variant_id} />

                <p className="text-xs leading-5 text-slate-500">
                    {restock &&
                        'You will be notified when it is back in stock. '}
                    {PREORDER_PRICE_MAY_CHANGE}
                </p>
            </div>

            <div className="flex items-center gap-3 border-t border-[#eef2f7] bg-[#fbfdff] px-[18px] pt-3 pb-4">
                <button
                    type="button"
                    onClick={addToWishlist}
                    disabled={wishlistForm.processing}
                    data-test="add-to-wishlist"
                    aria-label="Add to Wishlist"
                    title={
                        hasChoices && chosen === undefined
                            ? 'Choose the size and color first'
                            : chosen && hasChoices
                              ? `Add ${chosen.label} to your wishlist`
                              : 'Add to your wishlist'
                    }
                    className="flex size-12 shrink-0 items-center justify-center rounded-[13px] border-[1.5px] border-pink-300 bg-white text-pink-600 transition hover:bg-pink-50 active:scale-90 disabled:cursor-wait"
                >
                    {wishlistForm.processing ? (
                        <LoaderCircle size={19} className="animate-spin" />
                    ) : (
                        <Heart size={20} />
                    )}
                </button>
                <span className="mr-auto leading-tight">
                    <span className="mb-0.5 flex items-center gap-1.5 text-xs font-bold text-slate-500">
                        Total
                        {lines.length > 0 && (
                            <span className="rounded-full bg-[#eef2f7] px-2 py-px text-[11.5px] font-extrabold text-slate-600">
                                {formatUnits(totalPieces, 'Piece')}
                            </span>
                        )}
                    </span>
                    <b className="text-[21px] font-black tracking-tight text-slate-900">
                        {formatPeso(total)}
                    </b>
                </span>
                <button
                    type="submit"
                    disabled={processing}
                    aria-disabled={whyNot !== null}
                    className={cn(
                        'inline-flex h-12 w-[210px] items-center justify-center gap-2 rounded-[13px] text-[15px] font-black transition active:scale-95 disabled:cursor-wait disabled:opacity-70',
                        whyNot === null
                            ? 'bg-linear-to-b from-[#ffd34d] to-[#FFC107] text-amber-950 shadow-[0_8px_18px_rgba(245,158,11,.3)] hover:brightness-105'
                            : 'bg-slate-200 text-slate-500',
                    )}
                >
                    {processing ? (
                        <LoaderCircle size={17} className="animate-spin" />
                    ) : (
                        <CalendarClock size={17} />
                    )}
                    {lines.length > 1 ? `Preorder ${totalPieces}` : 'Preorder'}
                </button>
            </div>
        </form>
    );
}
