import type { DeliveryProgress, DeliveryStatus } from './purchase-orders';
import type { SalesPeriod } from './sales-reports';

export type DeliveryListItem = {
    id: number;
    received_on: string;
    sales_invoice_number: string | null;
    delivery_receipt_number: string | null;
    note: string | null;
    recorded_by: string;
    /** When it was recorded in PROWARE. */
    recorded_at: string | null;
    /** The purchase orders it was for, to open their details. */
    orders: { id: number; order_number: string | null }[];
    /** Pieces this delivery added to stock. */
    pieces_added_to_stock: number;
    /** Items in it that are not linked to a product, so not in stock. */
    items_not_in_stock: number;
    order_numbers: string[];
    /** The first item that arrived (the row shows "+ N more"). */
    first_item: DeliveredItem | null;
    items_count: number;
};

/** One line of a recorded delivery. */
export type DeliveredItem = {
    id: number;
    item_code: string;
    /** As written on the eStore order. */
    description: string;
    /** How many arrived, as ordered on the eStore. */
    quantity_received: number;
    /** The product (and size) it went into; null while not linked. */
    product: string | null;
    pieces_added: number;
};

/** A recorded delivery in its details popup. */
export type DeliveryDetails = {
    id: number;
    received_on: string;
    sales_invoice_number: string | null;
    delivery_receipt_number: string | null;
    note: string | null;
    recorded_by: string;
    recorded_at: string | null;
    items: DeliveredItem[];
    /** The orders it belongs to, as they are now. */
    orders: {
        id: number;
        order_number: string | null;
        delivery_status: DeliveryStatus;
        delivery_status_label: string;
        quantity_ordered_total: number;
        quantity_received_total: number;
        percent_received: number;
        quantity_remaining: number;
    }[];
};

/** A purchase order still waiting for (part of) its delivery. */
export type WaitingOrderRow = DeliveryProgress & {
    id: number;
    order_number: string | null;
    date_ordered: string;
    category: string | null;
    items_count: number;
    /** Whole days since the Date Ordered. */
    days_since_ordered: number;
    quantity_remaining: number;
};

/** The card chosen on Receive Stock; Awaiting Delivery by default. */
export type DeliveriesShow = 'awaiting' | 'delayed' | 'received';

/** The three cards of Receive Stock. */
export type DeliveriesCards = {
    /** Purchase orders not fully delivered. */
    awaiting: number;
    /** Pieces those orders are still waiting for. */
    pieces_to_come: number;
    /** Orders not complete after the follow-up days (Maintenance). */
    delayed: number;
    follow_up_days: number;
    /** Deliveries received in the period. */
    received: number;
    /** The day of the last one, or null when there is none. */
    last_received_on: string | null;
};

export type DeliveryFilters = {
    show: DeliveriesShow;
    period: SalesPeriod;
    date_from: string;
    date_to: string;
    search: string | null;
};

/** One ordered item still waiting for delivery, on one order. */
export type WaitingItemRow = {
    purchase_order_item_id: number;
    order_number: string | null;
    date_ordered: string;
    quantity_ordered: number;
    quantity_received: number;
    quantity_remaining: number;
};

/**
 * The product variant an item code's deliveries go into, and how many
 * pieces each eStore unit adds (e.g. 1 Pack = 50 pieces). Each Item Code is
 * one size or color.
 */
export type StockTarget = {
    product_name: string;
    variant_label: string;
    has_options: boolean;
    unit_name: string;
    pieces_per_unit: number;
};

/** Every order still waiting for one item code, oldest order first. */
export type WaitingItemGroup = {
    item_code: string;
    description: string;
    /** Null while the item code is not linked to a product. */
    stock_target: StockTarget | null;
    rows: WaitingItemRow[];
};
