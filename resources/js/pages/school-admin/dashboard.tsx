import { Head, Link, usePage } from '@inertiajs/react';
import type { InertiaLinkProps } from '@inertiajs/react';
import {
    AlarmClock,
    ArrowRight,
    Hourglass,
    LockKeyhole,
    PackageCheck,
    PackageX,
    SearchX,
    ShoppingCart,
    Truck,
    X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';
import CashierRecordsController from '@/actions/App/Http/Controllers/CashierRecordsController';
import ProductController from '@/actions/App/Http/Controllers/ProductController';
import PurchaseOrderController from '@/actions/App/Http/Controllers/PurchaseOrderController';
import LockedAccounts from '@/components/locked-accounts';
import {
    BOX,
    Cards,
    FigureCard,
    LINE_BUTTON,
    NAVY,
    NothingHere,
    PageTop,
    SearchBar,
    StatusTag,
} from '@/components/new-look';
import PurchaseOrderDetailsDialog from '@/components/purchase-order-details-dialog';
import RemindSpecialist from '@/components/remind-specialist';
import {
    Dialog,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { greeting } from '@/lib/dates';
import { formatDateOrdered, formatPeso } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Auth, LockedAccount } from '@/types';

/** An eStore order not complete yet. */
type DeliveryRow = {
    id: number;
    order_number: string | null;
    date_ordered: string;
    quantity_ordered: number;
    quantity_received: number;
    /** Not complete after the days set in Maintenance. */
    is_late: boolean;
    reminded_at: string | null;
    reminded_by: string | null;
    can_remind: boolean;
    remind_again_on: string | null;
};

type ReorderProduct = {
    product_id: number;
    product_name: string;
    /** Sizes or colors to reorder. */
    variants_count: number;
    out_of_stock_count: number;
    /** Enough of each is on its way already. */
    awaiting_delivery: boolean;
    /** Pieces to order on the eStore. */
    suggested: number;
    variants: { label: string | null; left: number; suggested: number }[];
};

type BackOrderRow = {
    variant_id: number;
    product_name: string;
    variant_label: string | null;
    pieces: number;
    buyers: number;
};

type Overview = {
    deliveries: {
        late_days: number;
        awaiting: number;
        delayed: number;
        /** The first 5, delayed ones first. */
        orders: DeliveryRow[];
    };
    reorder: {
        /** Products with a size or color sold out, as on Products. */
        out_of_stock: number;
        low: number;
        products: ReorderProduct[];
    };
    back_orders: { pieces: number; buyers: number; items: BackOrderRow[] };
    /** Centavos the cashier collected, voided payments left out. */
    collections: { today: number; month: number; school_year: number };
};

const ROWS_SHOWN = 5;

const ROW_BUTTON = cn(LINE_BUTTON, 'h-8 px-3 text-[13.5px]');

const HEAD_ROW =
    'border-b border-slate-200 text-left text-[13px] text-slate-500 [&>th]:pb-1.5 [&>th]:font-medium [&>th]:whitespace-nowrap';

/** A table whose rows end at the box's edges. */
const TABLE = 'w-full text-sm tabular-nums';

const count = (value: number, one: string, many = `${one}s`) =>
    `${value.toLocaleString('en-PH')} ${value === 1 ? one : many}`;

const pieces = (value: number) => count(value, 'pc');

/**
 * The School Admin's dashboard (from the panel's revisions, 7 Dec 2026; the
 * new look from the approved picture, 11 Dec 2026): what needs their
 * attention. Four cards, the eStore orders to follow up, the products to
 * reorder, and the collections. All of it fits 1536x730; the red box shows
 * only when a staff account is locked.
 */
export default function SchoolAdminDashboard({
    overview,
    lockedAccounts,
}: {
    overview: Overview;
    /** The Specialist's or the cashier's account, when locked after 5 wrong passwords. */
    lockedAccounts: LockedAccount[];
}) {
    const { auth } = usePage<{ auth: Auth }>().props;
    const [viewing, setViewing] = useState<number | null>(null);
    const [popup, setPopup] = useState<'reorder' | 'back_orders' | null>(null);
    const {
        deliveries,
        reorder,
        back_orders: backOrders,
        collections,
    } = overview;

    return (
        <>
            <Head title="Dashboard" />

            <div className="space-y-3.5">
                <PageTop
                    title={`${greeting()}, ${auth.user.name.split(' ')[0]}`}
                />

                {lockedAccounts.length > 0 && (
                    <section
                        data-test="locked-accounts"
                        className="space-y-3 rounded-[22px] border border-red-200 bg-red-50/60 p-5"
                    >
                        <div>
                            <h2 className="flex items-center gap-2 text-base font-semibold text-red-800">
                                <LockKeyhole size={18} />
                                {lockedAccounts.length === 1
                                    ? `${lockedAccounts[0].role_label} account locked`
                                    : 'Staff accounts locked'}
                            </h2>
                            <p className="mt-1 text-sm leading-6 text-red-900/80">
                                5 wrong passwords were typed in a row. A locked
                                account opens by itself after 15 minutes, or you
                                can unlock it now when its owner asks you.
                            </p>
                        </div>
                        <LockedAccounts
                            accounts={lockedAccounts}
                            emptyText={null}
                        />
                    </section>
                )}

                <Cards>
                    <FigureCard
                        label="Delayed deliveries"
                        value={count(deliveries.delayed, 'order')}
                        detail={
                            deliveries.awaiting > 0
                                ? `of ${deliveries.awaiting.toLocaleString('en-PH')} awaiting delivery`
                                : 'none awaiting delivery'
                        }
                        title={`Not complete after ${deliveries.late_days} days`}
                        icon={AlarmClock}
                        testId="card-delayed"
                        href={PurchaseOrderController.index({
                            query: { show: 'delayed' },
                        })}
                    />
                    <FigureCard
                        label="Out of stock"
                        value={count(reorder.out_of_stock, 'product')}
                        detail={
                            reorder.out_of_stock > 0
                                ? 'with a sold-out variant'
                                : 'none right now'
                        }
                        icon={PackageX}
                        testId="card-out"
                        href={ProductController.index({
                            query: { stock: 'out' },
                        })}
                    />
                    <FigureCard
                        label="Reorder now"
                        value={count(reorder.low, 'product')}
                        detail={
                            reorder.low > 0
                                ? 'stock is running low'
                                : 'none right now'
                        }
                        icon={ShoppingCart}
                        testId="card-low"
                        href={ProductController.index({
                            query: { stock: 'low' },
                        })}
                    />
                    <FigureCard
                        label="Back orders"
                        value={pieces(backOrders.pieces)}
                        detail={
                            backOrders.pieces > 0
                                ? `${count(backOrders.buyers, 'buyer')} waiting for stock`
                                : 'none right now'
                        }
                        icon={Hourglass}
                        testId="card-back-orders"
                        onClick={() => setPopup('back_orders')}
                    />
                </Cards>

                <div className="grid gap-3.5 xl:grid-cols-2">
                    <ListBox
                        title="Awaiting Delivery"
                        testId="awaiting-delivery"
                        viewAllHref={
                            deliveries.awaiting > 0
                                ? PurchaseOrderController.index({
                                      query: { show: 'awaiting' },
                                  })
                                : undefined
                        }
                        empty={
                            deliveries.orders.length === 0
                                ? {
                                      icon: Truck,
                                      title: 'No order is awaiting delivery.',
                                      detail: 'Orders not complete yet are listed here.',
                                  }
                                : null
                        }
                    >
                        <thead>
                            <tr className={HEAD_ROW}>
                                <th className="pl-5.5">Order</th>
                                <th className="px-3">Received</th>
                                <th className="pr-5.5">
                                    <span className="sr-only">Actions</span>
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            {deliveries.orders.map((order) => (
                                <OrderLine
                                    key={order.id}
                                    order={order}
                                    lateDays={deliveries.late_days}
                                    onView={() => setViewing(order.id)}
                                />
                            ))}
                        </tbody>
                    </ListBox>

                    <ListBox
                        title="Products to Reorder"
                        testId="products-to-reorder"
                        onViewAll={
                            reorder.products.length > 0
                                ? () => setPopup('reorder')
                                : undefined
                        }
                        empty={
                            reorder.products.length === 0
                                ? {
                                      icon: PackageCheck,
                                      title: 'No product needs to be reordered.',
                                      detail: 'Products with low stock are listed here.',
                                  }
                                : null
                        }
                    >
                        <thead>
                            <tr className={HEAD_ROW}>
                                <th className="pl-5.5">Product</th>
                                <th className="px-3">Status</th>
                                <th className="pr-5.5 text-right">
                                    Suggested order
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            {reorder.products
                                .slice(0, ROWS_SHOWN)
                                .map((product) => (
                                    <Row key={product.product_id}>
                                        <td className="w-full max-w-0 min-w-40 pl-5.5">
                                            <p
                                                className="truncate font-semibold"
                                                title={product.product_name}
                                            >
                                                {product.product_name}
                                            </p>
                                            <p className="truncate text-[13px] leading-4.5 text-slate-500">
                                                {count(
                                                    product.variants_count,
                                                    'variant',
                                                )}{' '}
                                                to reorder
                                            </p>
                                        </td>
                                        <td className="px-3 sm:pr-10">
                                            <ReorderTag product={product} />
                                        </td>
                                        <td className="pr-5.5 text-right font-semibold whitespace-nowrap">
                                            {pieces(product.suggested)}
                                        </td>
                                    </Row>
                                ))}
                        </tbody>
                    </ListBox>
                </div>

                <section
                    data-test="collections"
                    className={cn(
                        NAVY,
                        'flex flex-col gap-3 rounded-[22px] px-5.5 py-2.5 sm:min-h-17 sm:flex-row sm:items-center',
                    )}
                >
                    <h2 className="text-base font-semibold sm:w-32">
                        Collections
                    </h2>
                    <dl className="grid flex-1 gap-2 sm:grid-cols-3 sm:gap-0">
                        {(
                            [
                                ['Today', collections.today],
                                ['This month', collections.month],
                                ['This school year', collections.school_year],
                            ] as const
                        ).map(([label, centavos]) => (
                            <div
                                key={label}
                                className="min-w-0 sm:border-l sm:border-white/20 sm:pl-4 lg:pl-6"
                            >
                                <dt className="text-[13px] text-white/80">
                                    {label}
                                </dt>
                                <dd className="text-[19px] leading-6 font-bold tracking-tight text-[#FFD400] tabular-nums">
                                    {formatPeso(centavos)}
                                </dd>
                            </div>
                        ))}
                    </dl>
                    <Link
                        href={CashierRecordsController.collections()}
                        className={cn(ROW_BUTTON, 'self-start sm:self-auto')}
                    >
                        View Report
                        <ArrowRight size={14} />
                    </Link>
                </section>
            </div>

            <PurchaseOrderDetailsDialog
                purchaseOrderId={viewing}
                onClose={() => setViewing(null)}
            />
            {popup === 'reorder' && (
                <ReorderWindow
                    products={reorder.products}
                    onClose={() => setPopup(null)}
                />
            )}
            {popup === 'back_orders' && (
                <BackOrdersWindow
                    backOrders={backOrders}
                    onClose={() => setPopup(null)}
                />
            )}
        </>
    );
}

SchoolAdminDashboard.layout = { newLook: true };

/** A short list with its View all button; says so when there is nothing. */
function ListBox({
    title,
    testId,
    viewAllHref,
    onViewAll,
    empty,
    children,
}: {
    title: string;
    testId: string;
    viewAllHref?: NonNullable<InertiaLinkProps['href']>;
    onViewAll?: () => void;
    empty: { icon: LucideIcon; title: string; detail: string } | null;
    children: ReactNode;
}) {
    const inside = (
        <>
            View all
            <ArrowRight size={14} />
        </>
    );

    return (
        <section
            data-test={testId}
            className={cn(BOX, 'min-w-0 overflow-hidden')}
        >
            <div className="flex min-h-12.5 items-center justify-between gap-3 px-5.5 pt-2.5 pb-1.5">
                <h2 className="text-base font-semibold">{title}</h2>
                {viewAllHref && (
                    <Link
                        href={viewAllHref}
                        className={ROW_BUTTON}
                        aria-label={`View all: ${title}`}
                    >
                        {inside}
                    </Link>
                )}
                {onViewAll && (
                    <button
                        type="button"
                        onClick={onViewAll}
                        className={ROW_BUTTON}
                        aria-label={`View all: ${title}`}
                    >
                        {inside}
                    </button>
                )}
            </div>
            {empty ? (
                <NothingHere {...empty} />
            ) : (
                <div className="overflow-x-auto">
                    <table className={TABLE}>{children}</table>
                </div>
            )}
        </section>
    );
}

function Row({ children }: { children: ReactNode }) {
    return (
        <tr className="h-12.75 border-b border-slate-100 transition last:border-b-0 hover:bg-slate-50">
            {children}
        </tr>
    );
}

/** An eStore order not complete yet: Remind (a delayed one) and View. */
function OrderLine({
    order,
    lateDays,
    onView,
}: {
    order: DeliveryRow;
    lateDays: number;
    onView: () => void;
}) {
    const name = order.order_number ? `#${order.order_number}` : 'No Order #';

    return (
        <Row>
            <td className="pl-5.5 whitespace-nowrap">
                <p className="flex items-center gap-2 font-semibold">
                    {name}
                    {order.is_late && <StatusTag tone="red">Delayed</StatusTag>}
                </p>
                <p className="text-[13px] leading-4.5 text-slate-500">
                    Ordered {formatDateOrdered(order.date_ordered)}
                </p>
            </td>
            <td className="px-3 whitespace-nowrap text-slate-500">
                <span className="font-semibold text-slate-950">
                    {order.quantity_received.toLocaleString('en-PH')}
                </span>{' '}
                of {pieces(order.quantity_ordered)}
                {order.reminded_at && (
                    <p
                        className="text-[13px] leading-4.5"
                        title={
                            order.remind_again_on
                                ? `The next reminder can be sent on ${formatDateOrdered(order.remind_again_on)}.`
                                : undefined
                        }
                    >
                        Reminded{' '}
                        {formatDateOrdered(order.reminded_at.slice(0, 10))}
                    </p>
                )}
            </td>
            <td className="pr-5.5">
                <div className="flex justify-end gap-2">
                    <RemindSpecialist
                        compact
                        order={{ ...order, late_days: lateDays }}
                    />
                    <button
                        type="button"
                        onClick={onView}
                        aria-label={`View ${name}`}
                        data-test="view-order"
                        className={ROW_BUTTON}
                    >
                        View
                    </button>
                </div>
            </td>
        </Row>
    );
}

function ReorderTag({ product }: { product: ReorderProduct }) {
    if (product.awaiting_delivery) {
        return <StatusTag tone="blue">Awaiting Delivery</StatusTag>;
    }

    return product.out_of_stock_count > 0 ? (
        <StatusTag tone="red">
            {product.out_of_stock_count.toLocaleString('en-PH')} out of stock
        </StatusTag>
    ) : (
        <StatusTag tone="amber">Reorder now</StatusTag>
    );
}

/** The pop-up window of a card or a list, as on the cashier's pages. */
function ListWindow({
    icon: Icon,
    title,
    detail,
    info,
    onClose,
    children,
}: {
    icon: LucideIcon;
    title: string;
    detail: string;
    /** At the bottom: how many are listed. */
    info: string;
    onClose: () => void;
    children: ReactNode;
}) {
    return (
        <Dialog open onOpenChange={(open) => !open && onClose()}>
            <DialogContent className="flex max-h-[90vh] flex-col gap-0 overflow-hidden rounded-[22px] border-slate-200 p-0 sm:max-w-4xl [&>button:last-child]:hidden">
                <header className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4.5">
                    <div className="flex items-start gap-3">
                        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-slate-100">
                            <Icon size={21} />
                        </span>
                        <div>
                            <DialogTitle className="text-lg font-semibold">
                                {title}
                            </DialogTitle>
                            <DialogDescription className="text-sm text-slate-500">
                                {detail}
                            </DialogDescription>
                        </div>
                    </div>
                    <DialogClose className="flex size-10 shrink-0 items-center justify-center rounded-xl text-slate-400 transition hover:bg-slate-100 hover:text-slate-700">
                        <X size={20} />
                        <span className="sr-only">Close</span>
                    </DialogClose>
                </header>
                {children}
                <footer className="flex items-center justify-between gap-3 border-t border-slate-200 px-6 py-3.5">
                    <p className="text-sm text-slate-500">{info}</p>
                    <DialogClose
                        className={cn(LINE_BUTTON, 'h-9.5 px-4 text-sm')}
                    >
                        Close
                    </DialogClose>
                </footer>
            </DialogContent>
        </Dialog>
    );
}

const WINDOW_HEAD = cn(
    HEAD_ROW,
    'sticky top-0 bg-white shadow-[0_1px_0_#e2e8f0] [&>th]:px-3 [&>th]:pt-2.5 [&>th:first-child]:pl-6 [&>th:last-child]:pr-6',
);

const WINDOW_ROW =
    'border-b border-slate-100 align-top transition last:border-b-0 hover:bg-slate-50 [&>td]:px-3 [&>td]:py-2.5 [&>td:first-child]:pl-6 [&>td:last-child]:pr-6';

/** Every product to reorder, with the pieces to order of each size or color. */
function ReorderWindow({
    products,
    onClose,
}: {
    products: ReorderProduct[];
    onClose: () => void;
}) {
    const [search, setSearch] = useState('');
    const typed = search.trim().toLowerCase();
    const shown = products.filter((product) =>
        product.product_name.toLowerCase().includes(typed),
    );

    return (
        <ListWindow
            icon={ShoppingCart}
            title="Products to Reorder"
            detail="The suggested order on the eStore, based on the stock left and recent sales."
            info={count(shown.length, 'product')}
            onClose={onClose}
        >
            <div className="px-6 py-3">
                <SearchBar
                    value={search}
                    onChange={setSearch}
                    loading={false}
                    found={shown.length}
                    placeholder="Search product"
                    label="Search product"
                />
            </div>
            <div className="min-h-0 flex-1 overflow-auto border-t border-slate-100">
                {shown.length === 0 ? (
                    <NothingHere
                        icon={SearchX}
                        title={`No product to reorder matches "${search.trim()}".`}
                        detail="Check the spelling, or clear the search."
                    />
                ) : (
                    <table className={TABLE}>
                        <thead>
                            <tr className={WINDOW_HEAD}>
                                <th>Product</th>
                                <th>Suggested order per variant</th>
                                <th>Status</th>
                                <th className="text-right">Total</th>
                            </tr>
                        </thead>
                        <tbody>
                            {shown.map((product) => (
                                <tr
                                    key={product.product_id}
                                    data-test="reorder-product"
                                    className={WINDOW_ROW}
                                >
                                    <td className="w-52 font-semibold">
                                        {product.product_name}
                                    </td>
                                    <td className="text-slate-500">
                                        {product.variants.map(
                                            (variant, index) => (
                                                <p key={index}>
                                                    {variant.label
                                                        ? `${variant.label}: `
                                                        : ''}
                                                    <span className="font-semibold text-slate-950">
                                                        {pieces(
                                                            variant.suggested,
                                                        )}
                                                    </span>{' '}
                                                    <span
                                                        className={cn(
                                                            variant.left ===
                                                                0 &&
                                                                'text-red-700',
                                                        )}
                                                    >
                                                        {variant.left === 0
                                                            ? '(none left)'
                                                            : `(${variant.left.toLocaleString('en-PH')} left)`}
                                                    </span>
                                                </p>
                                            ),
                                        )}
                                    </td>
                                    <td>
                                        <ReorderTag product={product} />
                                    </td>
                                    <td className="text-right font-semibold whitespace-nowrap">
                                        {pieces(product.suggested)}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </div>
        </ListWindow>
    );
}

/** What buyers ordered that is sold out, waiting for stock. */
function BackOrdersWindow({
    backOrders,
    onClose,
}: {
    backOrders: Overview['back_orders'];
    onClose: () => void;
}) {
    return (
        <ListWindow
            icon={Hourglass}
            title="Back Orders"
            detail="Sold-out items that buyers ordered, waiting for stock to arrive."
            info={`${pieces(backOrders.pieces)} for ${count(backOrders.buyers, 'buyer')}`}
            onClose={onClose}
        >
            <div className="min-h-0 flex-1 overflow-auto">
                {backOrders.items.length === 0 ? (
                    <NothingHere
                        icon={PackageCheck}
                        title="No buyer is waiting for a sold-out item."
                        detail="Sold-out items that buyers order are listed here."
                    />
                ) : (
                    <table className={TABLE}>
                        <thead>
                            <tr className={WINDOW_HEAD}>
                                <th>Product</th>
                                <th>Variant</th>
                                <th className="text-right">Buyers</th>
                                <th className="text-right">Pieces</th>
                            </tr>
                        </thead>
                        <tbody>
                            {backOrders.items.map((item) => (
                                <tr
                                    key={item.variant_id}
                                    className={WINDOW_ROW}
                                >
                                    <td className="font-semibold">
                                        {item.product_name}
                                    </td>
                                    <td className="text-slate-500">
                                        {item.variant_label ?? '—'}
                                    </td>
                                    <td className="text-right text-slate-500">
                                        {item.buyers.toLocaleString('en-PH')}
                                    </td>
                                    <td className="text-right font-semibold whitespace-nowrap">
                                        {pieces(item.pieces)}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </div>
        </ListWindow>
    );
}
