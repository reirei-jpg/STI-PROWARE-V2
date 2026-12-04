import type { StockTarget } from './deliveries';
import type { SalesPeriod } from './sales-reports';

export type ScannedPurchaseOrderItem = {
    row_number: number;
    item_code: string | null;
    description: string;
    stock_on_hand: number | null;
    quantity_ordered: number | null;
    unit_price_centavos: number | null;
    amount_centavos: number | null;
};

export type ScanWarning = {
    row: number | null;
    message: string;
    blocking: boolean;
};

export type ScannedPurchaseOrder = {
    order_number: string | null;
    school: string | null;
    ordered_by: string | null;
    date_ordered: string | null;
    time_ordered: string | null;
    category: string | null;
    total_amount_centavos: number | null;
    items: ScannedPurchaseOrderItem[];
    warnings: ScanWarning[];
};

export type DuplicateUpload = {
    uploaded_at: string | null;
    uploaded_by: string;
};

export type PurchaseOrderSummary = {
    id: number;
    order_number: string | null;
    ordered_by: string | null;
    date_ordered: string;
    category: string | null;
    total_amount_centavos: number | null;
    items_count: number;
    uploaded_by: string;
    uploaded_at: string | null;
} & DeliveryProgress;

export type PurchaseOrderItemDetails = {
    row_number: number;
    item_code: string;
    description: string;
    stock_on_hand: number | null;
    quantity_ordered: number;
    quantity_received: number;
    quantity_remaining: number;
    /** How much was ordered for buyers' preorders; null on POs saved before this was tracked. */
    preorder_quantity: number | null;
    /** The Specialist's own order (ordered − preorders); null when not tracked. */
    own_quantity: number | null;
    unit_price_centavos: number;
    /** Its Unit Price on the eStore order before; null on its first order. */
    previous_unit_price_centavos: number | null;
    amount_centavos: number;
    /** The product its deliveries go into; null while not linked. */
    stock_target: StockTarget | null;
};

/** One Item Code added up over the listed orders (Total QTY Ordered pop-up). */
export type ItemOrdered = {
    item_code: string;
    description: string;
    orders_count: number;
    quantity_ordered: number;
    /** Null when every PO of the item was saved before preorders were tracked. */
    preorder_quantity: number | null;
    own_quantity: number | null;
    /** Some of its POs were saved before preorders were tracked. */
    partly_tracked: boolean;
    quantity_received: number;
    quantity_remaining: number;
    /** "Piece", "Pack"…; null while not linked to a product. */
    unit_name: string | null;
};

export type PurchaseOrderDetails = {
    id: number;
    order_number: string | null;
    school: string | null;
    ordered_by: string | null;
    date_ordered: string;
    time_ordered: string | null;
    category: string | null;
    total_amount_centavos: number | null;
    uploaded_by: string;
    uploaded_at: string | null;
    items: PurchaseOrderItemDetails[];
    closed_reason: string | null;
    closed_at: string | null;
    closed_by: string | null;
    /** When the latest delivery for this order was recorded. */
    last_delivery_at: string | null;
    /** When the last pieces arrived, or when it was closed with some missing. */
    completed_at: string | null;
    /** Days from the Date Ordered to completed_at (0 = the same day). */
    completed_after_days: number | null;
    /** Still open and not complete after late_days (set in Maintenance). */
    is_late: boolean;
    late_days: number;
    /** The School Admin's last reminder to the Specialist about it. */
    reminded_at: string | null;
    reminded_by: string | null;
    can_remind: boolean;
    remind_again_on: string | null;
    deliveries: OrderDeliveryRecord[];
} & DeliveryProgress;

/** The cards of the Purchase Orders page, which are its filter (4 Dec 2026). */
export type PurchaseOrderCard = 'all' | 'awaiting' | 'delayed' | 'completed';

export type PurchaseOrderFilters = {
    show: PurchaseOrderCard;
    period: SalesPeriod;
    /** The period's first and last day (All Time: from the first order). */
    date_from: string;
    date_to: string;
    search: string | null;
    category: string | null;
    status: DeliveryStatus | null;
    sort: PurchaseOrderSort;
};

export type PurchaseOrderTotals = {
    orders_count: number;
    total_qty_ordered: number;
    total_amount_centavos: number;
};

export type Paginated<T> = {
    data: T[];
    current_page: number;
    last_page: number;
    from: number | null;
    to: number | null;
    total: number;
    prev_page_url: string | null;
    next_page_url: string | null;
};

export type DeliveryStatus =
    | 'awaiting'
    | 'partially_received'
    | 'completed'
    | 'completed_short';

export type PurchaseOrderSort = 'oldest_waiting' | 'newest';

/** Delivery progress shared by the list rows and the details window. */
export type DeliveryProgress = {
    delivery_status: DeliveryStatus;
    delivery_status_label: string;
    quantity_ordered_total: number;
    quantity_received_total: number;
    percent_received: number;
    /** Whole days since the Date Ordered. */
    days_since_ordered: number;
};

export type OrderDeliveryRecord = {
    id: number;
    received_on: string;
    sales_invoice_number: string | null;
    delivery_receipt_number: string | null;
    recorded_by: string;
    /** When it was recorded in PROWARE (date and time). */
    recorded_at: string | null;
    items: {
        item_code: string;
        description: string;
        quantity_received: number;
        /**
         * What went into stock (the size or color of its Item Code).
         * Empty while not linked.
         */
        added_to_stock: {
            product_name: string;
            units_received: number;
            unit_name: string;
            pieces_per_unit: number;
            pieces: number;
        }[];
    }[];
};
