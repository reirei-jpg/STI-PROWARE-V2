import {
    CalendarClock,
    Clock,
    Eye,
    ImageIcon,
    ShoppingCart,
} from 'lucide-react';
import { useAddToCart } from '@/components/add-to-cart-dialog';
import { showToast } from '@/components/flash-popup';
import { usePreorder } from '@/components/preorder-dialog';
import WishlistHeart from '@/components/wishlist-heart';
import { formatDateOrdered, formatPeso } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { StorefrontPrice, StorefrontTileProduct } from '@/types';

/**
 * A merchandise tile (TikTok Shop style): square photo, name, price and
 * Add to Cart. Tapping the photo or name opens the product's view, unless
 * it is unavailable (out of stock, or preorders closed): then it is shown
 * greyed and a message says why.
 *
 * Badges on the photo: NEW for 3 days after its stock arrived (beside SALE
 * when both), SALE with how much is off (original price crossed
 * out before the sale price), PREORDER on a coming-soon product with a
 * Preorder button, "Only 3 left" when almost sold out, and OUT OF STOCK
 * (greyed; a Preorder button while it can be preordered, otherwise none),
 * or AVAILABLE SOON over a greyed, blurred photo while more is on an
 * uploaded eStore order.
 * The photo zooms in a little on hover; names keep two lines so every
 * card's price and button line up. Add to Cart and Preorder ask a
 * signed-out visitor to sign in first, then open their pickers.
 */
