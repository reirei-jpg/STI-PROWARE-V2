import { useHttp } from '@inertiajs/react';
import {
    CalendarClock,
    ImageIcon,
    LoaderCircle,
    ShoppingCart,
    X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import StorefrontController from '@/actions/App/Http/Controllers/StorefrontController';
import { useAddToCart } from '@/components/add-to-cart-dialog';
import { usePreorder } from '@/components/preorder-dialog';
import OptionRow from '@/components/option-row';
import { stockLeft } from '@/components/stock-left';
import { PriceLines, saleEndsText } from '@/components/storefront-tile';
import {
    Dialog,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { formatDateOrdered, formatPeso } from '@/lib/format';
import { pickChoice, pickedVariant, startingPicks } from '@/lib/option-picker';
import type { Picked } from '@/lib/option-picker';
import { formatUnits } from '@/lib/units';
import { cn } from '@/lib/utils';
import type { StorefrontProductDetails, StorefrontTileProduct } from '@/types';

const anyVariant = () => true;
const isSoldOut = (variant: { availability: string }) =>
    variant.availability === 'sold_out';

/**
 * The view of one product, opened from its tile: all photos, the price per
 * piece and per pack, and each option's choices (crossed out when none are
 * left; those can be preordered). Add to Cart and Preorder open their
 * pickers (a signed-out visitor is asked to sign in). A product sold out in
 * every size offers Preorder while it can be preordered.
 */
export default function StorefrontProductDialog({
    product,
    onClose,
}: {
    product: StorefrontTileProduct | null;
    onClose: () => void;
}) {
    const addToCart = useAddToCart();
    const preorder = usePreorder();
    const http = useHttp<Record<string, never>, StorefrontProductDetails>({});
    const [details, setDetails] = useState<StorefrontProductDetails | null>(
        null,
    );
    // Why the details could not be shown; `retry` when trying again can help.
    const [problem, setProblem] = useState<{
        text: string;
        retry: boolean;
    } | null>(null);
    const [attempt, setAttempt] = useState(0);
    const [photoIndex, setPhotoIndex] = useState(0);

    useEffect(() => {
        if (product === null) {
            return;
        }

        setDetails(null);
        setProblem(null);
        setPhotoIndex(0);

        void http
            .get(StorefrontController.show(product.id).url, {
                onSuccess: (response) => setDetails(response),
                onHttpException: (response) => {
                    setProblem(
                        response.status === 404
                            ? {
                                  text: 'This item is no longer in the store.',
                                  retry: false,
                              }
                            : {
                                  text: 'The item could not be loaded. Try again.',
                                  retry: true,
                              },
                    );

                    return false;
                },
                onNetworkError: () => {
                    setProblem({
                        text: 'The item could not be loaded. Check your internet connection and try again.',
                        retry: true,
                    });

                    return false;
                },
            })
            .catch(() =>
                setProblem(
                    (current) =>
                        current ?? {
                            text: 'The item could not be loaded. Try again.',
                            retry: true,
                        },
                ),
            );
        // Load once per opened product; `http` changes on every render.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [product?.id, attempt]);

    const shown = details ?? product;
    const photo = details?.photos[photoIndex]?.url ?? product?.photo_url;
    const comingSoon = shown?.status === 'preorder';
    // Coming Soon, or out of stock in every size with sizes to preorder.
    const takesPreorders =
        shown !== undefined &&
        shown !== null &&
        (comingSoon || shown.sold_out) &&
        shown.accepts_preorders;
    const hasOptions =
        details !== null &&
        (details.variants.length > 1 || details.options.length > 0);
    // The size or color clicked, to show how many of it are left.
    const [picked, setPicked] = useState<Picked>({});
    const pickedOne =
        details === null
            ? undefined
            : pickedVariant(details.variants, details.options, picked);

    useEffect(() => {
        setPicked(
            details === null ? {} : startingPicks(details.variants, anyVariant),
        );
    }, [details]);

    return (
        <Dialog
            open={product !== null}
            onOpenChange={(open) => !open && onClose()}
        >
            <DialogContent className="flex max-h-[92vh] flex-col gap-0 overflow-hidden rounded-3xl border-slate-200 p-0 sm:max-w-3xl [&>button:last-child]:hidden">
                {shown && (
                    <>
                        <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-6 py-4">
                            <div>
                                <DialogTitle className="text-xl font-black text-slate-900">
                                    {shown.name}
                                </DialogTitle>
                                <DialogDescription className="text-sm text-slate-500">
                                    {comingSoon
                                        ? 'Coming soon · Preorder it now'
                                        : shown.sold_out
                                          ? shown.available_soon
                                              ? shown.accepts_preorders
                                                  ? 'Available soon · Preorder now to be first in line'
                                                  : 'Available soon'
                                              : shown.accepts_preorders
                                                ? 'Out of stock · Preorder now and get notified when it is back'
                                                : 'Out of stock for now'
                                          : shown.sale_ends_at
                                            ? `On sale · ${saleEndsText(shown.sale_ends_at).toLowerCase()}`
                                            : 'Official STI merchandise'}
                                </DialogDescription>
                            </div>
                            <DialogClose className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-400 transition hover:bg-slate-100 hover:text-slate-700">
                                <X size={20} />
                                <span className="sr-only">Close</span>
                            </DialogClose>
                        </div>

                        <div className="grid gap-6 overflow-y-auto p-6 md:grid-cols-2">
                            <div className="space-y-3">
                                <div className="flex aspect-square items-center justify-center overflow-hidden rounded-2xl bg-slate-100 text-slate-300">
                                    {photo ? (
                                        <img
                                            src={photo}
                                            alt={
                                                details?.photos[photoIndex]
                                                    ?.label ?? shown.name
                                            }
                                            className={cn(
                                                'h-full w-full object-cover',
                                                shown.sold_out && 'grayscale',
                                            )}
                                        />
                                    ) : (
                                        <ImageIcon size={48} />
                                    )}
                                </div>
                                {details && details.photos.length > 1 && (
                                    <div className="flex gap-2 overflow-x-auto">
                                        {details.photos.map((item, index) => (
                                            <button
                                                key={item.url}
                                                type="button"
                                                onClick={() =>
                                                    setPhotoIndex(index)
                                                }
                                                className={cn(
                                                    'h-16 w-16 shrink-0 overflow-hidden rounded-xl border-2',
                                                    index === photoIndex
                                                        ? 'border-[#0D6EFD]'
                                                        : 'border-transparent',
                                                )}
                                                aria-label={
                                                    item.label ??
                                                    `Photo ${index + 1}`
                                                }
                                            >
                                                <img
                                                    src={item.url}
                                                    alt=""
                                                    className="h-full w-full object-cover"
                                                />
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>

                            <div className="space-y-5">
                                <PriceLines price={shown.price} large />

                                {shown.almost_sold_out &&
                                    shown.pieces_left !== null && (
                                        <p className="inline-flex rounded-lg bg-orange-100 px-3 py-1.5 text-sm font-black text-orange-800">
                                            Almost sold out · Only{' '}
                                            {shown.pieces_left} left
                                        </p>
                                    )}

                                {problem ? (
                                    <div
                                        role="alert"
                                        className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700"
                                    >
                                        {problem.text}
                                        {problem.retry && (
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setAttempt(attempt + 1)
                                                }
                                                className="mt-3 flex h-10 items-center rounded-xl border border-red-200 bg-white px-4 font-black transition hover:bg-red-100"
                                            >
                                                Try again
                                            </button>
                                        )}
                                    </div>
                                ) : !details ? (
                                    <p className="flex items-center gap-2 text-sm text-slate-500">
                                        <LoaderCircle
                                            size={16}
                                            className="animate-spin"
                                        />
                                        Loading...
                                    </p>
                                ) : (
                                    <div className="space-y-3">
                                        {hasOptions &&
                                            details.options.map((option) => (
                                                <OptionRow
                                                    key={option.name}
                                                    option={option}
                                                    picked={picked}
                                                    variants={details.variants}
                                                    canPick={anyVariant}
                                                    isOut={
                                                        comingSoon
                                                            ? undefined
                                                            : isSoldOut
                                                    }
                                                    onPick={(choice) =>
                                                        setPicked(
                                                            pickChoice(
                                                                details.variants,
                                                                details.options,
                                                                picked,
                                                                option.name,
                                                                choice,
                                                                anyVariant,
                                                            ),
                                                        )
                                                    }
                                                />
                                            ))}
                                        {!comingSoon &&
                                            (pickedOne ? (
                                                <p
                                                    data-test="view-stock-left"
                                                    className={cn(
                                                        'text-sm font-bold',
                                                        stockLeft(pickedOne)
                                                            .tone,
                                                    )}
                                                >
                                                    {hasOptions &&
                                                        `${pickedOne.label}: `}
                                                    {stockLeft(pickedOne).text}
                                                </p>
                                            ) : (
                                                <p className="text-sm text-slate-500">
                                                    Click a{' '}
                                                    {details.options
                                                        .map((option) =>
                                                            option.name.toLowerCase(),
                                                        )
                                                        .join(' and ')}{' '}
                                                    to see how many are left.
                                                </p>
                                            ))}
                                        {details.most_per_buyer !== null && (
                                            <p
                                                data-test="per-buyer-limit"
                                                className="inline-flex rounded-lg bg-slate-100 px-3 py-1.5 text-sm font-bold text-slate-700"
                                            >
                                                Limit:{' '}
                                                {formatUnits(
                                                    details.most_per_buyer,
                                                    'Piece',
                                                )}{' '}
                                                per buyer so more students can
                                                get one
                                            </p>
                                        )}
                                        {hasOptions && (
                                            <p className="text-xs text-slate-500">
                                                {takesPreorders
                                                    ? 'Choose your size when you click Preorder.'
                                                    : 'Crossed out means none are left; you can preorder those when you click Add to Cart.'}
                                            </p>
                                        )}
                                    </div>
                                )}

                                {comingSoon && shown.preorders_close_on && (
                                    <p className="text-sm font-bold text-amber-700">
                                        {shown.accepts_preorders
                                            ? `Preorder until ${formatDateOrdered(shown.preorders_close_on)}`
                                            : `Preorders closed on ${formatDateOrdered(shown.preorders_close_on)}`}
                                    </p>
                                )}
                                {comingSoon && shown.expected_arrival && (
                                    <p className="text-sm font-semibold text-slate-700">
                                        Expected to arrive{' '}
                                        {shown.expected_arrival}
                                    </p>
                                )}
                                {comingSoon && shown.early_bird && (
                                    <p className="text-sm font-black text-red-600">
                                        {shown.early_bird.pieces_left > 0
                                            ? `Early bird: ${formatPeso(shown.early_bird.price_centavos)} each for the first ${shown.early_bird.pieces} pcs (${shown.early_bird.pieces_left} left)`
                                            : `The ${shown.early_bird.pieces} early-bird pieces are all taken.`}
                                    </p>
                                )}

                                {shown.sold_out && !shown.accepts_preorders ? (
                                    <p className="rounded-xl bg-slate-100 px-4 py-3 text-center text-sm font-black text-slate-500">
                                        {shown.available_soon
                                            ? 'Available soon'
                                            : 'Out of stock for now'}
                                    </p>
                                ) : comingSoon && !shown.accepts_preorders ? (
                                    <p className="rounded-xl bg-slate-100 px-4 py-3 text-center text-sm font-black text-slate-500">
                                        Preorders closed
                                    </p>
                                ) : (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            if (product === null) {
                                                return;
                                            }

                                            onClose();

                                            if (takesPreorders) {
                                                preorder(product);
                                            } else {
                                                addToCart(product);
                                            }
                                        }}
                                        className={cn(
                                            'inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-black transition',
                                            takesPreorders
                                                ? 'bg-amber-400 text-amber-950 hover:bg-amber-300'
                                                : 'bg-[#0D6EFD] text-white hover:bg-blue-700',
                                        )}
                                    >
                                        {takesPreorders ? (
                                            <CalendarClock size={17} />
                                        ) : (
                                            <ShoppingCart size={17} />
                                        )}
                                        {takesPreorders
                                            ? 'Preorder'
                                            : 'Add to Cart'}
                                    </button>
                                )}
                            </div>
                        </div>
                    </>
                )}
            </DialogContent>
        </Dialog>
    );
}
