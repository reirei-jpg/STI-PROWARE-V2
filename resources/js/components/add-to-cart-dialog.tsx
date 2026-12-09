import { useForm, useHttp, usePage } from '@inertiajs/react';
import {
    CalendarClock,
    Heart,
    LoaderCircle,
    Plus,
    ShoppingCart,
    Trash2,
    X,
} from 'lucide-react';
import { createContext, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import CartController from '@/actions/App/Http/Controllers/CartController';
import StorefrontController from '@/actions/App/Http/Controllers/StorefrontController';
import StudentPreorderController from '@/actions/App/Http/Controllers/StudentPreorderController';
import WishlistController from '@/actions/App/Http/Controllers/WishlistController';
import { showToast } from '@/components/flash-popup';
import InputError from '@/components/input-error';
import { useSignInPrompt } from '@/components/sign-in-prompt';
import {
    Dialog,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import OptionRow from '@/components/option-row';
import QuantityInput from '@/components/quantity-input';
import { stockLeft } from '@/components/stock-left';
import { formatPeso } from '@/lib/format';
import {
    buyerLimitMessage,
    MAX_PER_ITEM,
    quantityProblem,
    typedQuantity,
} from '@/lib/number-input';
import { pickChoice, pickedVariant, startingPicks } from '@/lib/option-picker';
import type { Picked } from '@/lib/option-picker';
import { PREORDER_PRICE_MAY_CHANGE } from '@/lib/preorder-price';
import { formatUnits } from '@/lib/units';
import { cn } from '@/lib/utils';
import type {
    StorefrontBuyPack,
    StorefrontProductDetails,
    StorefrontTileProduct,
    User,
} from '@/types';
import { isBuyer, NOT_A_BUYER } from '@/lib/roles';

const AddToCartContext = createContext<
    (product: StorefrontTileProduct, variantId?: number | null) => void
>(() => {});

/**
 * The Add to Cart button's behaviour on the storefront: a signed-out visitor
 * is asked to sign in; a signed-in student gets the picker. Wrap the
 * storefront in this provider (inside the sign-in prompt) and call
 * `useAddToCart()` to open it.
 */
export function AddToCartProvider({ children }: { children: ReactNode }) {
    const { auth } = usePage<{ auth: { user: User | null } }>().props;
    const openSignIn = useSignInPrompt();
    const [product, setProduct] = useState<StorefrontTileProduct | null>(null);
    // A size or color to start with (e.g. the one saved in the wishlist).
    const [startVariantId, setStartVariantId] = useState<number | null>(null);

    const start = (
        chosen: StorefrontTileProduct,
        variantId: number | null = null,
    ) => {
        if (auth.user === null) {
            openSignIn();

            return;
        }

        setStartVariantId(variantId);
        setProduct(chosen);
    };

    return (
        <AddToCartContext.Provider value={start}>
            {children}
            <AddToCartDialog
                product={product}
                startVariantId={startVariantId}
                isStudent={isBuyer(auth.user)}
                onClose={() => setProduct(null)}
            />
        </AddToCartContext.Provider>
    );
}

export function useAddToCart(): (
    product: StorefrontTileProduct,
    variantId?: number | null,
) => void {
    return useContext(AddToCartContext);
}

/**
 * The picker (9 Dec 2026, the user's chosen small window): the photo, price
 * and how many are left at the top; the size or color, by the piece or by a
 * pack, and how many; Add to Wishlist (the heart), the total and Add to Cart
 * at the bottom. A sold-out size can still be picked: it says Out of stock,
 * and the button becomes Preorder (the student is notified when it is
 * back), or it says it will not be restocked. "+ Another Size" keeps the
 * choice in a list and lets the next one be chosen; everything in the list
 * goes to the cart together.
 */
function AddToCartDialog({
    product,
    startVariantId,
    isStudent,
    onClose,
}: {
    product: StorefrontTileProduct | null;
    startVariantId: number | null;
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
        if (product === null || !isStudent) {
            return;
        }

        load();
        // Load once per opened product; `http` changes on every render.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [product?.id, isStudent]);

    return (
        <Dialog
            open={product !== null}
            onOpenChange={(open) => !open && onClose()}
        >
            <DialogContent className="flex max-h-[92vh] flex-col gap-0 overflow-hidden rounded-[22px] border-slate-200 p-0 sm:max-w-[500px] [&>button:last-child]:hidden">
                {product &&
                    (isStudent && details !== null ? (
                        <PickerForm
                            details={details}
                            startVariantId={startVariantId}
                            onClose={onClose}
                        />
                    ) : (
                        <>
                            <PickerTop
                                photoUrl={product.photo_url}
                                name={product.name}
                            />
                            {!isStudent ? (
                                <p className="px-6 py-8 text-center text-sm leading-6 text-slate-600">
                                    {NOT_A_BUYER}
                                </p>
                            ) : failed ? (
                                <div className="px-6 py-8 text-center">
                                    <p className="text-sm text-slate-600">
                                        The item could not be loaded. Check your
                                        internet connection and try again.
                                    </p>
                                    <button
                                        type="button"
                                        onClick={load}
                                        className="mt-3 inline-flex h-10 items-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-black text-slate-800 transition hover:bg-slate-50 active:scale-95"
                                    >
                                        Try Again
                                    </button>
                                </div>
                            ) : (
                                <p className="flex items-center justify-center gap-2 px-6 py-10 text-sm text-slate-500">
                                    <LoaderCircle
                                        size={18}
                                        className="animate-spin"
                                    />
                                    Loading...
                                </p>
                            )}
                        </>
                    ))}
            </DialogContent>
        </Dialog>
    );
}

/**
 * The top of the window: the photo, the name and what is under it. The
 * Preorder window uses it too, in yellow with a PREORDER badge.
 */
export function PickerTop({
    photoUrl,
    name,
    percentOff = null,
    preorder = false,
    children,
}: {
    photoUrl: string | null;
    name: string;
    percentOff?: number | null;
    preorder?: boolean;
    children?: ReactNode;
}) {
    return (
        <div
            className={cn(
                'relative flex gap-4 border-b bg-linear-to-b to-white p-[18px] pr-14',
                preorder
                    ? 'border-[#f3e8c8] from-[#fff7e0]'
                    : 'border-[#e8eef7] from-[#eef5ff]',
            )}
        >
            <span className="relative size-[108px] shrink-0">
                {photoUrl ? (
                    <img
                        src={photoUrl}
                        alt=""
                        className="size-full rounded-2xl border-[3px] border-white object-cover shadow-[0_6px_16px_rgba(15,23,42,.18)]"
                    />
                ) : (
                    <span className="flex size-full items-center justify-center rounded-2xl border-[3px] border-white bg-slate-100 text-slate-300 shadow-[0_6px_16px_rgba(15,23,42,.18)]">
                        <ShoppingCart size={30} />
                    </span>
                )}
                {preorder && (
                    <span className="absolute bottom-1.5 left-1.5 rounded-full bg-[#FFC107] px-2 py-1 text-[11px] font-black text-amber-950 shadow-[0_3px_8px_rgba(0,0,0,.2)]">
                        PREORDER
                    </span>
                )}
                {!preorder && percentOff !== null && (
                    <span className="absolute bottom-1.5 left-1.5 rounded-full bg-[#FFD400] px-2 py-1 text-xs font-black text-slate-900 shadow-[0_3px_8px_rgba(0,0,0,.2)]">
                        −{percentOff}%
                    </span>
                )}
            </span>
            <div className="min-w-0 pt-1">
                <DialogTitle className="text-[17px] leading-snug font-black tracking-tight text-slate-900">
                    {name}
                </DialogTitle>
                <DialogDescription className="sr-only">
                    {preorder
                        ? 'Choose the size or color and how many to preorder.'
                        : 'Choose the size or color and how many, then add it to your cart.'}
                </DialogDescription>
                {children}
            </div>
            <DialogClose className="absolute top-3.5 right-3.5 flex size-[34px] items-center justify-center rounded-full bg-white text-slate-600 shadow-[0_1px_4px_rgba(15,23,42,.12)] transition hover:bg-slate-100 hover:text-slate-900 active:scale-90">
                <X size={17} />
                <span className="sr-only">Close</span>
            </DialogClose>
        </div>
    );
}

/** '' = by the piece, otherwise the pack's id. */
type UnitChoice = string;

/** A line to add: which size, by the piece or a pack, and how many. */
type CartLine = {
    product_variant_id: string;
    product_pack_id: UnitChoice;
    quantity: string;
};

type PickerVariant = StorefrontProductDetails['variants'][number];

/** A small round tag: the stock left, or why it cannot be had. */
export function StockPill({ text, tone }: { text: string; tone: string }) {
    return (
        <span
            data-test="stock-left"
            className={cn(
                'inline-flex items-center gap-1.5 rounded-full border border-blue-100 bg-white px-2.5 py-0.5 text-xs font-extrabold',
                tone,
            )}
        >
            <span className="size-2 rounded-full bg-current" />
            {text}
        </span>
    );
}

function PickerForm({
    details,
    startVariantId = null,
    onClose,
}: {
    details: StorefrontProductDetails;
    startVariantId?: number | null;
    onClose: () => void;
}) {
    // Every size can be picked; sold-out ones are crossed out and preordered.
    const anyVariant = () => true;
    const soldOut = (variant: { stock_pieces: number }) =>
        variant.stock_pieces === 0;
    // Nothing chosen yet, except an option with only one choice.
    const nothingPicked = (): Picked =>
        Object.fromEntries(
            details.options
                .filter((option) => option.choices.length === 1)
                .map((option) => [option.name, option.choices[0]]),
        );
    const [picked, setPicked] = useState<Picked>(() => {
        const startWith = details.variants.find(
            (variant) => variant.id === startVariantId,
        );

        return startWith
            ? { ...startWith.choices }
            : startingPicks(details.variants, anyVariant);
    });
    const soldByPiece = details.variants.some(
        (variant) => variant.buy_price_centavos !== null,
    );
    const firstUnit: UnitChoice = soldByPiece
        ? ''
        : String(details.buy_packs[0]?.id ?? '');
    const [unit, setUnit] = useState<UnitChoice>(firstUnit);
    const [quantityText, setQuantityText] = useState('1');
    // The choices kept with "+ Another Size": one Add to Cart puts them all in.
    const form = useForm<{ items: CartLine[] }>({ items: [] });
    // A sold-out size is preordered instead (by the piece).
    const preorderForm = useForm({ product_variant_id: '', quantity: '' });
    const wishlistForm = useForm({ product_variant_id: '' });
    const { data, setData, processing, errors } = form;

    const variantOf = (id: string) =>
        details.variants.find((item) => String(item.id) === id);
    const packOf = (id: UnitChoice) =>
        details.buy_packs.find((item) => String(item.id) === id);
    const priceOf = (
        item: PickerVariant | undefined,
        itemPack: StorefrontBuyPack | undefined,
    ) => (itemPack ? itemPack.price_centavos : item?.buy_price_centavos);
    // "Black / M", "Black / M · Box of 12", "Box of 12" (an item without
    // sizes has no size to name).
    const labelOf = (line: CartLine) => {
        const linePack = packOf(line.product_pack_id);
        const size =
            details.variants.length > 1
                ? (variantOf(line.product_variant_id)?.label ?? '')
                : '';
        const unitText = linePack
            ? `${linePack.name} of ${linePack.pieces}`
            : details.buy_packs.length > 0
              ? 'Piece'
              : '';

        return (
            [size, unitText].filter((part) => part !== '').join(' · ') ||
            'Piece'
        );
    };
    const piecesOf = (line: CartLine) =>
        (typedQuantity(line.quantity) ?? 0) *
        (packOf(line.product_pack_id)?.pieces ?? 1);
    // The most of one item this buyer can get (BuyerLimit on the server).
    const limit = details.most_per_item ?? MAX_PER_ITEM;
    // The product's Most per buyer: pieces this buyer can still get, all
    // sizes together, less what this list already has (null: no limit).
    const perBuyerLeft = details.per_buyer_left ?? null;
    const productMostFor = (
        itemPack: StorefrontBuyPack | undefined,
        except?: CartLine,
    ) => {
        if (perBuyerLeft === null) {
            return Number.POSITIVE_INFINITY;
        }

        const listed = data.items
            .filter((line) => line !== except)
            .reduce((sum, line) => sum + piecesOf(line), 0);

        return Math.floor(
            Math.max(0, perBuyerLeft - listed) / (itemPack?.pieces ?? 1),
        );
    };
    // The most of this size and unit: what still fits in its stock after
    // the other lines of the same size, at most the buyer's limit and the
    // product's Most per buyer.
    const mostFor = (
        item: PickerVariant | undefined,
        itemPack: StorefrontBuyPack | undefined,
        except?: CartLine,
    ) =>
        Math.min(
            limit,
            stockMostFor(item, itemPack, except),
            productMostFor(itemPack, except),
        );
    const stockMostFor = (
        item: PickerVariant | undefined,
        itemPack: StorefrontBuyPack | undefined,
        except?: CartLine,
    ) => {
        if (item === undefined) {
            return 0;
        }

        const listed = data.items
            .filter(
                (line) =>
                    line !== except &&
                    line.product_variant_id === String(item.id),
            )
            .reduce((sum, line) => sum + piecesOf(line), 0);

        return Math.floor(
            Math.max(0, item.stock_pieces - listed) / (itemPack?.pieces ?? 1),
        );
    };

    const variant = pickedVariant(details.variants, details.options, picked);
    const pack = packOf(unit);
    const piecesPerUnit = pack?.pieces ?? 1;
    const unitName = pack?.name ?? 'Piece';
    const unitPrice = priceOf(variant, pack);
    // This size or color by the piece is on sale (sizes may differ).
    const pieceOnSale =
        pack === undefined &&
        variant !== undefined &&
        variant.sale_price_centavos !== null &&
        variant.price_centavos !== null &&
        variant.sale_price_centavos < variant.price_centavos;
    const percentOff = pieceOnSale
        ? Math.round(
              (1 -
                  (variant.sale_price_centavos ?? 0) /
                      (variant.price_centavos ?? 1)) *
                  100,
          )
        : null;
    // The chosen size is sold out: preorder it (by the piece) instead.
    const preordering = variant !== undefined && soldOut(variant);
    const existing = data.items.find(
        (line) =>
            variant !== undefined &&
            line.product_variant_id === String(variant.id) &&
            line.product_pack_id === unit,
    );
    const most = preordering
        ? Math.min(limit, productMostFor(undefined))
        : mostFor(variant, pack);
    // The product's Most per buyer stops it before the stock and the limit.
    const stoppedByProduct =
        variant !== undefined &&
        productMostFor(preordering ? undefined : pack) <
            Math.min(limit, preordering ? limit : stockMostFor(variant, pack));
    // The buyer's limit stops it before the stock does.
    const stoppedByLimit =
        !preordering &&
        !stoppedByProduct &&
        variant !== undefined &&
        stockMostFor(variant, pack) > limit;
    const perBuyerText =
        details.most_per_buyer === null
            ? ''
            : `Each buyer can get at most ${formatUnits(details.most_per_buyer, 'Piece')} of this item`;
    const quantity = typedQuantity(quantityText) ?? 0;
    // More typed than is left: kept as typed, flagged in red, not added.
    const tooMany =
        !preordering && variant !== undefined && most > 0 && quantity > most;
    const hasChoices = details.variants.length > 1;
    const unitChoices = (soldByPiece ? 1 : 0) + details.buy_packs.length;
    // "+ Another Size" only helps when there is more than one size or unit.
    const canList = hasChoices || unitChoices > 1;
    const canAddChosen =
        variant !== undefined &&
        !preordering &&
        unitPrice !== undefined &&
        unitPrice !== null &&
        quantity >= 1 &&
        quantity <= most;
    const listing = data.items.length > 0;
    // The choice being made now goes in too, once it is complete (it is not
    // kept separately when the list already has it).
    const liveLine: CartLine | null =
        canAddChosen && existing === undefined
            ? {
                  product_variant_id: String(variant.id),
                  product_pack_id: unit,
                  quantity: String(quantity),
              }
            : null;
    const lines: CartLine[] = liveLine ? [...data.items, liveLine] : data.items;
    const total = lines.reduce(
        (sum, line) =>
            sum +
            (priceOf(
                variantOf(line.product_variant_id),
                packOf(line.product_pack_id),
            ) ?? 0) *
                (typedQuantity(line.quantity) ?? 0),
        0,
    );
    const totalPieces = lines.reduce((sum, line) => sum + piecesOf(line), 0);
    const errorFor = (index: number) =>
        errors[`items.${index}.quantity` as keyof typeof errors] ??
        errors[`items.${index}.product_pack_id` as keyof typeof errors] ??
        errors[`items.${index}.product_variant_id` as keyof typeof errors];
    const listErrors = lines
        .map((_, index) => errorFor(index))
        .filter((message) => message !== undefined);
    const anotherText = details.options.some(
        (option) => option.name.toLowerCase() === 'size',
    )
        ? 'Another Size'
        : hasChoices
          ? `Another ${details.options[0]?.name ?? 'Choice'}`
          : 'Another Pack';
    // A line with a wrong amount, or more than can be had.
    const wrongLine = lines.some((line) => {
        const typed = typedQuantity(line.quantity) ?? 0;

        return (
            typed < 1 ||
            typed >
                mostFor(
                    variantOf(line.product_variant_id),
                    packOf(line.product_pack_id),
                    line,
                )
        );
    });
    const missingText =
        details.options
            .filter((option) => !picked[option.name])
            .map((option) => option.name.toLowerCase())
            .join(' and ') || 'size or color';
    // Why Add to Cart cannot be pressed yet (said when it is pressed).
    const whyNotAdd =
        lines.length > 0
            ? wrongLine
                ? 'Fix the quantity first.'
                : null
            : variant === undefined
              ? `Choose the ${missingText} first.`
              : quantityProblem(quantityText) !== null
                ? 'Enter how many you want first.'
                : tooMany
                  ? 'Lower the quantity first.'
                  : most === 0
                    ? 'Not enough stock is left for this choice.'
                    : 'Choose the size or color first.';
    // The photo of the color chosen, when it has its own.
    const photoFor = (choice: string) =>
        details.photos.find((photo) => photo.label === choice)?.url;
    const shownPhoto =
        Object.values(picked)
            .map(photoFor)
            .find((url) => url !== undefined) ?? details.photo_url;

    const resetPick = () => {
        setPicked(nothingPicked());
        setUnit(firstUnit);
        setQuantityText('1');
    };

    const addChosen = () => {
        if (!canAddChosen) {
            showToast({
                type: 'info',
                message: listing
                    ? `Choose the next ${anotherText.replace('Another ', '').toLowerCase()} first.`
                    : (whyNotAdd ?? 'Choose the size or color first.'),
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
                                    (typedQuantity(line.quantity) ?? 0) +
                                        quantity,
                                ),
                            }
                          : line,
                  )
                : [
                      ...data.items,
                      {
                          product_variant_id: String(variant.id),
                          product_pack_id: unit,
                          quantity: String(quantity),
                      },
                  ],
        );
        form.clearErrors();
        resetPick();
    };

    // Add to Wishlist: the size or color chosen now (or the item without one),
    // to buy later. The window closes unless the list still has lines.
    const addToWishlist = () => {
        if (variant === undefined) {
            showToast({
                type: 'info',
                message: `Choose the ${missingText} first.`,
            });

            return;
        }

        wishlistForm.transform(() => ({
            product_variant_id: String(variant.id),
        }));
        wishlistForm.post(WishlistController.store(details.id).url, {
            preserveScroll: true,
            onSuccess: () => (listing ? resetPick() : onClose()),
        });
    };

    const preorderChosen = () => {
        if (variant === undefined) {
            return;
        }

        if (quantity < 1 || quantity > most) {
            showToast({ type: 'info', message: 'Fix the quantity first.' });

            return;
        }

        preorderForm.transform(() => ({
            product_variant_id: String(variant.id),
            quantity: String(quantity),
        }));
        preorderForm.post(StudentPreorderController.store(details.id).url, {
            preserveScroll: true,
            // Keep the window open when there are lines still to add.
            onSuccess: () => (listing ? resetPick() : onClose()),
        });
    };

    const notRestocked =
        preordering && variant !== undefined && !variant.can_preorder;
    const stock =
        variant === undefined
            ? null
            : notRestocked
              ? {
                    text: `${hasChoices ? `${variant.label}: ` : ''}will not be restocked`,
                    tone: 'text-red-600',
                }
              : preordering
                ? {
                      text: `${hasChoices ? `${variant.label}: ` : ''}${variant.available_soon ? 'available soon' : 'out of stock'}`,
                      tone: variant.available_soon
                          ? 'text-blue-700'
                          : 'text-red-600',
                  }
                : stockLeft(variant);

    // How many can be added, said in red or amber under the number.
    const quantityNotes = (
        <>
            {tooMany ? (
                <p
                    data-test="quantity-problem"
                    className="text-sm font-bold text-red-600"
                >
                    {stoppedByProduct
                        ? `${perBuyerText}.${most * piecesPerUnit < (details.most_per_buyer ?? 0) ? ` You can add ${formatUnits(most, unitName)} more.` : ''} Enter ${most} or fewer.`
                        : stoppedByLimit
                          ? buyerLimitMessage(limit)
                          : `Only ${formatUnits(most, unitName)} left. Enter ${most} or fewer.`}
                </p>
            ) : (
                !preordering &&
                variant &&
                most > 0 &&
                quantity === most &&
                // "Only N pcs left" already says it, unless the list took some.
                (stoppedByProduct ||
                    stoppedByLimit ||
                    most * piecesPerUnit < variant.stock_pieces) && (
                    <p className="text-sm font-bold text-amber-700">
                        {stoppedByProduct
                            ? `${perBuyerText}: ${formatUnits(most, unitName)} more is the most you can add.`
                            : stoppedByLimit
                              ? `You can get at most ${limit.toLocaleString('en-PH')} of one item.`
                              : `Only ${formatUnits(most, unitName)} left to add.`}
                    </p>
                )
            )}
            {variant && most === 0 && (stoppedByProduct || !preordering) && (
                <p
                    data-test="quantity-problem"
                    className="text-sm font-bold text-amber-700"
                >
                    {stoppedByProduct
                        ? `${perBuyerText}. You have reached it with ${listing ? 'this list, your cart, orders or preorders' : 'your cart, orders or preorders'}.`
                        : existing || listing
                          ? 'Your list already has all that is left of this size.'
                          : `Not enough left for 1 ${unitName}.`}
                </p>
            )}
            <InputError
                message={
                    preorderForm.errors.product_variant_id ??
                    preorderForm.errors.quantity ??
                    wishlistForm.errors.product_variant_id
                }
            />
        </>
    );

    const anotherButton = (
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

                if (whyNotAdd !== null) {
                    showToast({ type: 'info', message: whyNotAdd });

                    return;
                }

                form.transform(() => ({ items: lines }));
                form.post(CartController.store(details.id).url, {
                    preserveScroll: true,
                    onSuccess: onClose,
                });
            }}
            className="flex min-h-0 flex-col"
        >
            <PickerTop
                photoUrl={shownPhoto}
                name={details.name}
                percentOff={percentOff}
            >
                <p className="mt-1 text-[25px] leading-tight font-black tracking-tight text-slate-900">
                    {unitPrice !== undefined && unitPrice !== null
                        ? formatPeso(unitPrice)
                        : (details.price.piece_centavos ?? null) !== null
                          ? formatPeso(details.price.piece_centavos ?? 0)
                          : 'Choose below'}
                    {pack && (
                        <span className="ml-1 text-xs font-medium text-slate-500">
                            / {pack.name} of {pack.pieces}
                        </span>
                    )}
                    {pieceOnSale && variant?.price_centavos && (
                        <span className="ml-2 text-[13px] font-semibold text-red-600 line-through">
                            {formatPeso(variant.price_centavos)}
                        </span>
                    )}
                </p>
                {pieceOnSale &&
                    variant?.price_centavos &&
                    variant.sale_price_centavos !== null && (
                        <p className="text-[12.5px] font-extrabold text-emerald-700">
                            You save{' '}
                            {formatPeso(
                                variant.price_centavos -
                                    variant.sale_price_centavos,
                            )}{' '}
                            each
                        </p>
                    )}
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {stock && <StockPill text={stock.text} tone={stock.tone} />}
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
                            canPick={anyVariant}
                            isOut={soldOut}
                            solid
                            photoFor={photoFor}
                            onPick={(choice) => {
                                setPicked(
                                    pickChoice(
                                        details.variants,
                                        details.options,
                                        picked,
                                        option.name,
                                        choice,
                                        anyVariant,
                                    ),
                                );
                                setQuantityText('1');
                                preorderForm.clearErrors();
                            }}
                        />
                    ))}

                {!preordering && unitChoices > 1 && (
                    <section className="space-y-2">
                        <p className="text-xs font-bold text-slate-600">
                            Buy by
                        </p>
                        <div className="flex flex-wrap gap-2">
                            {soldByPiece && (
                                <UnitChip
                                    chosen={unit === ''}
                                    disabled={
                                        variant !== undefined &&
                                        variant.buy_price_centavos === null
                                    }
                                    onClick={() => {
                                        setUnit('');
                                        setQuantityText('1');
                                    }}
                                    label="Piece"
                                    price={variant?.buy_price_centavos ?? null}
                                />
                            )}
                            {details.buy_packs.map((item) => (
                                <UnitChip
                                    key={item.id}
                                    chosen={unit === String(item.id)}
                                    disabled={
                                        variant !== undefined &&
                                        variant.stock_pieces < item.pieces
                                    }
                                    onClick={() => {
                                        setUnit(String(item.id));
                                        setQuantityText('1');
                                    }}
                                    label={`${item.name} of ${item.pieces}`}
                                    price={item.price_centavos}
                                />
                            ))}
                        </div>
                    </section>
                )}

                {listing ? (
                    <section className="space-y-2">
                        <ul className="divide-y divide-[#eef2f7] rounded-[14px] border border-slate-200 bg-[#fbfdff] px-2.5">
                            {lines.map((line, index) => {
                                const isLive = line === liveLine;
                                const lineVariant = variantOf(
                                    line.product_variant_id,
                                );
                                const linePack = packOf(line.product_pack_id);
                                const linePrice =
                                    priceOf(lineVariant, linePack) ?? 0;
                                const linePhoto =
                                    Object.values(lineVariant?.choices ?? {})
                                        .map(photoFor)
                                        .find((url) => url !== undefined) ??
                                    details.photo_url;

                                return (
                                    <li
                                        key={`${line.product_variant_id}-${line.product_pack_id}-${isLive ? 'now' : 'kept'}`}
                                        className="space-y-1 py-2"
                                    >
                                        <div className="flex items-center gap-2.5">
                                            {linePhoto ? (
                                                <img
                                                    src={linePhoto}
                                                    alt=""
                                                    className="size-9 shrink-0 rounded-[9px] object-cover"
                                                />
                                            ) : (
                                                <span className="size-9 shrink-0 rounded-[9px] bg-slate-100" />
                                            )}
                                            <span className="min-w-0 flex-1 leading-tight">
                                                <b className="block truncate text-[13.5px] font-black text-slate-900">
                                                    {labelOf(line)}
                                                </b>
                                                <span className="text-xs font-bold text-slate-500">
                                                    {formatPeso(
                                                        linePrice *
                                                            (typedQuantity(
                                                                line.quantity,
                                                            ) ?? 0),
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
                                                label={`How many ${labelOf(line)}`}
                                                most={
                                                    isLive
                                                        ? most
                                                        : mostFor(
                                                              lineVariant,
                                                              linePack,
                                                              line,
                                                          )
                                                }
                                                small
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
                                                aria-label={`Remove ${labelOf(line)}`}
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
                        {quantityNotes}
                        {preordering && variant.can_preorder && (
                            <button
                                type="button"
                                onClick={preorderChosen}
                                disabled={preorderForm.processing}
                                className="inline-flex h-10 items-center gap-2 rounded-[11px] bg-[#FFC107] px-4 text-sm font-black text-amber-950 transition hover:bg-amber-300 active:scale-95 disabled:cursor-wait disabled:opacity-70"
                            >
                                <CalendarClock size={16} />
                                Preorder {variant.label}
                            </button>
                        )}
                        <div className="flex justify-end">{anotherButton}</div>
                    </section>
                ) : (
                    !notRestocked && (
                        <section className="space-y-2">
                            <p className="text-xs font-bold text-slate-600">
                                Quantity
                            </p>
                            <div className="flex flex-wrap items-center gap-2">
                                <QuantityInput
                                    value={quantityText}
                                    onChange={setQuantityText}
                                    label="How many"
                                    most={variant ? most : limit}
                                    tone={preordering ? 'amber' : 'blue'}
                                    keepTyped={!preordering}
                                    invalid={tooMany}
                                />
                                {preordering ? (
                                    <span className="text-[12.5px] font-bold text-amber-800">
                                        You will be notified when it is back in
                                        stock.
                                    </span>
                                ) : (
                                    canList && (
                                        <span className="ml-auto">
                                            {anotherButton}
                                        </span>
                                    )
                                )}
                            </div>
                            {quantityNotes}
                            {preordering && (
                                <p className="text-xs leading-5 text-slate-500">
                                    {PREORDER_PRICE_MAY_CHANGE}
                                </p>
                            )}
                        </section>
                    )
                )}

                {!listing &&
                    listErrors.map((message) => (
                        <InputError key={message} message={message} />
                    ))}
                <InputError message={errors.items} />
            </div>

            <div className="flex items-center gap-3 border-t border-[#eef2f7] bg-[#fbfdff] px-[18px] pt-3 pb-4">
                <button
                    type="button"
                    onClick={addToWishlist}
                    disabled={wishlistForm.processing}
                    data-test="add-to-wishlist"
                    aria-label="Add to Wishlist"
                    title={
                        variant === undefined
                            ? 'Choose the size and color first'
                            : hasChoices
                              ? `Add ${variant.label} to your wishlist`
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
                        {(lines.length > 0 || preordering) && (
                            <span className="rounded-full bg-[#eef2f7] px-2 py-px text-[11.5px] font-extrabold text-slate-600">
                                {formatUnits(
                                    preordering && !listing
                                        ? quantity
                                        : totalPieces,
                                    'Piece',
                                )}
                            </span>
                        )}
                    </span>
                    <b className="text-[21px] font-black tracking-tight text-slate-900">
                        {formatPeso(
                            preordering && !listing
                                ? (variant.buy_price_centavos ??
                                      variant.price_centavos ??
                                      0) * quantity
                                : total,
                        )}
                    </b>
                </span>
                {preordering && !listing ? (
                    <button
                        type="button"
                        onClick={() =>
                            notRestocked
                                ? showToast({
                                      type: 'info',
                                      message: `${hasChoices ? variant.label : 'This item'} is out of stock and will not be restocked. Choose another ${hasChoices ? 'size or color' : 'item'}.`,
                                  })
                                : preorderChosen()
                        }
                        disabled={preorderForm.processing}
                        aria-disabled={notRestocked}
                        className={cn(
                            'inline-flex h-12 w-[210px] items-center justify-center gap-2 rounded-[13px] text-[15px] font-black transition active:scale-95 disabled:cursor-wait disabled:opacity-70',
                            notRestocked
                                ? 'bg-slate-200 text-slate-500'
                                : 'bg-linear-to-b from-[#ffd34d] to-[#FFC107] text-amber-950 shadow-[0_8px_18px_rgba(245,158,11,.3)] hover:brightness-105',
                        )}
                    >
                        {preorderForm.processing ? (
                            <LoaderCircle size={17} className="animate-spin" />
                        ) : (
                            <CalendarClock size={17} />
                        )}
                        {notRestocked ? 'Not Available' : 'Preorder'}
                    </button>
                ) : (
                    <button
                        type="submit"
                        disabled={processing}
                        aria-disabled={whyNotAdd !== null}
                        className={cn(
                            'inline-flex h-12 w-[210px] items-center justify-center gap-2 rounded-[13px] text-[15px] font-black transition active:scale-95 disabled:cursor-wait disabled:opacity-70',
                            whyNotAdd === null
                                ? 'bg-linear-to-b from-[#2a7dff] to-[#0D6EFD] text-white shadow-[0_8px_18px_rgba(13,110,253,.32),inset_0_1px_0_rgba(255,255,255,.2)] hover:brightness-110'
                                : 'bg-slate-200 text-slate-500',
                        )}
                    >
                        {processing ? (
                            <LoaderCircle size={17} className="animate-spin" />
                        ) : (
                            <ShoppingCart size={17} />
                        )}
                        {lines.length > 1
                            ? `Add ${totalPieces} to Cart`
                            : 'Add to Cart'}
                    </button>
                )}
            </div>
        </form>
    );
}

function UnitChip({
    chosen,
    disabled,
    onClick,
    label,
    price,
}: {
    chosen: boolean;
    disabled: boolean;
    onClick: () => void;
    label: string;
    price: number | null;
}) {
    return (
        <button
            type="button"
            disabled={disabled}
            onClick={onClick}
            title={disabled ? 'Not enough left for this' : undefined}
            className={cn(
                'rounded-[11px] border-[1.5px] px-3 py-1.5 text-left text-sm font-bold transition active:scale-95',
                chosen
                    ? 'border-[#0D6EFD] bg-[#0D6EFD] text-white'
                    : 'border-slate-300 bg-white text-slate-800 hover:border-[#0D6EFD] hover:bg-[#F5F9FF] hover:text-blue-700',
                disabled &&
                    'cursor-not-allowed border-dashed bg-slate-50 text-slate-400 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-400',
            )}
        >
            {label}
            {price !== null && (
                <span
                    className={cn(
                        'block text-xs font-normal',
                        chosen ? 'text-blue-100' : 'text-slate-500',
                    )}
                >
                    {formatPeso(price)}
                </span>
            )}
        </button>
    );
}
