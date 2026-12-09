import { router, usePage } from '@inertiajs/react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { ArrowRight, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import StorefrontController from '@/actions/App/Http/Controllers/StorefrontController';
import { useCountdown } from '@/components/store-countdown';
import StoreDeck from '@/components/store-deck';
import { DialogOverlay, DialogPortal } from '@/components/ui/dialog';
import type {
    StorefrontSalePopup,
    StorefrontSpotlightItem,
    StorefrontTileProduct,
} from '@/types';

/**
 * Remembered for the browser tab, for the guest and for each account: the
 * pop-up shows once per visit, and once more after signing in.
 */
const seenKey = (userId: number | null) =>
    `proware.store-popup-seen.${userId ?? 'guest'}`;

function firstTime(key: string): boolean {
    try {
        const seen = window.sessionStorage.getItem(key) === '1';
        window.sessionStorage.setItem(key, '1');

        return !seen;
    } catch {
        // Private windows may block storage; the pop-up then shows again next time.
        return true;
    }
}

const itemsText = (count: number) =>
    `${count} ${count === 1 ? 'item' : 'items'}`;

/** "Sunday, December 13", or "11:59 PM today". */
function endText(endsAt: string): string {
    const end = new Date(endsAt);

    return end.toDateString() === new Date().toDateString()
        ? `${end.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })} today`
        : end.toLocaleDateString('en-US', {
              weekday: 'long',
              month: 'long',
              day: 'numeric',
          });
}

/** "Get 20% off 12 items until Sunday, December 13." */
function saleText(sale: StorefrontSalePopup): string {
    const off =
        sale.percent === null
            ? 'great deals on'
            : `${sale.same_percent ? '' : 'up to '}${sale.percent}% off`;
    const what = `Get ${off} ${itemsText(sale.items)}`;

    if (sale.ends_at === null) {
        return `${what}.`;
    }

    return sale.same_end
        ? `${what} until ${endText(sale.ends_at)}.`
        : `${what}. The first sale ends ${endText(sale.ends_at)}.`;
}

/**
 * The store pop-up (9 Dec 2026, the user's chosen design): the items on sale
 * as the changing hand of cards on blue, how much is off, the time left, and
 * Shop the Sale. With nothing on sale, the items that came back in stock in
 * the same design. Clicking a card opens that item; X, Maybe Later or a
 * click outside closes it. Nothing shows when there is neither.
 */
