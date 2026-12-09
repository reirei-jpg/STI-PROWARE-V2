/** What a product costs students, as shown on its tile. */
export type StorefrontPrice = {
    /** The lowest price per piece; null when not sold by the piece. */
    piece_centavos: number | null;
    /** True when sizes or colors have different prices ("From ₱350"). */
    piece_from: boolean;
    /** The sale price when On Sale. */
    sale_centavos: number | null;
    packs: {
        name: string;
        pieces: number;
        price_centavos: number;
        /** The pack's sale price while the product is On Sale. */
        sale_price_centavos: number | null;
    }[];
};

export type StorefrontTileProduct = {
    id: number;
    name: string;
    status: 'preorder' | 'available' | 'on_sale';
    photo_url: string | null;
    price: StorefrontPrice;
    sold_out: boolean;
    almost_sold_out: boolean;
    /** Only given when few are left ("Only 3 left"). */
    pieces_left: number | null;
    /** When the sale ends, for an On Sale product. */
    sale_ends_at: string | null;
    /** The last day students can preorder, for a Preorder product. */
    preorders_close_on: string | null;
    /** When a Preorder product is expected to arrive, e.g. "Nov 13 – Nov 20, 2026". */
    expected_arrival: string | null;
    /** A lower price per piece for the first pieces preordered, and how many are still free. */
    early_bird: {
        price_centavos: number;
        pieces: number;
        pieces_left: number;
    } | null;
    /** A Preorder product taking preorders, or a product for sale with a sold-out size to preorder. */
    accepts_preorders: boolean;
    /** Its stock arrived in the last 3 days: the NEW tag and "New stock is available. Order now." */
    is_new: boolean;
    /** Sold out, with more on an uploaded eStore order. */
    available_soon: boolean;
};

/** One product in the store pop-up: a size that came back in stock, or a sale. */
export type StorefrontSpotlightItem = {
    reason: 'back_in_stock' | 'on_sale';
    /** The sizes or colors that came back; empty for a product without options. */
    back_in_stock: string[];
    product: StorefrontTileProduct;
};

export type StorefrontVariantAvailability =
    | 'coming_soon'
    | 'in_stock'
    | 'almost_sold_out'
    | 'sold_out';

export type StorefrontProductDetails = StorefrontTileProduct & {
    photos: { url: string; label: string | null }[];
    options: { name: string; choices: string[] }[];
    variants: {
        id: number;
        label: string;
        /** Its choice for each option, e.g. { Capacity: '14 oz', Color: 'Black' }. */
        choices: Record<string, string>;
        /** Its normal price per piece. */
        price_centavos: number | null;
        /** Its sale price per piece while On Sale; null when not on sale. */
        sale_price_centavos: number | null;
        /** Today's price per piece (the sale price while On Sale); null when it cannot be bought by the piece now. */
        buy_price_centavos: number | null;
        /** Pieces in stock, to cap how many can be added; 0 when it cannot be bought now. */
        stock_pieces: number;
        availability: StorefrontVariantAvailability;
        pieces_left: number | null;
        /** Sold out, and students can preorder it until it is back in stock. */
        can_preorder: boolean;
        /** Sold out, and the PROWARE office said it will not be restocked. */
        not_restocked: boolean;
        /** Sold out, with more on an uploaded eStore order. */
        available_soon: boolean;
    }[];
    /** Packs students can buy now, at today's price. */
    buy_packs: StorefrontBuyPack[];
    /** The most of one item this buyer can get (the Maintenance setting, or more when the Specialist allowed them). */
    most_per_item: number;
    /** The product's own most pieces per buyer, all sizes together; null: no limit. */
    most_per_buyer: number | null;
    /** How many more pieces this buyer can still get of it; null: no limit. */
    per_buyer_left: number | null;
};

export type StorefrontBuyPack = {
    id: number;
    name: string;
    pieces: number;
    price_centavos: number;
};

/** One piece of a uniform set (the top, or a bottom) with its sizes. */
export type StorefrontSetPiece = {
    product_id: number;
    name: string;
    /** "Polo", "Pants", "Blouse", "Ladies' Pants" or "Skirt". */
    kind: string;
    sizes: {
        variant_id: number;
        label: string;
        /** Today's price of one piece bought on its own. */
        price_centavos: number | null;
        /** Pieces students can still buy. */
        stock_pieces: number;
        can_preorder: boolean;
    }[];
};

