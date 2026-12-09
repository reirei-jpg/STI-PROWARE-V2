import {
    Head,
    Link,
    router,
    useForm,
    useHttp,
    usePage,
} from '@inertiajs/react';
import {
    ArrowLeft,
    ChevronDown,
    Heart,
    ImageIcon,
    LoaderCircle,
    Minus,
    Plus,
    ShoppingCart,
    Trash2,
    TriangleAlert,
} from 'lucide-react';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import CartController from '@/actions/App/Http/Controllers/CartController';
import StorefrontController from '@/actions/App/Http/Controllers/StorefrontController';
import StudentOrderController from '@/actions/App/Http/Controllers/StudentOrderController';
import WishlistController from '@/actions/App/Http/Controllers/WishlistController';
import ConfirmDialog from '@/components/confirm-dialog';
import { showToast } from '@/components/flash-popup';
import InputError from '@/components/input-error';
import OptionRow from '@/components/option-row';
import { stockLeft } from '@/components/stock-left';
import { Checkbox } from '@/components/ui/checkbox';
import { cartRows } from '@/lib/cart-rows';
import type { CartRow } from '@/lib/cart-rows';
import { formatPeso } from '@/lib/format';
import {
    buyerLimitMessage,
    quantityProblem,
    typedQuantity,
} from '@/lib/number-input';
import { pickChoice, pickedVariant } from '@/lib/option-picker';
import type { Picked } from '@/lib/option-picker';
import { formatUnits } from '@/lib/units';
import { cn } from '@/lib/utils';
import { home } from '@/routes';
import type { CartLine, StorefrontProductDetails } from '@/types';

/** The columns of the cart table on a computer (9 Dec 2026, the user's chosen table). */
const COLUMNS =
    'lg:grid-cols-[26px_minmax(0,1fr)_128px_118px_138px_118px_92px]';

/**
 * Tick or untick lines for the next Place Order. The tick changes at once;
 * the total follows when the server answers.
 */
function selectLines(ids: number[], selected: boolean): void {
    router
        .optimistic<{ lines: CartLine[] }>((props) => ({
            lines: props.lines.map((line) =>
                ids.includes(line.id) ? { ...line, selected } : line,
            ),
        }))
        .patch(
            CartController.select().url,
            { cart_item_ids: ids, selected },
            { preserveScroll: true },
        );
}

/**
 * The student's cart at today's prices (9 Dec 2026, a table with photos like
 * Shopee and Lazada): each item's color or size can be changed in place, and
 * Place Order orders the ticked items (the rest stay in the cart for later).
 * They pay at the cashier with the issuance slip, then claim the items at the
 * PROWARE office with it; whoever pays first gets the items.
 */
