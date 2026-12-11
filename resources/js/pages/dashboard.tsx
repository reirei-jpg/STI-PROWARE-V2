import { Head, Link, usePage, usePoll } from '@inertiajs/react';
import type { InertiaLinkProps } from '@inertiajs/react';
import {
    ChartLine,
    FileScan,
    Gift,
    Hourglass,
    Package,
    PackageCheck,
    Plus,
    Scale,
    ShoppingBag,
    ShoppingCart,
    Truck,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useState } from 'react';
import DeliveryController from '@/actions/App/Http/Controllers/DeliveryController';
import FreeUniformController from '@/actions/App/Http/Controllers/FreeUniformController';
import OrderController from '@/actions/App/Http/Controllers/OrderController';
import ProductController from '@/actions/App/Http/Controllers/ProductController';
import PurchaseOrderScanController from '@/actions/App/Http/Controllers/PurchaseOrderScanController';
import SalesReportController from '@/actions/App/Http/Controllers/SalesReportController';
import StockCorrectionController from '@/actions/App/Http/Controllers/StockCorrectionController';
import DashboardSalesGraph from '@/components/dashboard-sales-graph';
import type { SalesGraphData } from '@/components/dashboard-sales-graph';
import {
    Cards,
    FigureCard,
    LINE_BUTTON,
    PageTop,
    SOLID_BUTTON,
} from '@/components/new-look';
import Highlights, { StockWindow } from '@/components/stock-cards';
import type { StockCardsData, StockWindowKey } from '@/components/stock-cards';
import { greeting } from '@/lib/dates';
import { cn } from '@/lib/utils';
import type { Auth } from '@/types';

type TodayCounts = {
    orders_today: number;
    waiting_for_payment: number;
    ready_for_release: number;
};

type QuickAction = {
    label: string;
    href: NonNullable<InertiaLinkProps['href']>;
    icon: LucideIcon;
    badge?: number;
    /** The main job of the day: the dark button. */
    main?: boolean;
};

/**
 * The Specialist's dashboard (6 Dec 2026; the new look from the approved
 * picture, 11 Dec 2026): the quick actions in one row, four cards (Reorder
 * now opens its window), the Sales graph and the Highlights. All of it fits
 * 1536x730. The School Admin has their own (school-admin/dashboard).
 */
export default function Dashboard({
    today: todayCounts,
    salesGraph,
    stockCards,
}: {
    /** The order counts for today. */
    today: TodayCounts;
    salesGraph: SalesGraphData;
    /** Reorder now and the Highlights (best seller, top buyer, preorders). */
    stockCards: StockCardsData;
}) {
    const { auth, menu_counts: counts } = usePage<{
        auth: Auth;
        menu_counts: Record<string, number> | null;
    }>().props;
    const [open, setOpen] = useState<StockWindowKey | null>(null);
    const reorder = stockCards.low_stock.count;

    // Checks every 30 seconds for new orders, sales, the badges and notices
    // (the bell), without reloading the page.
    usePoll(30000, {
        only: [
            'today',
            'salesGraph',
            'stockCards',
            'menu_counts',
            'notifications',
        ],
    });

    const actions: QuickAction[] = [
        {
            label: 'Release Orders',
            href: OrderController.index(),
            icon: PackageCheck,
            badge: counts?.orders,
            main: true,
        },
        {
            label: 'Receive Stock',
            href: DeliveryController.index(),
            icon: Truck,
            badge: counts?.stock_in,
        },
        {
            label: 'Scan eStore PO',
            href: PurchaseOrderScanController.create(),
            icon: FileScan,
        },
        { label: 'Add Product', href: ProductController.create(), icon: Plus },
        {
            label: 'Adjust Stock',
            href: StockCorrectionController.index(),
            icon: Scale,
        },
        {
            label: 'Free Uniforms',
            href: FreeUniformController.index(),
            icon: Gift,
        },
        {
            label: 'Reports',
            href: SalesReportController.index(),
            icon: ChartLine,
        },
    ];

    return (
        <>
            <Head title="Dashboard" />

            <div className="space-y-3.5">
                <PageTop
                    title={`${greeting()}, ${auth.user.name.split(' ')[0]}`}
                />

                <nav
                    aria-label="Quick actions"
                    className="grid grid-cols-2 gap-2.5 lg:grid-cols-3 xl:grid-cols-4 min-[93.75rem]:flex"
                >
                    {actions.map((action) => (
                        <QuickActionButton key={action.label} action={action} />
                    ))}
                </nav>

                <Cards>
                    <FigureCard
                        label="Orders today"
                        value={todayCounts.orders_today.toLocaleString('en-PH')}
                        detail={
                            todayCounts.orders_today === 0
                                ? 'no orders placed yet'
                                : 'placed today'
                        }
                        icon={ShoppingBag}
                        testId="card-today"
                    />
                    <FigureCard
                        label="Pending payment"
                        value={todayCounts.waiting_for_payment.toLocaleString(
                            'en-PH',
                        )}
                        detail={
                            todayCounts.waiting_for_payment === 0
                                ? 'no orders to be paid'
                                : 'not paid yet'
                        }
                        icon={Hourglass}
                        testId="card-pending"
                    />
                    <FigureCard
                        label="Ready for release"
                        value={todayCounts.ready_for_release.toLocaleString(
                            'en-PH',
                        )}
                        detail={
                            todayCounts.ready_for_release === 0
                                ? 'no orders to release'
                                : 'paid, not picked up yet'
                        }
                        icon={Package}
                        testId="card-release"
                    />
                    <FigureCard
                        label="Reorder now"
                        value={`${reorder.toLocaleString('en-PH')} ${reorder === 1 ? 'item' : 'items'}`}
                        detail={
                            reorder === 0
                                ? 'all items above the reorder point'
                                : 'at or below the reorder point'
                        }
                        icon={ShoppingCart}
                        testId="card-reorder"
                        onClick={() => setOpen('low_stock')}
                    />
                </Cards>

                <div className="grid gap-3.5 xl:grid-cols-[minmax(0,1fr)_22.5rem]">
                    <DashboardSalesGraph data={salesGraph} />
                    <Highlights data={stockCards} onOpen={setOpen} />
                </div>
            </div>

            <StockWindow
                open={open}
                data={stockCards}
                onClose={() => setOpen(null)}
            />
        </>
    );
}

Dashboard.layout = { newLook: true };

/** One quick action: a wide button to its page, with how many are waiting in yellow. */
function QuickActionButton({ action }: { action: QuickAction }) {
    const Icon = action.icon;

    return (
        <Link
            href={action.href}
            className={cn(
                action.main ? SOLID_BUTTON : LINE_BUTTON,
                // In one row, each as wide as its name needs.
                'h-12 gap-1.5 rounded-xl px-1.5 text-sm sm:gap-2 min-[93.75rem]:flex-auto',
            )}
        >
            <Icon size={17} className="shrink-0" />
            <span className="truncate">{action.label}</span>
            {action.badge !== undefined && action.badge > 0 && (
                <span
                    className="flex h-5.25 min-w-5.25 shrink-0 items-center justify-center rounded-full bg-[#FFD400] px-1 text-xs font-bold text-[#0b1f4d] tabular-nums"
                    aria-label={`${action.badge} waiting`}
                >
                    {action.badge > 99 ? '99+' : action.badge}
                </span>
            )}
        </Link>
    );
}