/** A course's uniform set students can buy whole, on the storefront. */
export type StorefrontUniformSet = {
    id: number;
    /** "BSIT Uniform Set" */
    name: string;
    /** The lowest a set comes to: its top's price plus its bottom's. */
    price_centavos: number;
    /** True when sizes or bottoms differ in price ("From ₱1,070"). */
    price_from: boolean;
    photo_url: string | null;
    options: {
        for: 'boys' | 'girls';
        /** "For Boys" */
        label: string;
        top: StorefrontSetPiece;
        /** For girls: the ladies' pants and / or the skirt. */
        bottoms: StorefrontSetPiece[];
    }[];
};

/** One line of the student's cart, at today's price. */
export type CartLine = {
    id: number;
    product_id: number;
    /** What Undo after Remove puts back (the same as Add to Cart sends). */
    product_variant_id: number;
    product_pack_id: number | null;
    product_name: string;
    photo_url: string | null;
    variant_label: string | null;
    /** "Piece", or the pack's name. */
    unit_name: string;
    pieces_per_unit: number;
    quantity: number;
    /** Ticked for the next Place Order (the same on the website and the app). */
    selected: boolean;
    /** The most of this piece or pack that can be ordered now. */
    most_allowed: number;
    /** The buyer's limit stops it before the stock does. */
    stopped_by_limit: boolean;
    /** The product's own most pieces per buyer (null: none, or a uniform set). */
    most_per_buyer: number | null;
    /** The product's Most per buyer stops it first. */
    stopped_by_product: boolean;
    unit_price_centavos: number | null;
    /** The price before the sale, shown crossed out (null for a set). */
    normal_unit_price_centavos: number | null;
    /** Another size, color or pack can be chosen in the cart (not for a set). */
    can_change_choice: boolean;
    on_sale: boolean;
    line_total_centavos: number;
    /** What to fix before the order can be placed. */
    problem: string | null;
    /** Part of a uniform set: its two lines share the key and are shown as one. */
    set: {
        key: string;
        /** "BSIT Uniform Set" */
        name: string;
        /** "For Boys" */
        for_label: string;
        /** One set today (top and bottom together); null when it cannot be bought now. */
        price_centavos: number | null;
        /** What Undo after Remove puts back (the same as adding the set sends). */
        uniform_set_id: number | null;
        for: string;
        top_variant_id: number | null;
        bottom_variant_id: number | null;
    } | null;
};

/** Waiting for payment, released, or cancelled. Orders hold no stock: whoever pays first gets it. */
export type OrderStatus = 'placed' | 'paid' | 'picked_up' | 'cancelled';

export type OrderRow = {
    id: number;
    /** "PW-0042" */
    number: string | null;
    status: OrderStatus;
    status_label: string;
    student_name: string;
    /** The student's 11-digit Student ID, or an STI staff buyer's Employee ID (null for older accounts). */
    student_id: string | null;
    /** True when the buyer is STI staff (a teacher or employee), not a student. */
    is_staff: boolean;
    total_centavos: number;
    items: {
        id: number;
        product_name: string;
        variant_label: string | null;
        /** "BSIT Uniform Set (For Boys)" when bought as part of a set. */
        set_name: string | null;
        unit_name: string;
        pieces_per_unit: number;
        quantity: number;
        /** How many were not released because buyers who paid first got them. */
        quantity_short: number;
        unit_price_centavos: number;
        line_total_centavos: number;
    }[];
    placed_at: string | null;
    /** When the cashier marked it Paid (null: not paid yet). */
    paid_at: string | null;
    /** The old last day to pick it up; only on orders from before orders stopped holding stock. */
    pick_up_by: string | null;
    picked_up_at: string | null;
    cancelled_at: string | null;
    /** True when it was not released by its pick-up date. */
    expired: boolean;
    cancel_reason: string | null;
    /** The random code in the issuance slip's QR. */
    slip_code: string | null;
    /** The course/section the student gave at checkout ("BSIT 1-A"), or an STI staff buyer's office/department. */
    student_section: string | null;
};

/** An order on the Specialist's Orders page and slip screen. */
export type SpecialistOrderRow = OrderRow & {
    handled_by: string | null;
    /** The OR# the cashier typed when it was paid (none before 25 Nov 2026). */
    or_number?: string | null;
    /** "OR# 0012345", or "Receipt RCT-2026-000015" for a payment from before OR#s. */
    payment_reference?: string | null;
    /** Cash or GCash. */
    payment_method?: string | null;
};