export default function StorefrontTile({
    product,
    onView,
    heart = false,
    className,
}: {
    product: StorefrontTileProduct;
    onView: (product: StorefrontTileProduct) => void;
    /** The wishlist heart on the photo (All Merchandise). */
    heart?: boolean;
    className?: string;
}) {
    const addToCart = useAddToCart();
    const preorder = usePreorder();
    const comingSoon = product.status === 'preorder';
    const onSale = product.status === 'on_sale';
    // Coming Soon, or out of stock with sizes students can preorder.
    const takesPreorders =
        (comingSoon || product.sold_out) && product.accepts_preorders;
    // Out of stock with nothing to preorder, or preorders closed: shown
    // greyed, and a click says why nothing opens.
    const unavailable =
        (product.sold_out || comingSoon) && !product.accepts_preorders;
    const sayWhy = () =>
        showToast({
            type: 'info',
            message: comingSoon
                ? `Preorders for ${product.name} are closed. It will be in All Merchandise once it arrives.`
                : product.available_soon
                  ? `${product.name} is out of stock. More is on the way from Head Office.`
                  : `${product.name} is out of stock for now. Save it to your wishlist to check it again later.`,
        });
    const percentOff = saleDiscount(product.price);

    return (
        <article
            className={cn(
                'group relative flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm',
                unavailable
                    ? 'opacity-70'
                    : 'transition duration-200 hover:-translate-y-1.5 hover:border-[#0D6EFD] hover:shadow-xl hover:shadow-blue-500/20 active:translate-y-0 active:shadow-md motion-reduce:hover:translate-y-0',
                className,
            )}
            aria-label={
                unavailable ? `${product.name}, unavailable` : undefined
            }
        >
            <button
                type="button"
                onClick={() => (unavailable ? sayWhy() : onView(product))}
                aria-label={`View ${product.name}`}
                className="text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500"
            >
                <div className="relative flex aspect-square items-center justify-center overflow-hidden bg-slate-100 text-slate-300 md:aspect-4/3">
                    {product.photo_url ? (
                        <img
                            src={product.photo_url}
                            alt=""
                            loading="lazy"
                            className={cn(
                                'h-full w-full object-cover transition duration-300',
                                product.available_soon
                                    ? 'scale-105 blur-[3px] grayscale'
                                    : product.sold_out
                                      ? 'grayscale'
                                      : 'group-hover:scale-105',
                            )}
                        />
                    ) : (
                        <ImageIcon size={36} />
                    )}

                    {!unavailable && (
                        <span className="absolute inset-0 flex items-center justify-center bg-slate-900/25 opacity-0 transition duration-200 group-hover:opacity-100">
                            <span className="inline-flex translate-y-2 items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-xs font-black text-slate-900 shadow-lg transition duration-200 group-hover:translate-y-0">
                                <Eye size={15} />
                                View item
                            </span>
                        </span>
                    )}

                    {(product.is_new || (onSale && !product.sold_out)) && (
                        <span className="absolute top-2 left-2 flex gap-1">
                            {product.is_new && (
                                <span className="rounded-lg bg-emerald-500 px-2 py-1 text-[11px] font-black text-white shadow-sm">
                                    NEW
                                </span>
                            )}
                            {onSale && !product.sold_out && (
                                <span className="rounded-lg bg-red-500 px-2 py-1 text-[11px] font-black text-white shadow-sm">
                                    SALE
                                    {percentOff !== null && ` −${percentOff}%`}
                                </span>
                            )}
                        </span>
                    )}

                    {comingSoon && (
                        <span className="absolute top-2 left-2 rounded-lg bg-amber-400 px-2 py-1 text-[11px] font-black text-amber-950 shadow-sm">
                            PREORDER
                        </span>
                    )}

                    {product.almost_sold_out &&
                        product.pieces_left !== null && (
                            <span className="absolute bottom-2 left-2 rounded-lg bg-orange-500 px-2 py-1 text-[11px] font-black text-white shadow-sm">
                                Only {product.pieces_left} left
                            </span>
                        )}

                    {product.sold_out && (
                        <span className="absolute inset-0 flex items-center justify-center bg-slate-900/40">
                            {product.available_soon ? (
                                <span className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-black tracking-wide text-slate-900 shadow">
                                    <Clock size={14} />
                                    AVAILABLE SOON
                                </span>
                            ) : (
                                <span className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-black tracking-wide text-white">
                                    OUT OF STOCK
                                </span>
                            )}
                        </span>
                    )}
                </div>

                <h3 className="line-clamp-2 min-h-13 px-3 pt-3 text-sm leading-5 font-bold text-slate-900 group-hover:text-blue-700 md:line-clamp-1 md:min-h-0 md:pt-2.5">
                    {product.name}
                </h3>
            </button>

            {heart && (
                <WishlistHeart
                    product={product}
                    className="absolute top-2 right-2 z-1"
                />
            )}

            <div className="flex flex-1 flex-col gap-2 p-3 pt-1.5 md:gap-1 md:pt-0.5">
                <PriceLines price={product.price} />

                {onSale &&
                    !product.sold_out &&
                    product.sale_ends_at !== null && (
                        <p className="text-xs font-semibold text-slate-500">
                            {saleEndsText(product.sale_ends_at)}
                        </p>
                    )}

                {product.is_new && (
                    <p className="text-[11px] font-black text-emerald-700">
                        New stock is available. Order now.
                    </p>
                )}

                {comingSoon &&
                    product.accepts_preorders &&
                    product.preorders_close_on && (
                        <p className="text-[11px] font-bold text-amber-700">
                            Preorder until{' '}
                            {withoutYear(
                                formatDateOrdered(product.preorders_close_on),
                            )}
                        </p>
                    )}
                {comingSoon && product.expected_arrival && (
                    <p className="text-[11px] font-semibold text-slate-600">
                        Expected {withoutYear(product.expected_arrival)}
                    </p>
                )}
                {comingSoon &&
                    product.accepts_preorders &&
                    product.early_bird && (
                        <p className="text-[11px] font-black text-red-600">
                            {product.early_bird.pieces_left > 0
                                ? `Early bird ${formatPeso(product.early_bird.price_centavos)} · ${product.early_bird.pieces_left} of ${product.early_bird.pieces} left`
                                : 'All early-bird pieces are taken'}
                        </p>
                    )}

                {product.sold_out && product.accepts_preorders && (
                    <p className="text-[11px] font-bold text-amber-700">
                        {product.available_soon
                            ? 'Available soon · Preorder to be first in line'
                            : 'Out of stock · Preorder to get notified'}
                    </p>
                )}

                {product.sold_out && !product.accepts_preorders ? (
                    <span className="mt-auto inline-flex h-10 w-full items-center justify-center rounded-xl bg-slate-100 px-3 text-xs font-black text-slate-500 md:h-9">
                        {product.available_soon
                            ? 'Available soon'
                            : 'Unavailable for now'}
                    </span>
                ) : comingSoon && !product.accepts_preorders ? (
                    <span className="mt-auto inline-flex h-10 w-full items-center justify-center rounded-xl bg-slate-100 px-3 text-xs font-black text-slate-500 md:h-9">
                        Preorders closed
                    </span>
                ) : (
                    <button
                        type="button"
                        onClick={() =>
                            takesPreorders
                                ? preorder(product)
                                : addToCart(product)
                        }
                        className={cn(
                            'mt-auto inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl px-3 text-sm font-black shadow-sm transition hover:shadow-md active:scale-95 md:h-9',
                            takesPreorders
                                ? 'bg-amber-400 text-amber-950 hover:bg-amber-300'
                                : 'bg-[#0D6EFD] text-white hover:bg-blue-700',
                        )}
                    >
                        {takesPreorders ? (
                            <CalendarClock size={16} />
                        ) : (
                            <ShoppingCart size={16} />
                        )}
                        {takesPreorders ? 'Preorder' : 'Add to Cart'}
                    </button>
                )}
            </div>
        </article>
    );
}

