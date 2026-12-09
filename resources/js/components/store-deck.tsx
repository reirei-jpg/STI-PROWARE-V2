import { useEffect, useRef, useState } from 'react';
import { useMediaQuery } from '@/hooks/use-media-query';
import { formatPeso } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { StorefrontTileProduct } from '@/types';

const CHANGE_EVERY_MS = 3500;
/** The cards wait this long after the pointer last moved on them, to be clicked. */
const WAIT_FOR_CLICK_MS = 3000;

/** Each card's place in the fan, by how far it is from the front card. */
const places = [
    { x: 0, turn: 0, size: 1 },
    { x: 128, turn: 11, size: 0.88 },
    { x: 236, turn: 21, size: 0.74 },
    { x: 250, turn: 24, size: 0.6 },
];

/**
 * The store banner's products, fanned out like a hand of cards (8 Dec 2026,
 * the user's design): the biggest in front with its name and price, two
 * tilted beside it, two small ones outside. Every few seconds the next
 * product comes to the front. The card under the pointer grows and the deck
 * waits a moment for a click; it waits while the keyboard is on it, and does
 * not move by itself for people who turned off animations;
 * a swipe moves it too. Clicking a card opens that product.
 */
export default function StoreDeck({
    products,
    onView,
    label = 'Popular items',
    showOldPrice = false,
}: {
    products: StorefrontTileProduct[];
    label?: string;
    /** The sale pop-up: the old price crossed out before the sale price. */
    showOldPrice?: boolean;
    onView: (product: StorefrontTileProduct) => void;
}) {
    const prefersReducedMotion = useMediaQuery(
        '(prefers-reduced-motion: reduce)',
    );
    const [front, setFront] = useState(0);
    const [paused, setPaused] = useState(false);
    const touchStartX = useRef<number | null>(null);
    const pointing = useRef<number | undefined>(undefined);
    const stopPointing = () => {
        window.clearTimeout(pointing.current);
        setPaused(false);
    };

    useEffect(() => () => window.clearTimeout(pointing.current), []);

    const count = products.length;

    useEffect(() => {
        if (paused || prefersReducedMotion || count < 2) {
            return;
        }

        const timer = window.setInterval(
            () => setFront((current) => (current + 1) % count),
            CHANGE_EVERY_MS,
        );

        return () => window.clearInterval(timer);
    }, [paused, prefersReducedMotion, count]);

    // Only the cards in the fan and the next one load their photos; a photo
    // already loaded stays.
    const [shown, setShown] = useState<Set<number>>(new Set());
    const near = products
        .filter((_, index) => {
            const ahead = (index - front + count) % count;

            return ahead <= 3 || ahead >= count - 2;
        })
        .map((product) => product.id);

    if (near.some((id) => !shown.has(id))) {
        setShown(new Set([...shown, ...near]));
    }

    if (count === 0) {
        return null;
    }

    return (
        <div
            role="region"
            aria-roledescription="carousel"
            aria-label={label}
            className="relative h-64 w-full"
            // A moving pointer stops the cards so one can be clicked; a resting
            // one does not, and neither does the focus a clicked card keeps.
            onMouseMove={() => {
                window.clearTimeout(pointing.current);
                setPaused(true);
                pointing.current = window.setTimeout(
                    () => setPaused(false),
                    WAIT_FOR_CLICK_MS,
                );
            }}
            onMouseLeave={stopPointing}
            onFocusCapture={(event) =>
                setPaused(event.target.matches(':focus-visible'))
            }
            onBlurCapture={() => setPaused(false)}
            onTouchStart={(event) => {
                touchStartX.current = event.touches[0].clientX;
            }}
            onTouchEnd={(event) => {
                const distance =
                    event.changedTouches[0].clientX -
                    (touchStartX.current ?? event.changedTouches[0].clientX);
                touchStartX.current = null;

                if (Math.abs(distance) > 40) {
                    setFront(
                        (current) =>
                            (current + (distance < 0 ? 1 : -1) + count) % count,
                    );
                }
            }}
        >
            {products.map((product, index) => {
                // -2 and -1 on the left, 0 in front, 1 and 2 on the right.
                const half = Math.floor(count / 2);
                const from = ((index - front + count + half) % count) - half;
                const away = Math.min(Math.abs(from), 3);
                const side = Math.sign(from);
                const place = places[away];
                const inFront = from === 0;

                return (
                    <button
                        key={product.id}
                        type="button"
                        onClick={() => onView(product)}
                        inert={away > 2}
                        aria-label={`View ${product.name}`}
                        className={cn(
                            'absolute top-0 left-1/2 -ml-23 h-64 w-46 origin-bottom rounded-2xl bg-white p-2 text-left text-slate-900 shadow-[0_12px_28px_rgba(4,16,48,0.36)] [transition:transform_700ms_ease-out,opacity_700ms,scale_200ms_ease-out,box-shadow_200ms] hover:z-10! hover:scale-112 hover:ring-4 hover:ring-[#FFD400] focus-visible:outline-4 focus-visible:outline-yellow-300 active:scale-104 motion-reduce:transition-none',
                            away > 2 && 'opacity-0',
                        )}
                        style={{
                            zIndex: 4 - away,
                            transform: `translate(${(side * place.x) / 16}rem, ${inFront ? 0 : 4}px) rotate(${side * place.turn}deg) scale(${place.size})`,
                        }}
                    >
                        <img
                            src={
                                shown.has(product.id)
                                    ? (product.photo_url ?? undefined)
                                    : undefined
                            }
                            alt=""
                            onError={(event) => retryPhoto(event.currentTarget)}
                            className={cn(
                                'w-full rounded-xl object-cover transition-[height] duration-700 ease-out motion-reduce:transition-none',
                                inFront ? 'h-46' : 'h-60',
                            )}
                        />
                        <span
                            className={cn(
                                'block px-1 pt-2 transition-opacity duration-300',
                                !inFront && 'opacity-0',
                            )}
                        >
                            <span className="block truncate text-sm font-bold">
                                {product.name}
                            </span>
                            {showOldPrice &&
                            product.price.piece_centavos !== null &&
                            product.price.sale_centavos !== null ? (
                                <span className="block text-[0.94rem] font-black whitespace-nowrap">
                                    <span className="mr-1.5 text-xs font-semibold text-red-600 line-through">
                                        {formatPeso(
                                            product.price.piece_centavos,
                                        )}
                                    </span>
                                    {formatPeso(product.price.sale_centavos)}
                                </span>
                            ) : (
                                <span className="block text-[0.94rem] font-black text-blue-700">
                                    {deckPrice(product)}
                                </span>
                            )}
                        </span>
                    </button>
                );
            })}
        </div>
    );
}

/** Tries a photo that did not load 3 more times; after that the card stays plain. */
function retryPhoto(photo: HTMLImageElement) {
    const tries = Number(photo.dataset.tries ?? 0) + 1;

    if (tries > 3) {
        photo.style.visibility = 'hidden';

        return;
    }

    photo.dataset.tries = String(tries);
    window.setTimeout(() => {
        photo.src = `${photo.src.split('?')[0]}?try=${tries}`;
    }, 700 * tries);
}

/** One short price: per piece (the sale price when on sale), else the first pack's. */
function deckPrice({ price }: StorefrontTileProduct): string {
    const pack = price.packs[0];

    return price.piece_centavos !== null
        ? `${price.piece_from ? 'From ' : ''}${formatPeso(price.sale_centavos ?? price.piece_centavos)}`
        : pack
          ? `${formatPeso(pack.sale_price_centavos ?? pack.price_centavos)} / ${pack.name}`
          : '';
}