export default function StoreSpotlight({
    sale,
    items,
    onView,
}: {
    sale: StorefrontSalePopup | null;
    items: StorefrontSpotlightItem[];
    onView: (product: StorefrontTileProduct) => void;
}) {
    const userId = usePage().props.auth.user?.id ?? null;
    const [open, setOpen] = useState(false);
    const products = sale?.products ?? items.map((item) => item.product);

    useEffect(() => {
        if (products.length > 0 && firstTime(seenKey(userId))) {
            setOpen(true);
        }
        // Only on the first page of the visit, not after each reload of its data.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [userId]);

    if (products.length === 0) {
        return null;
    }

    const shop = () => {
        setOpen(false);
        router.visit(
            StorefrontController.home({
                query: { view: sale ? 'on_sale' : 'merchandise' },
            }),
        );
    };

    return (
        <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
            <DialogPortal>
                <DialogOverlay className="bg-slate-900/55" />
                <DialogPrimitive.Content
                    // The button, not a card, has the keyboard first.
                    onOpenAutoFocus={(event) => {
                        event.preventDefault();
                        (event.currentTarget as HTMLElement | null)?.focus();
                    }}
                    className="fixed top-1/2 left-1/2 z-50 max-h-[calc(100dvh-1rem)] w-[calc(100%-1.5rem)] max-w-160 -translate-x-1/2 -translate-y-1/2 overflow-x-hidden overflow-y-auto rounded-3xl bg-[#0D4FB8] text-center text-white shadow-2xl duration-200 outline-none data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95"
                >
                    <DialogPrimitive.Close className="absolute top-4 right-4 z-20 flex size-10 items-center justify-center rounded-full bg-white text-slate-700 shadow-md transition hover:scale-110 hover:bg-slate-100 active:scale-95">
                        <X size={19} />
                        <span className="sr-only">Close</span>
                    </DialogPrimitive.Close>

                    {/* Drawn for a computer; smaller on a phone. */}
                    <div className="relative -mx-24 -my-6 scale-70 pt-8 sm:mx-0 sm:my-0 sm:scale-100">
                        <StoreDeck
                            products={products}
                            onView={(product) => {
                                setOpen(false);
                                onView(product);
                            }}
                            label={sale ? 'Items on sale' : 'Back in stock'}
                            showOldPrice
                        />
                        {sale !== null && sale.percent !== null && (
                            <span
                                aria-hidden="true"
                                className="pointer-events-none absolute top-3 left-1/2 z-11 ml-12 flex size-19 rotate-10 flex-col items-center justify-center rounded-full bg-[#FFD400] leading-none font-black text-slate-900 shadow-lg"
                            >
                                {!sale.same_percent && (
                                    <span className="mb-0.5 text-[0.65rem]">
                                        UP TO
                                    </span>
                                )}
                                <span className="text-2xl">
                                    {sale.percent}%
                                </span>
                                <span className="mt-0.5 text-xs">OFF</span>
                            </span>
                        )}
                    </div>

                    <div className="px-6 pt-6 pb-7 sm:px-11">
                        <DialogPrimitive.Title className="text-3xl font-black tracking-tight">
                            {sale ? 'STI Merch Sale' : 'Back in Stock'}
                        </DialogPrimitive.Title>
                        <DialogPrimitive.Description className="mt-1.5 text-base text-blue-100">
                            {sale
                                ? saleText(sale)
                                : items.length === 1
                                  ? 'This item is available again.'
                                  : 'These items are available again.'}
                        </DialogPrimitive.Description>

                        {open && sale !== null && sale.ends_at !== null && (
                            <TimeLeft
                                until={new Date(sale.ends_at)}
                                onEnd={() => setOpen(false)}
                            />
                        )}

                        <div className="mt-5 grid grid-cols-2 gap-2.5">
                            <DialogPrimitive.Close className="h-13 rounded-xl bg-white text-base font-black text-[#0D4FB8] transition hover:bg-blue-50 hover:shadow-lg active:scale-97">
                                Maybe Later
                            </DialogPrimitive.Close>
                            <button
                                type="button"
                                onClick={shop}
                                className="group inline-flex h-13 items-center justify-center gap-2.5 rounded-xl bg-[#FFD400] text-base font-black text-slate-900 transition hover:bg-yellow-300 hover:shadow-lg active:scale-97"
                            >
                                {sale ? 'Shop the Sale' : 'Shop Now'}
                                <ArrowRight
                                    size={19}
                                    className="transition group-hover:translate-x-1"
                                />
                            </button>
                        </div>
                    </div>
                </DialogPrimitive.Content>
            </DialogPortal>
        </DialogPrimitive.Root>
    );
}

/** The sale's time left, in four boxes; the pop-up closes when it is up. */
function TimeLeft({ until, onEnd }: { until: Date; onEnd: () => void }) {
    const left = useCountdown(until, onEnd);

    if (left === null) {
        return null;
    }

    return (
        <>
            <p className="mt-4 text-sm font-bold text-blue-100">Sale ends in</p>
            <div
                role="timer"
                aria-label={`The sale ends in ${left[0]} days and ${left[1]} hours`}
                className="mt-1.5 flex justify-center gap-2"
            >
                {['Days', 'Hours', 'Minutes', 'Seconds'].map((unit, index) => (
                    <span
                        key={unit}
                        aria-hidden="true"
                        className="w-19 rounded-xl bg-white/12 py-2"
                    >
                        <span className="block text-2xl leading-7 font-black tabular-nums">
                            {String(left[index]).padStart(2, '0')}
                        </span>
                        <span className="text-xs font-bold text-blue-100">
                            {unit}
                        </span>
                    </span>
                ))}
            </div>
        </>
    );
}