/** "Dec 20, 2026" as "Dec 20", so it fits on one line of a tile. */
function withoutYear(date: string): string {
    return date.replace(/, \d{4}$/, '');
}

/** A loading tile while more merchandise loads. */
export function LoadingTile() {
    return (
        <article
            aria-hidden="true"
            className="flex animate-pulse flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
        >
            <div className="flex aspect-square items-center justify-center bg-slate-100 text-slate-300 md:aspect-4/3">
                <ImageIcon size={36} />
            </div>
            <div className="space-y-3 p-3">
                <div className="h-3 w-11/12 rounded-full bg-slate-100" />
                <div className="h-5 w-16 rounded-full bg-blue-100" />
                <div className="h-10 rounded-xl bg-slate-100" />
            </div>
        </article>
    );
}

/**
 * The price per piece ("₱350", "From ₱350", or ~~₱350~~ ₱300 On Sale),
 * then each pack students can buy ("₱900 / Pack of 50").
 */
export function PriceLines({
    price,
    large = false,
}: {
    price: StorefrontPrice;
    large?: boolean;
}) {
    const mainSize = large ? 'text-2xl' : 'text-base';

    return (
        <div className="space-y-0.5">
            {price.piece_centavos !== null &&
                (price.sale_centavos !== null ? (
                    <p className="flex flex-wrap items-baseline gap-x-2">
                        {price.piece_from && (
                            <span className="text-xs text-slate-500">From</span>
                        )}
                        <span className="text-xs text-red-600 line-through">
                            {formatPeso(price.piece_centavos)}
                        </span>
                        <span
                            className={cn(
                                'font-black text-slate-900',
                                mainSize,
                            )}
                        >
                            {formatPeso(price.sale_centavos)}
                        </span>
                        <span className="text-xs text-slate-500">/ pc</span>
                    </p>
                ) : (
                    <p className="flex flex-wrap items-baseline gap-x-1">
                        {price.piece_from && (
                            <span className="text-xs text-slate-500">From</span>
                        )}
                        <span
                            className={cn('font-black text-blue-700', mainSize)}
                        >
                            {formatPeso(price.piece_centavos)}
                        </span>
                        <span className="text-xs text-slate-500">/ pc</span>
                    </p>
                ))}
            {price.packs.map((pack) => (
                <p
                    key={pack.name}
                    className="flex flex-wrap items-baseline gap-x-1"
                >
                    {pack.sale_price_centavos !== null && (
                        <span className="text-xs text-red-600 line-through">
                            {formatPeso(pack.price_centavos)}
                        </span>
                    )}
                    <span
                        className={cn(
                            'font-black',
                            pack.sale_price_centavos !== null
                                ? 'text-slate-900'
                                : 'text-blue-700',
                            price.piece_centavos === null
                                ? mainSize
                                : 'text-sm',
                        )}
                    >
                        {formatPeso(
                            pack.sale_price_centavos ?? pack.price_centavos,
                        )}
                    </span>
                    <span className="text-xs text-slate-500">
                        / {pack.name} of {pack.pieces}
                    </span>
                </p>
            ))}
        </div>
    );
}

/**
 * How much is off on sale, e.g. 30 for ₱50 → ₱35; null when the price per
 * piece is a "From" price (the variants differ) or there is no sale price.
 */
export function saleDiscount(price: StorefrontPrice): number | null {
    const pack = price.packs.find(
        (option) => option.sale_price_centavos !== null,
    );
    const [normal, sale] =
        price.piece_centavos !== null
            ? [price.piece_centavos, price.sale_centavos]
            : [pack?.price_centavos ?? null, pack?.sale_price_centavos ?? null];

    if (
        price.piece_from ||
        normal === null ||
        sale === null ||
        sale >= normal
    ) {
        return null;
    }

    return Math.round((1 - sale / normal) * 100);
}

/**
 * "Ends today", "Ends tomorrow" or "Ends in 3 days", by calendar day.
 */
export function saleEndsText(endsAt: string): string {
    const end = new Date(endsAt);
    const today = new Date();
    const days = Math.round(
        (new Date(end.getFullYear(), end.getMonth(), end.getDate()).getTime() -
            new Date(
                today.getFullYear(),
                today.getMonth(),
                today.getDate(),
            ).getTime()) /
            86_400_000,
    );

    if (days <= 0) {
        return 'Ends today';
    }

    return days === 1 ? 'Ends tomorrow' : `Ends in ${days} days`;
}
