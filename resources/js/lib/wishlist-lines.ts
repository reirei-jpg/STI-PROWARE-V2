import {
    buyerLimitMessage,
    quantityProblem,
    typedQuantity,
} from '@/lib/number-input';
import { formatUnits } from '@/lib/units';
import type { WishlistChoices, WishlistRow } from '@/types';

/** An item of the wishlist that can be added to the cart. */
export type BuyableRow = WishlistRow & { choices: WishlistChoices };

/** A ticked item: its size and color, by the piece or a pack, and how many. */
export type WishlistLine = {
    /** Null until its size and color are chosen. */
    variantId: number | null;
    /** '' = by the piece, otherwise the pack's id. */
    unit: string;
    quantity: string;
};

/** The ticked items, by wishlist item id. */
export type WishlistLines = Record<number, WishlistLine>;

export type WishlistVariant = WishlistChoices['variants'][number];

export function canTick(item: WishlistRow): item is BuyableRow {
    return item.choices !== null;
}

/** What a newly ticked item starts with: the size saved, when it is in stock. */
export function startingLine({
    choices,
    product_variant_id: savedId,
}: BuyableRow): WishlistLine {
    const start =
        choices.variants.length === 1
            ? choices.variants[0]
            : choices.variants.find(
                  (variant) =>
                      variant.id === savedId && variant.stock_pieces > 0,
              );
    const soldByPiece = choices.variants.some(
        (variant) => variant.buy_price_centavos !== null,
    );

    return {
        variantId: start?.id ?? null,
        unit: soldByPiece ? '' : String(choices.buy_packs[0]?.id ?? ''),
        quantity: '1',
    };
}

export function variantOf(
    item: BuyableRow,
    line: WishlistLine,
): WishlistVariant | undefined {
    return item.choices.variants.find(
        (variant) => variant.id === line.variantId,
    );
}

export function packOf(item: BuyableRow, line: WishlistLine) {
    return item.choices.buy_packs.find((pack) => String(pack.id) === line.unit);
}

/** Today's price of one piece or pack, and its normal price (the same when not on sale). */
export function priceOf(
    item: BuyableRow,
    line: WishlistLine,
): { now: number; normal: number } | null {
    const pack = packOf(item, line);

    if (pack) {
        const normal = item.product.price.packs.find(
            (shown) => shown.name === pack.name && shown.pieces === pack.pieces,
        )?.price_centavos;

        return {
            now: pack.price_centavos,
            normal: normal ?? pack.price_centavos,
        };
    }

    const variant = variantOf(item, line);

    // No size chosen yet: the price on its card.
    const now =
        variant === undefined
            ? (item.price.sale_centavos ?? item.price.piece_centavos)
            : variant.buy_price_centavos;
    const normal =
        variant === undefined
            ? item.price.piece_centavos
            : variant.price_centavos;

    return now === null ? null : { now, normal: normal ?? now };
}

const piecesOf = (item: BuyableRow, line: WishlistLine) =>
    (typedQuantity(line.quantity) ?? 0) * (packOf(item, line)?.pieces ?? 1);

/** "Choose a color and size" */
export function chooseText(item: BuyableRow): string {
    const names = item.choices.options.map((option) =>
        option.name.toLowerCase(),
    );

    return names.length === 0
        ? 'Choose a size or color'
        : `Choose a ${new Intl.ListFormat('en').format(names)}`;
}

/**
 * The most of this piece or pack that can be added now, and why not more:
 * its stock and the product's Most per buyer (both less what the other
 * ticked items take), and the buyer's own limit.
 */
export function mostOf(
    item: BuyableRow,
    line: WishlistLine,
    items: BuyableRow[],
    lines: WishlistLines,
): { most: number; why: string } {
    const { choices } = item;
    const pack = packOf(item, line);
    const unitName = pack?.name ?? 'Piece';
    const perUnit = pack?.pieces ?? 1;
    const others = items.filter(
        (other) => other.id !== item.id && lines[other.id] !== undefined,
    );
    const taken = (counts: (other: BuyableRow) => boolean) =>
        others
            .filter(counts)
            .reduce((sum, other) => sum + piecesOf(other, lines[other.id]), 0);
    const sameSize = taken(
        (other) => lines[other.id].variantId === line.variantId,
    );
    const sameProduct = taken((other) => other.product_id === item.product_id);
    const stock = variantOf(item, line)?.stock_pieces ?? 0;

    const inStock = Math.floor(Math.max(0, stock - sameSize) / perUnit);
    const perBuyer =
        choices.per_buyer_left === null
            ? Number.POSITIVE_INFINITY
            : Math.floor(
                  Math.max(0, choices.per_buyer_left - sameProduct) / perUnit,
              );
    const most = Math.min(inStock, perBuyer, choices.most_per_item);

    if (most === perBuyer && perBuyer < inStock) {
        const limit = `Each buyer can get at most ${formatUnits(choices.most_per_buyer ?? 0, 'Piece')} of this item`;

        return {
            most,
            why:
                most === 0
                    ? `${limit}, and you already have it.`
                    : `${limit}. You can add ${formatUnits(most, unitName)}.`,
        };
    }

    if (most === choices.most_per_item && most < inStock) {
        return { most, why: buyerLimitMessage(most) };
    }

    return {
        most,
        why:
            most > 0
                ? `Only ${formatUnits(most, unitName)} left${sameSize > 0 ? ' to add' : ''}.`
                : sameSize > 0
                  ? 'Your other selected item already has all that is left.'
                  : `Not enough left for 1 ${unitName}.`,
    };
}

/** Why a ticked item cannot be added yet, in plain words; null when it can. */
export function problemOf(
    item: BuyableRow,
    line: WishlistLine,
    items: BuyableRow[],
    lines: WishlistLines,
): string | null {
    const variant = variantOf(item, line);

    if (variant === undefined) {
        return `${chooseText(item)}.`;
    }

    if (variant.stock_pieces === 0) {
        return item.choices.variants.length > 1
            ? `${variant.label} is out of stock. Choose another.`
            : 'Out of stock.';
    }

    if (priceOf(item, line) === null) {
        return 'Sold by the pack only. Choose a pack.';
    }

    const wrong = quantityProblem(line.quantity);

    if (wrong !== null) {
        return wrong;
    }

    const { most, why } = mostOf(item, line, items, lines);

    return (typedQuantity(line.quantity) ?? 0) > most ? why : null;
}