export default function Cart({
    lines,
    selected_count: selectedCount,
    total_centavos: total,
    saved_centavos: saved,
    can_place_order: canPlaceOrder,
}: {
    lines: CartLine[];
    selected_count: number;
    total_centavos: number;
    saved_centavos: number;
    can_place_order: boolean;
}) {
    const { errors } = usePage<{ errors: Record<string, string> }>().props;
    const placeOrder = useForm({});
    const rows = cartRows(lines);
    const allTicked = lines.length > 0 && lines.every((line) => line.selected);
    const [tooMany, setTooMany] = useState<string[]>([]);
    const [asking, setAsking] = useState(false);
    const [removing, setRemoving] = useState(false);
    const tickedTooMany = rows.some(
        (row) => row.line.selected && tooMany.includes(row.key),
    );
    const tickedHaveProblems =
        tickedTooMany ||
        lines.some((line) => line.selected && line.problem !== null);
    const whyNotOrder =
        selectedCount === 0
            ? 'Select an item first.'
            : tickedHaveProblems || !canPlaceOrder
              ? 'Fix or untick the items marked in red first.'
              : null;
    const tickedIds = lines
        .filter((line) => line.selected)
        .map((line) => line.id);

    const removeTicked = () => {
        router.delete(CartController.destroyMany().url, {
            data: { cart_item_ids: tickedIds },
            preserveScroll: true,
            onStart: () => setRemoving(true),
            onFinish: () => {
                setRemoving(false);
                setAsking(false);
            },
        });
    };

    return (
        <>
            <Head title="My Cart" />

            <div className="mb-3.5 flex flex-wrap items-center gap-x-3 gap-y-3">
                <h1 className="flex items-center gap-2.5 text-xl font-black tracking-tight text-slate-900">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#0D6EFD] text-white">
                        <ShoppingCart className="size-5" />
                    </span>
                    My Cart
                </h1>
                {rows.length > 0 && (
                    <span className="text-sm font-bold text-slate-500">
                        {rows.length} {rows.length === 1 ? 'item' : 'items'}
                    </span>
                )}
                <Link
                    href={home()}
                    className="ml-auto inline-flex h-10 items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-black text-slate-800 transition hover:bg-slate-50 active:scale-95"
                >
                    <ArrowLeft size={17} />
                    Back to the Store
                </Link>
            </div>

            {rows.length === 0 ? (
                <div className="rounded-3xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
                    <ShoppingCart
                        size={40}
                        className="mx-auto text-slate-300"
                    />
                    <h2 className="mt-3 text-lg font-black text-slate-800">
                        Your cart is empty
                    </h2>
                    <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
                        Press Add to Cart on an item in the store.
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
                    <div className="rounded-[18px] border border-[#dbe3ee] bg-white shadow-[0_1px_4px_rgba(15,23,42,.06)]">
                        <div
                            className={cn(
                                'hidden h-[46px] items-center gap-3.5 rounded-t-[17px] border-b border-blue-100 bg-blue-50 px-[18px] text-[13px] font-extrabold text-blue-800 lg:grid',
                                COLUMNS,
                            )}
                        >
                            <Checkbox
                                checked={allTicked}
                                onCheckedChange={() =>
                                    selectLines(
                                        lines.map((line) => line.id),
                                        !allTicked,
                                    )
                                }
                                aria-label="Select all"
                                className="size-[22px] bg-white"
                            />
                            <span>Product</span>
                            <span />
                            <span className="text-center">Unit Price</span>
                            <span className="text-center">Quantity</span>
                            <span className="text-center">Total Price</span>
                            <span />
                        </div>
                        <ul className="divide-y divide-[#eef2f7]">
                            {rows.map((row) => (
                                <CartLineRow
                                    key={row.key}
                                    row={row}
                                    onTooMany={(key, isTooMany) =>
                                        setTooMany((keys) =>
                                            isTooMany
                                                ? keys.includes(key)
                                                    ? keys
                                                    : [...keys, key]
                                                : keys.filter(
                                                      (other) => other !== key,
                                                  ),
                                        )
                                    }
                                />
                            ))}
                        </ul>
                    </div>

                    {errors.cart && (
                        <p className="mt-3 flex items-start gap-1.5 rounded-xl bg-red-50 px-4 py-2.5 text-sm font-bold text-red-700">
                            <TriangleAlert
                                size={16}
                                className="mt-0.5 shrink-0"
                            />
                            {errors.cart}
                        </p>
                    )}

                    <div className="sticky bottom-3 z-20 mt-3 flex flex-wrap items-center gap-x-4 gap-y-2.5 rounded-[18px] border border-[#dbe3ee] bg-white py-2.5 pr-3 pl-[18px] shadow-[0_-2px_18px_rgba(15,23,42,.10)]">
                        <label className="flex cursor-pointer items-center gap-2.5 text-sm font-extrabold text-slate-800">
                            <Checkbox
                                checked={allTicked}
                                onCheckedChange={() =>
                                    selectLines(
                                        lines.map((line) => line.id),
                                        !allTicked,
                                    )
                                }
                                className="size-[22px]"
                            />
                            Select All
                        </label>
                        <button
                            type="button"
                            onClick={() =>
                                selectedCount === 0
                                    ? showToast({
                                          type: 'info',
                                          message: 'Select an item first.',
                                      })
                                    : setAsking(true)
                            }
                            aria-disabled={selectedCount === 0}
                            className={cn(
                                'inline-flex h-[38px] items-center rounded-[10px] border-[1.5px] px-3.5 text-[13.5px] font-extrabold transition active:scale-95',
                                selectedCount === 0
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
                            disabled={placeOrder.processing}
                            aria-disabled={whyNotOrder !== null}
                            onClick={() =>
                                whyNotOrder !== null
                                    ? showToast({
                                          type: 'info',
                                          message: whyNotOrder,
                                      })
                                    : placeOrder.post(
                                          StudentOrderController.store().url,
                                      )
                            }
                            className={cn(
                                'inline-flex h-[54px] w-[214px] items-center justify-center gap-2.5 rounded-[14px] text-base font-black transition active:scale-95 disabled:cursor-wait disabled:opacity-80 max-sm:w-full',
                                whyNotOrder === null
                                    ? 'bg-linear-to-b from-[#16397f] to-[#0f2a63] text-white shadow-[0_8px_18px_rgba(15,42,99,.32),inset_0_1px_0_rgba(255,255,255,.12)] hover:-translate-y-0.5 hover:from-[#1d4aa3] hover:to-[#16397f] hover:shadow-[0_12px_24px_rgba(15,42,99,.4)]'
                                    : 'bg-slate-200 text-slate-500',
                            )}
                        >
                            {placeOrder.processing ? (
                                <LoaderCircle
                                    size={19}
                                    className="animate-spin"
                                />
                            ) : (
                                <ShoppingCart size={19} />
                            )}
                            {placeOrder.processing
                                ? 'Placing Order...'
                                : 'Place Order'}
                            {whyNotOrder === null && !placeOrder.processing && (
                                <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-[#FFD400] px-1.5 text-[13px] font-black text-slate-900">
                                    {selectedCount}
                                </span>
                            )}
                        </button>
                    </div>
                </>
            )}

            <ConfirmDialog
                open={asking}
                title={`Remove ${selectedCount === 1 ? '1 item' : `${selectedCount} items`} from your cart?`}
                description={`You can add ${selectedCount === 1 ? 'it' : 'them'} again from the store.`}
                cancelLabel={selectedCount === 1 ? 'Keep It' : 'Keep Them'}
                confirmLabel="Remove"
                tone="red"
                busy={removing}
                onConfirm={removeTicked}
                onClose={() => setAsking(false)}
            />
        </>
    );
}

/** "Black / M", "Box of 12", "M · Box of 12". */
function choiceText(line: CartLine): string {
    return [
        line.variant_label,
        line.pieces_per_unit > 1
            ? `${line.unit_name} of ${line.pieces_per_unit}`
            : null,
    ]
        .filter(Boolean)
        .join(' · ');
}

/**
 * One item, or one uniform set (its top and bottom shown together, at the
 * price of the two, changed and removed as one).
 */
function CartLineRow({
    row,
    onTooMany,
}: {
    row: CartRow;
    onTooMany: (key: string, isTooMany: boolean) => void;
}) {
    const line = row.line;
    const set = line.set;
    const ids = row.lines.map((item) => item.id);
    const [quantity, setQuantity] = useState(String(line.quantity));
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [confirming, setConfirming] = useState(false);
    const [choosing, setChoosing] = useState(false);

    // Kept as typed: ".5", "-1" or letters show in red and are not saved.
    const typed = typedQuantity(quantity) ?? 0;
    const wrongNumber = quantityProblem(quantity);
    const tooMany = line.most_allowed > 0 && typed > line.most_allowed;

    // The quantity follows the server (after a change of size or a merge).
    useEffect(() => {
        setQuantity(String(line.quantity));
    }, [line.quantity, line.id]);

    // Place Order waits until a wrong or too-high number is corrected.
    useEffect(() => {
        onTooMany(row.key, tooMany || wrongNumber !== null);

        return () => onTooMany(row.key, false);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [row.key, tooMany, wrongNumber]);

    /** Leaving the box or pressing Enter: saves a right number only. */
    const saveTyped = () => {
        if (wrongNumber === null) {
            save(typed);
        }
    };

    const save = (value: number) => {
        // A too-high number stays in the box, with the red message.
        if (line.most_allowed > 0 && value > line.most_allowed) {
            return;
        }

        if (value < 1 || value === line.quantity) {
            setQuantity(String(line.quantity));

            return;
        }

        setQuantity(String(value));
        setBusy(true);
        router.patch(
            CartController.update(line.id).url,
            { quantity: value },
            {
                preserveScroll: true,
                onSuccess: () => setError(null),
                onError: (errors) => {
                    setError(errors.quantity ?? null);
                    setQuantity(String(line.quantity));
                },
                onFinish: () => setBusy(false),
            },
        );
    };

    const what = set
        ? set.name
        : `${line.product_name}${[
              line.variant_label,
              line.unit_name !== 'Piece' ? line.unit_name : null,
          ]
              .filter(Boolean)
              .join(', ')
              .replace(/^(.+)$/, ' ($1)')}`;

    // Removing is a decision, so the buyer answers first; Undo still puts it back.
    const remove = () => {
        const undo: {
            href: string;
            data: Record<string, string | number | boolean | null>;
        } =
            set &&
            set.uniform_set_id !== null &&
            set.top_variant_id !== null &&
            set.bottom_variant_id !== null
                ? {
                      href: CartController.storeSet(set.uniform_set_id).url,
                      data: {
                          for: set.for,
                          top_variant_id: set.top_variant_id,
                          bottom_variant_id: set.bottom_variant_id,
                      },
                  }
                : {
                      href: CartController.store(line.product_id).url,
                      data: {
                          product_variant_id: line.product_variant_id,
                          product_pack_id: line.product_pack_id,
                      },
                  };

        setBusy(true);
        router.delete(CartController.destroy(line.id).url, {
            preserveScroll: true,
            onSuccess: () =>
                showToast({
                    type: 'success',
                    message: `${what} has been removed from your cart.`,
                    action: {
                        label: 'Undo',
                        href: undo.href,
                        method: 'post',
                        data: {
                            ...undo.data,
                            quantity: line.quantity,
                            undo_remove: true,
                            selected: line.selected,
                        },
                    },
                }),
            onFinish: () => {
                setBusy(false);
                setConfirming(false);
            },
        });
    };

    const lineTotal = row.lines.reduce(
        (sum, item) => sum + item.line_total_centavos,
        0,
    );
    const unitLabel = set
        ? 'set'
        : line.pieces_per_unit > 1
          ? line.unit_name
          : 'pc';
    const oldPrice =
        !set &&
        line.normal_unit_price_centavos !== null &&
        line.unit_price_centavos !== null &&
        line.normal_unit_price_centavos > line.unit_price_centavos
            ? line.normal_unit_price_centavos
            : null;
    const chosen = choiceText(line);

    return (
        <li
            data-test="cart-line"
            className={cn(
                'grid grid-cols-[26px_minmax(0,1fr)] items-center gap-x-3.5 gap-y-2.5 px-[18px] py-3 last:rounded-b-[17px]',
                COLUMNS,
                line.selected && 'bg-[#fbfdff]',
                line.problem && line.selected && 'bg-red-50/60',
            )}
        >
            <Checkbox
                checked={line.selected}
                onCheckedChange={(checked) =>
                    selectLines(ids, checked === true)
                }
                aria-label={`Order ${set?.name ?? line.product_name}`}
                className="size-[22px]"
            />

            <div className="flex min-w-0 items-center gap-3.5">
                <span
                    className={cn(
                        'flex size-[68px] shrink-0 items-center justify-center overflow-hidden rounded-[11px] border border-slate-200 bg-slate-100 text-slate-300',
                        !line.selected && 'opacity-70',
                    )}
                >
                    {line.photo_url ? (
                        <img
                            src={line.photo_url}
                            alt=""
                            className="h-full w-full object-cover"
                        />
                    ) : (
                        <ImageIcon size={22} />
                    )}
                </span>
                <div className="min-w-0">
                    <p className="truncate text-[15px] font-black text-slate-900">
                        {set ? set.name : line.product_name}
                    </p>
                    {set && (
                        <p className="text-sm text-slate-600">
                            {set.for_label}:{' '}
                            {row.lines
                                .map(
                                    (item) =>
                                        `${item.product_name}${item.variant_label ? ` (${item.variant_label})` : ''}`,
                                )
                                .join(', ')}
                        </p>
                    )}
                    {!set && !line.can_change_choice && chosen && (
                        <p className="text-sm font-semibold text-slate-600">
                            {chosen}
                        </p>
                    )}
                    {line.problem && (
                        <p className="mt-0.5 flex items-start gap-1 text-sm font-bold text-red-700">
                            <TriangleAlert
                                size={15}
                                className="mt-0.5 shrink-0"
                            />
                            {line.problem}
                        </p>
                    )}
                    {error && <InputError message={error} />}
                </div>
            </div>

            <div className="relative max-lg:col-start-2">
                {!set && line.can_change_choice && (
                    <>
                        <button
                            type="button"
                            onClick={() => setChoosing(!choosing)}
                            aria-expanded={choosing}
                            title="Change the color or size"
                            className={cn(
                                'inline-flex h-8 w-[118px] items-center justify-between gap-1.5 rounded-[9px] border-[1.5px] bg-white px-2.5 text-[13px] font-bold transition active:scale-95',
                                choosing
                                    ? 'border-[#0D6EFD] text-blue-700'
                                    : 'border-slate-300 text-slate-700 hover:border-[#0D6EFD] hover:text-blue-700',
                            )}
                        >
                            <span className="truncate">
                                {chosen || 'By the piece'}
                            </span>
                            <ChevronDown
                                size={14}
                                className={cn(
                                    'shrink-0 transition',
                                    choosing && 'rotate-180',
                                )}
                            />
                        </button>
                        {choosing && (
                            <CartChoiceBox
                                line={line}
                                onClose={() => setChoosing(false)}
                            />
                        )}
                    </>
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
                        {line.unit_price_centavos !== null
                            ? formatPeso(
                                  set?.price_centavos ??
                                      line.unit_price_centavos,
                              )
                            : '—'}
                    </b>
                    <span className="text-xs text-slate-500 lg:hidden">
                        {' '}
                        / {unitLabel}
                    </span>
                </p>

                <div className="flex flex-col items-center">
                    <div className="flex items-center rounded-[10px] border-[1.5px] border-slate-300 bg-white">
                        <button
                            type="button"
                            onClick={() => save(typed - 1)}
                            disabled={busy || typed <= 1}
                            className="flex h-[34px] w-[34px] items-center justify-center rounded-l-[9px] text-slate-700 transition hover:bg-slate-50 disabled:opacity-40"
                            aria-label="One less"
                        >
                            <Minus size={14} />
                        </button>
                        <input
                            value={quantity}
                            onChange={(event) =>
                                // Kept as typed: a wrong or too-high number shows in red.
                                setQuantity(event.target.value.slice(0, 12))
                            }
                            onBlur={saveTyped}
                            onKeyDown={(event) =>
                                event.key === 'Enter' && saveTyped()
                            }
                            inputMode="numeric"
                            className={cn(
                                'h-[34px] w-11 text-center text-sm font-black outline-none',
                                tooMany || wrongNumber !== null
                                    ? 'bg-red-50 text-red-700'
                                    : 'text-slate-900',
                            )}
                            aria-invalid={tooMany || wrongNumber !== null}
                            aria-label="How many"
                        />
                        <button
                            type="button"
                            onClick={() => save(typed + 1)}
                            disabled={busy || typed >= line.most_allowed}
                            title={
                                typed >= line.most_allowed
                                    ? 'That is the most you can get'
                                    : undefined
                            }
                            className="flex h-[34px] w-[34px] items-center justify-center rounded-r-[9px] text-slate-700 transition hover:bg-slate-50 disabled:opacity-40"
                            aria-label="One more"
                        >
                            <Plus size={14} />
                        </button>
                    </div>
                    <QuantityNote
                        line={line}
                        current={typed}
                        tooMany={tooMany}
                        wrongNumber={wrongNumber}
                        isSet={set !== null}
                    />
                </div>

                <b
                    className={cn(
                        'text-[15.5px] font-black lg:text-center',
                        line.selected ? 'text-[#0D4FB8]' : 'text-slate-900',
                    )}
                >
                    {line.unit_price_centavos !== null
                        ? formatPeso(lineTotal)
                        : '—'}
                </b>

                <div className="flex justify-center gap-2 max-lg:ml-auto">
                    {!set && (
                        <button
                            type="button"
                            onClick={() => {
                                setBusy(true);
                                router.post(
                                    WishlistController.moveFromCart(line.id)
                                        .url,
                                    {},
                                    {
                                        preserveScroll: true,
                                        onFinish: () => setBusy(false),
                                    },
                                );
                            }}
                            disabled={busy}
                            data-test="move-to-wishlist"
                            className="flex size-9 items-center justify-center rounded-[10px] border-[1.5px] border-pink-200 bg-white text-pink-500 transition hover:bg-pink-50 active:scale-90 disabled:opacity-40"
                            aria-label={`Move ${line.product_name} to your wishlist`}
                            title="Move to wishlist (buy it later)"
                        >
                            <Heart size={16} />
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={() => setConfirming(true)}
                        disabled={busy}
                        className="flex size-9 items-center justify-center rounded-[10px] border-[1.5px] border-red-200 bg-white text-red-600 transition hover:bg-red-50 active:scale-90 disabled:opacity-40"
                        aria-label={`Remove ${set?.name ?? line.product_name}`}
                        title="Remove"
                    >
                        <Trash2 size={16} />
                    </button>
                </div>
            </div>

            <ConfirmDialog
                open={confirming}
                title={`Remove ${what} from your cart?`}
                description="You can add it again from the store."
                cancelLabel="Keep It"
                confirmLabel="Remove"
                tone="red"
                busy={busy}
                onConfirm={remove}
                onClose={() => setConfirming(false)}
            />
        </li>
    );
}

/** Why the number is red, or that it is the most there is (under the − 2 + box). */
function QuantityNote({
    line,
    current,
    tooMany,
    wrongNumber,
    isSet,
}: {
    line: CartLine;
    current: number;
    tooMany: boolean;
    wrongNumber: string | null;
    isSet: boolean;
}) {
    const most = isSet
        ? `${line.most_allowed} ${line.most_allowed === 1 ? 'set' : 'sets'}`
        : formatUnits(line.most_allowed, line.unit_name);
    const atMost = current === line.most_allowed && line.most_allowed > 0;
    const note =
        wrongNumber !== null
            ? { text: wrongNumber, red: true }
            : tooMany && line.stopped_by_limit
              ? { text: buyerLimitMessage(line.most_allowed), red: true }
              : tooMany && line.stopped_by_product
                ? {
                      text: `At most ${formatUnits(line.most_per_buyer ?? 0, 'Piece')} per buyer. Enter ${line.most_allowed} or fewer.`,
                      red: true,
                  }
                : tooMany
                  ? {
                        text: `Only ${most} left. Enter ${line.most_allowed} or fewer.`,
                        red: true,
                    }
                  : atMost && line.stopped_by_limit
                    ? {
                          text: `At most ${line.most_allowed.toLocaleString('en-PH')} of one item`,
                          red: false,
                      }
                    : atMost && line.stopped_by_product
                      ? {
                            text: `At most ${formatUnits(line.most_per_buyer ?? 0, 'Piece')} per buyer`,
                            red: false,
                        }
                      : atMost
                        ? { text: `Only ${most} left`, red: false }
                        : null;

    return (
        note && (
            <p
                className={cn(
                    'mt-0.5 max-w-40 text-center text-[11.5px] font-bold',
                    note.red ? 'text-red-600' : 'text-amber-700',
                )}
            >
                {note.text}
            </p>
        )
    );
}

/**
 * Change a line's color or size, or piece or pack, in place (9 Dec 2026).
 * Done saves it; Cancel, Esc or a click outside closes it unchanged.
 */
function CartChoiceBox({
    line,
    onClose,
}: {
    line: CartLine;
    onClose: () => void;
}) {
    const box = useRef<HTMLDivElement>(null);
    const http = useHttp<Record<string, never>, StorefrontProductDetails>({});
    const [details, setDetails] = useState<StorefrontProductDetails | null>(
        null,
    );
    const [failed, setFailed] = useState(false);
    const [picked, setPicked] = useState<Picked>({});
    const [unit, setUnit] = useState(String(line.product_pack_id ?? ''));
    const [note, setNote] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const close = useEffectEvent(onClose);

    const load = () => {
        setFailed(false);
        void http
            .get(StorefrontController.show(line.product_id).url, {
                onSuccess: (response) => {
                    setDetails(response);
                    setPicked({
                        ...response.variants.find(
                            (variant) => variant.id === line.product_variant_id,
                        )?.choices,
                    });
                },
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
        load();
        box.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });

        const clickOutside = (event: MouseEvent) => {
            const target = event.target as Element;

            if (
                !box.current?.contains(target) &&
                !box.current?.parentElement?.contains(target) &&
                target.closest('[data-message-popup]') === null
            ) {
                close();
            }
        };
        const escape = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                close();
            }
        };

        document.addEventListener('click', clickOutside, true);
        document.addEventListener('keydown', escape);

        return () => {
            document.removeEventListener('click', clickOutside, true);
            document.removeEventListener('keydown', escape);
        };
        // Load once when it opens; `http` changes on every render.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const variants = details?.variants ?? [];
    const options = details?.options ?? [];
    const variant =
        variants.length === 1
            ? variants[0]
            : pickedVariant(variants, options, picked);
    const pack = details?.buy_packs.find((item) => String(item.id) === unit);
    const soldByPiece = variants.some(
        (each) => each.buy_price_centavos !== null,
    );
    const unitChoices =
        (soldByPiece ? 1 : 0) + (details?.buy_packs.length ?? 0);
    const missing = options
        .filter((option) => picked[option.name] === undefined)
        .map((option) => option.name.toLowerCase());
    const problem =
        details === null
            ? 'Wait for the choices to load.'
            : variant === undefined
              ? `Choose the ${missing.join(' and ') || 'size or color'} first.`
              : variant.stock_pieces === 0
                ? `${variant.label} is out of stock.`
                : pack !== undefined && variant.stock_pieces < pack.pieces
                  ? `Not enough left for 1 ${pack.name}.`
                  : pack === undefined && variant.buy_price_centavos === null
                    ? `${details.name} is sold by the pack only. Choose a pack.`
                    : null;
    const unchanged =
        variant?.id === line.product_variant_id &&
        unit === String(line.product_pack_id ?? '');

    const done = () => {
        if (problem !== null) {
            setNote(problem);

            return;
        }

        if (unchanged || variant === undefined) {
            onClose();

            return;
        }

        router.patch(
            CartController.changeChoice(line.id).url,
            { product_variant_id: variant.id, product_pack_id: unit || null },
            {
                preserveScroll: true,
                onStart: () => setSaving(true),
                onSuccess: onClose,
                onError: (errors) =>
                    setNote(
                        errors.quantity ??
                            errors.product_variant_id ??
                            errors.product_pack_id ??
                            'This choice could not be saved.',
                    ),
                onFinish: () => setSaving(false),
            },
        );
    };

    return (
        <div
            ref={box}
            role="dialog"
            aria-label={`Change ${line.product_name}`}
            className="absolute top-10 left-0 z-30 w-[330px] max-w-[calc(100vw-3rem)] space-y-2.5 rounded-2xl border-[1.5px] border-blue-300 bg-white p-4 text-left shadow-[0_18px_44px_rgba(15,23,42,.28)] max-lg:-left-2"
        >
            <p className="text-[15px] font-black text-slate-900">
                Change color or size
            </p>
            {failed ? (
                <div className="py-2 text-sm text-slate-600">
                    The choices could not be loaded.
                    <button
                        type="button"
                        onClick={load}
                        className="mt-2 flex h-9 items-center rounded-lg border border-slate-300 px-3 text-sm font-bold text-slate-800 transition hover:bg-slate-50 active:scale-95"
                    >
                        Try Again
                    </button>
                </div>
            ) : details === null ? (
                <p className="flex items-center gap-2 py-3 text-sm text-slate-500">
                    <LoaderCircle size={16} className="animate-spin" />
                    Loading...
                </p>
            ) : (
                <>
                    {variants.length > 1 &&
                        options.map((option) => (
                            <OptionRow
                                key={option.name}
                                option={option}
                                picked={picked}
                                variants={variants}
                                canPick={() => true}
                                isOut={(each) => each.stock_pieces === 0}
                                solid
                                photoFor={(choice) =>
                                    details.photos.find(
                                        (photo) => photo.label === choice,
                                    )?.url
                                }
                                onPick={(choice) => {
                                    setPicked(
                                        pickChoice(
                                            variants,
                                            options,
                                            picked,
                                            option.name,
                                            choice,
                                            () => true,
                                        ),
                                    );
                                    setNote(null);
                                }}
                            />
                        ))}
                    {unitChoices > 1 && (
                        <section className="space-y-2">
                            <p className="text-xs font-bold text-slate-600">
                                Buy by
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                                {soldByPiece && (
                                    <UnitButton
                                        chosen={unit === ''}
                                        onClick={() => {
                                            setUnit('');
                                            setNote(null);
                                        }}
                                    >
                                        Piece
                                    </UnitButton>
                                )}
                                {details.buy_packs.map((item) => (
                                    <UnitButton
                                        key={item.id}
                                        chosen={unit === String(item.id)}
                                        onClick={() => {
                                            setUnit(String(item.id));
                                            setNote(null);
                                        }}
                                    >
                                        {item.name} of {item.pieces}
                                    </UnitButton>
                                ))}
                            </div>
                        </section>
                    )}
                    <p
                        aria-live="polite"
                        className={cn(
                            'text-xs font-bold',
                            note !== null || (variant && problem !== null)
                                ? 'text-red-600'
                                : variant
                                  ? stockLeft(variant).tone
                                  : 'text-slate-500',
                        )}
                    >
                        {note ??
                            (variant && problem !== null
                                ? problem
                                : variant
                                  ? `${stockLeft(variant).text}${variants.length > 1 ? ` in ${variant.label}` : ''}`
                                  : null)}
                    </p>
                </>
            )}
            <div className="grid grid-cols-2 gap-2.5 pt-1">
                <button
                    type="button"
                    onClick={onClose}
                    className="h-10 rounded-xl border-[1.5px] border-slate-300 bg-white text-sm font-black text-slate-800 transition hover:bg-slate-50 active:scale-95"
                >
                    Cancel
                </button>
                <button
                    type="button"
                    onClick={done}
                    disabled={saving}
                    aria-disabled={problem !== null}
                    className={cn(
                        'inline-flex h-10 items-center justify-center gap-2 rounded-xl text-sm font-black transition active:scale-95 disabled:cursor-wait',
                        problem === null
                            ? 'bg-[#0D6EFD] text-white hover:bg-blue-700'
                            : 'bg-slate-200 text-slate-500',
                    )}
                >
                    {saving && (
                        <LoaderCircle size={15} className="animate-spin" />
                    )}
                    Done
                </button>
            </div>
        </div>
    );
}

function UnitButton({
    chosen,
    onClick,
    children,
}: {
    chosen: boolean;
    onClick: () => void;
    children: React.ReactNode;
}) {
    return (
        <button
            type="button"
            onClick={onClick}
            aria-pressed={chosen}
            className={cn(
                'min-h-9 rounded-[10px] border-[1.5px] px-3 text-sm font-bold transition active:scale-95',
                chosen
                    ? 'border-[#0D6EFD] bg-[#0D6EFD] text-white'
                    : 'border-slate-300 bg-white text-slate-800 hover:border-[#0D6EFD] hover:text-blue-700',
            )}
        >
            {children}
        </button>
    );
}