/** An order's issuance slip, as on STI College-Ormoc's paper form. */
export type IssuanceSlipData = {
    school: string;
    address_lines: string[];
    order_id: number;
    /** The order number ("PW-0042"), the slip's No. */
    number: string | null;
    /** The day the order was placed, "2026-10-09". */
    date: string | null;
    student_name: string;
    /** The Student ID, or an STI staff buyer's Employee ID. */
    student_id: string | null;
    section: string | null;
    /** True when the buyer is STI staff: the slip says Employee instead of Student. */
    is_staff: boolean;
    items: {
        quantity: number;
        /** "STI Hoodie (M)", "STI Ballpen · Box of 12" */
        item: string;
        unit_price_centavos: number;
        amount_centavos: number;
        /** Not handed over: sold to buyers who paid first. Only on orders. */
        short?: number;
    }[];
    total_centavos: number;
    status: OrderStatus;
    status_label: string;
    /** Only on orders from before orders stopped holding stock. */
    pick_up_by: string | null;
    /** The day the items were handed over; null until released. */
    released_on: string | null;
    /** The Specialist who released the items. */
    issued_by: string | null;
    /** The QR as an SVG picture of the slip code. */
    qr_svg: string | null;
};

export type StorefrontFilters = {
    search: string | null;
    /** Typed at All Merchandise: only that section follows it. */
    find: string | null;
    show: 'in_stock' | 'sold_out' | null;
    /** Only All Merchandise follows it, e.g. "bags_caps". */
    type: string | null;
    /** The one section opened from the menu or View all. */
    view: 'on_sale' | 'preorder' | 'merchandise' | 'uniform_sets' | null;
};

/** A preorder slip (PR-0001): paid at the cashier, then the buyer's proof of payment. */
export type PreorderSlipData = {
    kind: 'preorder';
    school: string;
    address_lines: string[];
    slip_id: number;
    number: string | null;
    date: string | null;
    student_name: string;
    student_id: string | null;
    section: string | null;
    is_staff: boolean;
    product_id: number;
    product_name: string;
    items: IssuanceSlipData['items'];
    total_centavos: number;
    /** released: every piece was given to the buyer. */
    /** not_paid: dropped, not paid by the closing date; closed: cancelled or ordered, nothing to pay. */
    status: 'waiting_payment' | 'paid' | 'released' | 'not_paid' | 'closed';
    /** The product's last day to preorder and pay. */
    closed_on: string | null;
    status_label: string;
    paid_on: string | null;
    /** The Specialist who marked it paid. */
    received_by: string | null;
    /** The OR# the cashier typed (none before 25 Nov 2026). */
    or_number?: string | null;
    qr_svg: string;
};

/** The store's sale pop-up (StorefrontFeed::salePopup on the server). */
export type StorefrontSalePopup = {
    /** How many items are on sale. */
    items: number;
    /** How much is off, or the most when it differs; null when unknown. */
    percent: number | null;
    same_percent: boolean;
    /** When the first sale ends; null: no end set. */
    ends_at: string | null;
    same_end: boolean;
    products: StorefrontTileProduct[];
};

/** What an item in the wishlist can be bought in now. */
export type WishlistChoices = Pick<
    StorefrontProductDetails,
    | 'options'
    | 'variants'
    | 'buy_packs'
    | 'most_per_item'
    | 'most_per_buyer'
    | 'per_buyer_left'
>;

/** One item in a buyer's wishlist (Wishlist::view on the server). */
export type WishlistRow = {
    id: number;
    product_id: number;
    /** Null: no size or color chosen yet. */
    product_variant_id: number | null;
    product_name: string;
    variant_label: string | null;
    photo_url: string | null;
    /** Today's price (the chosen size's, when one was chosen). */
    price: StorefrontPrice;
    on_sale: boolean;
    /** In stock now: Add to Cart. */
    can_buy: boolean;
    /** Sold out or Coming Soon, and it can be preordered. */
    can_preorder: boolean;
    /** "6 pcs left", "Only 2 pcs left", "Out of stock · preorder it"… */
    status_text: string;
    status_tone: 'green' | 'amber' | 'red' | 'blue' | 'slate';
    added_on: string | null;
    /** The store tile, to open Preorder. */
    product: StorefrontTileProduct;
    /** Null when nothing of it can be added to the cart now. */
    choices: WishlistChoices | null;
};
