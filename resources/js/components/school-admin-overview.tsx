import { Head, Link } from '@inertiajs/react';
import type { InertiaLinkProps } from '@inertiajs/react';
import {
    AlarmClock,
    Hourglass,
    LockKeyhole,
    PackageX,
    Search,
    ShoppingCart,
} from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';
import CashierRecordsController from '@/actions/App/Http/Controllers/CashierRecordsController';
import ProductController from '@/actions/App/Http/Controllers/ProductController';
import PurchaseOrderController from '@/actions/App/Http/Controllers/PurchaseOrderController';
import LockedAccounts from '@/components/locked-accounts';
import PageHeader from '@/components/page-header';
import PurchaseOrderDetailsDialog from '@/components/purchase-order-details-dialog';
import RemindSpecialist from '@/components/remind-specialist';
import StatusCard from '@/components/status-card';
import {
    secondaryButtonClassName,
    stockDialogClassName,
    StockDialogFooter,
    StockDialogTop,
} from '@/components/stock-dialog';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/dialog';
import { formatDateOrdered, formatPeso } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { LockedAccount } from '@/types';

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

export type SchoolAdminOverviewData = {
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

const viewButtonClassName =
    'inline-flex h-9 items-center rounded-xl border border-blue-200 bg-blue-50 px-3 text-sm font-black whitespace-nowrap text-blue-700 transition hover:bg-blue-100';

const headClassName =
    'bg-slate-50 text-left text-[11px] font-black tracking-wider text-slate-500 uppercase';

const count = (value: number, one: string, many = `${one}s`) =>
    `${value.toLocaleString('en-PH')} ${value === 1 ? one : many}`;

const pieces = (value: number) => count(value, 'pc');

/**
 * The School Admin's dashboard (7 Dec 2026, the user's approved picture, from
 * the panel's revisions): what needs their attention. Four cards, the eStore
 * orders to follow up, the products to reorder, and the collections. All of
 * it fits 1366x768; the red box shows only when a staff account is locked.
 */
export default function SchoolAdminOverview({
    firstName,
    overview,
    lockedAccounts,
}: {
    firstName: string;
    overview: SchoolAdminOverviewData;
    /** The Specialist's or the cashier's account, when locked after 5 wrong passwords. */
    lockedAccounts: LockedAccount[];
}) {
    const [viewing, setViewing] = useState<number | null>(null);
    const [popup, setPopup] = useState<'reorder' | 'back_orders' | null>(null);
    const {
        deliveries,
        reorder,
        back_orders: backOrders,
        collections,
    } = overview;
    const today = new Intl.DateTimeFormat('en-PH', {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
        year: 'numeric',
    }).format(new Date());

    return (
        <>
            <Head title="Dashboard" />

            <div className="space-y-3">
                <PageHeader
                    title={`Welcome, ${firstName}`}
                    description={`${today} · Deliveries to follow up and products to reorder`}
                />

                {lockedAccounts.length > 0 && (
                    <section className="space-y-3 rounded-3xl border border-red-200 bg-red-50/60 p-5">
                        <div>
                            <h2 className="flex items-center gap-2 font-black text-red-800">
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

                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    <StatusCard
                        label="Delayed Deliveries"
                        value={count(deliveries.delayed, 'order')}
                        note={
                            deliveries.awaiting > 0
                                ? `of ${deliveries.awaiting.toLocaleString('en-PH')} awaiting delivery`
                                : 'none awaiting delivery'
                        }
                        title={`Not complete after ${deliveries.late_days} days`}
                        icon={AlarmClock}
                        tone={deliveries.delayed > 0 ? 'red' : 'emerald'}
                        href={PurchaseOrderController.index({
                            query: { show: 'delayed' },
                        })}
                    />
                    <StatusCard
                        label="Out of Stock"
                        value={count(reorder.out_of_stock, 'product')}
                        note={
                            reorder.out_of_stock > 0
                                ? 'with a sold-out variant'
                                : 'none right now'
                        }
                        icon={PackageX}
                        tone={reorder.out_of_stock > 0 ? 'red' : 'emerald'}
                        href={ProductController.index({
                            query: { stock: 'out' },
                        })}
                    />
                    <StatusCard
                        label="Reorder Now"
                        value={count(reorder.low, 'product')}
                        note={
                            reorder.low > 0
                                ? 'stock is running low'
                                : 'none right now'
                        }
                        icon={ShoppingCart}
                        tone={reorder.low > 0 ? 'amber' : 'emerald'}
                        href={ProductController.index({
                            query: { stock: 'low' },
                        })}
                    />
                    <StatusCard
                        label="Back Orders"
                        value={pieces(backOrders.pieces)}
                        note={
                            backOrders.pieces > 0
                                ? `${count(backOrders.buyers, 'buyer')} waiting for stock`
                                : 'none right now'
                        }
                        icon={Hourglass}
                        tone={backOrders.pieces > 0 ? 'amber' : 'emerald'}
                        onClick={() => setPopup('back_orders')}
                    />
                </div>

                <div className="grid items-start gap-4 xl:grid-cols-2">
                    <ListCard
                        title="Awaiting Delivery"
                        viewAllHref={
                            deliveries.awaiting > 0
                                ? PurchaseOrderController.index({
                                      query: { show: 'awaiting' },
                                  })
                                : undefined
                        }
                        emptyText={
                            deliveries.orders.length === 0
                                ? 'No order is awaiting delivery.'
                                : null
                        }
                    >
                        <thead className={headClassName}>
                            <tr>
                                <th className="px-4 py-2">Order #</th>
                                <th className="px-2 py-2">Received</th>
                                <th className="px-4 py-2 text-right">
                                    Actions
                                </th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {deliveries.orders.map((order) => (
                                <tr key={order.id} className="h-13">
                                    <td className="px-4 whitespace-nowrap">
                                        <p className="flex items-center gap-2">
                                            <span className="font-mono font-black text-[#0D6EFD]">
                                                {order.order_number
                                                    ? `#${order.order_number}`
                                                    : 'No Order #'}
                                            </span>
                                            {order.is_late && (
                                                <Pill tone="red">Delayed</Pill>
                                            )}
                                        </p>
                                        <p className="text-xs text-slate-500">
                                            Ordered{' '}
                                            {formatDateOrdered(
                                                order.date_ordered,
                                            )}
                                        </p>
                                    </td>
                                    <td className="px-2 whitespace-nowrap text-slate-500">
                                        <span className="font-black text-slate-900">
                                            {order.quantity_received.toLocaleString(
                                                'en-PH',
                                            )}
                                        </span>{' '}
                                        of {pieces(order.quantity_ordered)}
                                        {order.reminded_at && (
                                            <p
                                                className="text-xs"
                                                title={
                                                    order.remind_again_on
                                                        ? `The next reminder can be sent on ${formatDateOrdered(order.remind_again_on)}.`
                                                        : undefined
                                                }
                                            >
                                                Reminded{' '}
                                                {formatDateOrdered(
                                                    order.reminded_at.slice(
                                                        0,
                                                        10,
                                                    ),
                                                )}
                                            </p>
                                        )}
                                    </td>
                                    <td className="px-4">
                                        <div className="flex justify-end gap-2">
                                            <RemindSpecialist
                                                compact
                                                order={{
                                                    ...order,
                                                    late_days:
                                                        deliveries.late_days,
                                                }}
                                            />
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setViewing(order.id)
                                                }
                                                className={viewButtonClassName}
                                            >
                                                View
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </ListCard>

                    <ListCard
                        title="Products to Reorder"
                        onViewAll={
                            reorder.products.length > 0
                                ? () => setPopup('reorder')
                                : undefined
                        }
                        emptyText={
                            reorder.products.length === 0
                                ? 'No product needs to be reordered.'
                                : null
                        }
                    >
                        <thead className={headClassName}>
                            <tr>
                                <th className="px-4 py-2">Product</th>
                                <th className="px-2 py-2">Status</th>
                                <th className="px-4 py-2 text-right whitespace-nowrap">
                                    Suggested Order
                                </th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {reorder.products
                                .slice(0, ROWS_SHOWN)
                                .map((product) => (
                                    <tr
                                        key={product.product_id}
                                        className="h-13"
                                    >
                                        <td className="w-full max-w-0 px-4">
                                            <p
                                                className="truncate font-black text-slate-900"
                                                title={product.product_name}
                                            >
                                                {product.product_name}
                                            </p>
                                            <p className="text-xs text-slate-500">
                                                {count(
                                                    product.variants_count,
                                                    'variant',
                                                )}{' '}
                                                to reorder
                                            </p>
                                        </td>
                                        <td className="px-2">
                                            <ReorderPill product={product} />
                                        </td>
                                        <td className="px-4 text-right font-black whitespace-nowrap text-slate-900">
                                            {pieces(product.suggested)}
                                        </td>
                                    </tr>
                                ))}
                        </tbody>
                    </ListCard>
                </div>

                <section className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm sm:flex-row sm:items-center">
                    <h2 className="font-black text-slate-900">Collections</h2>
                    <dl className="grid flex-1 gap-3 sm:grid-cols-3 sm:gap-0">
                        {(
                            [
                                ['Today', collections.today],
                                ['This Month', collections.month],
                                ['This School Year', collections.school_year],
                            ] as const
                        ).map(([label, centavos]) => (
                            <div
                                key={label}
                                className="sm:ml-5 sm:border-l sm:border-slate-200 sm:pl-5"
                            >
                                <dt className="text-xs font-bold text-slate-500">
                                    {label}
                                </dt>
                                <dd className="font-black text-slate-900">
                                    {formatPeso(centavos)}
                                </dd>
                            </div>
                        ))}
                    </dl>
                    <Link
                        href={CashierRecordsController.collections()}
                        className={cn(
                            viewButtonClassName,
                            'self-start sm:self-auto',
                        )}
                    >
                        View Report
                    </Link>
                </section>
            </div>

            <PurchaseOrderDetailsDialog
                purchaseOrderId={viewing}
                onClose={() => setViewing(null)}
            />
            {popup === 'reorder' && (
                <ReorderDialog
                    products={reorder.products}
                    onClose={() => setPopup(null)}
                />
            )}
            {popup === 'back_orders' && (
                <BackOrdersDialog
                    backOrders={backOrders}
                    onClose={() => setPopup(null)}
                />
            )}
        </>
    );
}

/** A short list with its View all button; a line of text when empty. */
function ListCard({
    title,
    viewAllHref,
    onViewAll,
    emptyText,
    children,
}: {
    title: string;
    viewAllHref?: NonNullable<InertiaLinkProps['href']>;
    onViewAll?: () => void;
    emptyText: string | null;
    children: ReactNode;
}) {
    return (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex min-h-13 items-center justify-between gap-3 px-4 py-2">
                <h2 className="font-black text-slate-900">{title}</h2>
                {viewAllHref && (
                    <Link
                        href={viewAllHref}
                        className={viewButtonClassName}
                        aria-label={`View all: ${title}`}
                    >
                        View all
                    </Link>
                )}
                {onViewAll && (
                    <button
                        type="button"
                        onClick={onViewAll}
                        className={viewButtonClassName}
                        aria-label={`View all: ${title}`}
                    >
                        View all
                    </button>
                )}
            </div>
            {emptyText ? (
                <p className="border-t border-slate-100 px-4 py-12 text-center text-sm text-slate-500">
                    {emptyText}
                </p>
            ) : (
                <div className="overflow-x-auto">
                    <table className="w-full text-sm">{children}</table>
                </div>
            )}
        </section>
    );
}

const pillClasses = {
    red: 'bg-red-100 text-red-700',
    amber: 'bg-amber-100 text-amber-800',
    blue: 'bg-blue-100 text-blue-700',
};

function Pill({
    tone,
    children,
}: {
    tone: keyof typeof pillClasses;
    children: ReactNode;
}) {
    return (
        <span
            className={cn(
                'inline-flex rounded-full px-2.5 py-0.5 font-sans text-xs font-black whitespace-nowrap',
                pillClasses[tone],
            )}
        >
            {children}
        </span>
    );
}

function ReorderPill({ product }: { product: ReorderProduct }) {
    if (product.awaiting_delivery) {
        return <Pill tone="blue">Awaiting Delivery</Pill>;
    }

    return product.out_of_stock_count > 0 ? (
        <Pill tone="red">
            {product.out_of_stock_count.toLocaleString('en-PH')} out of stock
        </Pill>
    ) : (
        <Pill tone="amber">Reorder now</Pill>
    );
}

/** Every product to reorder, with the pieces to order of each size or color. */
function ReorderDialog({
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
        <Dialog open onOpenChange={(open) => !open && onClose()}>
            <DialogContent className={stockDialogClassName}>
                <StockDialogTop
                    icon={ShoppingCart}
                    label="Dashboard"
                    title="Products to Reorder"
                    subtitle="The suggested order on the eStore, based on the stock left and recent sales."
                />
                <div className="px-6 py-3">
                    <label className="flex h-11 items-center gap-2 rounded-xl border border-slate-200 px-3 text-slate-400 focus-within:border-blue-400 focus-within:ring-2 focus-within:ring-blue-100 sm:w-80">
                        <Search size={18} className="shrink-0" />
                        <input
                            type="search"
                            maxLength={120}
                            value={search}
                            onChange={(event) => setSearch(event.target.value)}
                            placeholder="Search product"
                            aria-label="Search product"
                            className="w-full min-w-0 bg-transparent text-sm font-semibold text-slate-800 outline-none placeholder:font-normal placeholder:text-slate-400"
                        />
                    </label>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto border-t border-slate-100">
                    {shown.length === 0 ? (
                        <p className="px-6 py-12 text-center text-sm text-slate-500">
                            No product to reorder matches &quot;{search.trim()}
                            &quot;.
                        </p>
                    ) : (
                        <table className="w-full text-sm">
                            <thead
                                className={cn(headClassName, 'sticky top-0')}
                            >
                                <tr>
                                    <th className="px-6 py-2.5">Product</th>
                                    <th className="px-4 py-2.5">
                                        Suggested Order per Variant
                                    </th>
                                    <th className="px-4 py-2.5">Status</th>
                                    <th className="px-6 py-2.5 text-right">
                                        Total
                                    </th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {shown.map((product) => (
                                    <tr
                                        key={product.product_id}
                                        className="align-top"
                                    >
                                        <td className="w-52 px-6 py-3 font-black text-slate-900">
                                            {product.product_name}
                                        </td>
                                        <td className="px-4 py-3 text-slate-600">
                                            {product.variants.map(
                                                (variant, index) => (
                                                    <p key={index}>
                                                        {variant.label
                                                            ? `${variant.label}: `
                                                            : ''}
                                                        <span className="font-black text-slate-900">
                                                            {pieces(
                                                                variant.suggested,
                                                            )}
                                                        </span>{' '}
                                                        <span
                                                            className={
                                                                variant.left ===
                                                                0
                                                                    ? 'font-bold text-red-700'
                                                                    : 'text-slate-500'
                                                            }
                                                        >
                                                            (
                                                            {variant.left === 0
                                                                ? 'none left'
                                                                : `${variant.left.toLocaleString('en-PH')} left`}
                                                            )
                                                        </span>
                                                    </p>
                                                ),
                                            )}
                                        </td>
                                        <td className="px-4 py-3">
                                            <ReorderPill product={product} />
                                        </td>
                                        <td className="px-6 py-3 text-right font-black whitespace-nowrap text-slate-900">
                                            {pieces(product.suggested)}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    )}
                </div>
                <StockDialogFooter info={count(shown.length, 'product')}>
                    <DialogClose className={secondaryButtonClassName}>
                        Close
                    </DialogClose>
                </StockDialogFooter>
            </DialogContent>
        </Dialog>
    );
}

/** What buyers ordered that is sold out, waiting for stock. */
function BackOrdersDialog({
    backOrders,
    onClose,
}: {
    backOrders: SchoolAdminOverviewData['back_orders'];
    onClose: () => void;
}) {
    return (
        <Dialog open onOpenChange={(open) => !open && onClose()}>
            <DialogContent className={stockDialogClassName}>
                <StockDialogTop
                    icon={Hourglass}
                    label="Dashboard"
                    title="Back Orders"
                    subtitle="Sold-out items that buyers ordered, waiting for stock to arrive."
                />
                <div className="min-h-0 flex-1 overflow-y-auto">
                    {backOrders.items.length === 0 ? (
                        <p className="px-6 py-12 text-center text-sm text-slate-500">
                            No buyer is waiting for a sold-out item.
                        </p>
                    ) : (
                        <table className="w-full text-sm">
                            <thead
                                className={cn(headClassName, 'sticky top-0')}
                            >
                                <tr>
                                    <th className="px-6 py-2.5">Product</th>
                                    <th className="px-4 py-2.5">Variant</th>
                                    <th className="px-4 py-2.5 text-right">
                                        Buyers
                                    </th>
                                    <th className="px-6 py-2.5 text-right">
                                        Pieces
                                    </th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {backOrders.items.map((item) => (
                                    <tr key={item.variant_id}>
                                        <td className="px-6 py-3 font-black text-slate-900">
                                            {item.product_name}
                                        </td>
                                        <td className="px-4 py-3 text-slate-600">
                                            {item.variant_label ?? '—'}
                                        </td>
                                        <td className="px-4 py-3 text-right text-slate-600">
                                            {item.buyers.toLocaleString(
                                                'en-PH',
                                            )}
                                        </td>
                                        <td className="px-6 py-3 text-right font-black text-slate-900">
                                            {pieces(item.pieces)}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    )}
                </div>
                <StockDialogFooter
                    info={`${pieces(backOrders.pieces)} for ${count(backOrders.buyers, 'buyer')}`}
                >
                    <DialogClose className={secondaryButtonClassName}>
                        Close
                    </DialogClose>
                </StockDialogFooter>
            </DialogContent>
        </Dialog>
    );
}
