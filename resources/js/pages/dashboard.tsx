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
    Truck,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import DeliveryController from '@/actions/App/Http/Controllers/DeliveryController';
import FreeUniformController from '@/actions/App/Http/Controllers/FreeUniformController';
import OrderController from '@/actions/App/Http/Controllers/OrderController';
import ProductController from '@/actions/App/Http/Controllers/ProductController';
import PurchaseOrderScanController from '@/actions/App/Http/Controllers/PurchaseOrderScanController';
import SalesReportController from '@/actions/App/Http/Controllers/SalesReportController';
import StockCorrectionController from '@/actions/App/Http/Controllers/StockCorrectionController';
import DashboardSalesGraph from '@/components/dashboard-sales-graph';
import type { SalesGraphData } from '@/components/dashboard-sales-graph';
import PageHeader from '@/components/page-header';
import StatusCard from '@/components/status-card';
import type { StatusCardTone } from '@/components/status-card';
import StockCards from '@/components/stock-cards';
import type { StockCardsData } from '@/components/stock-cards';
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
    /** The main job of the day: a blue tile. */
    main?: boolean;
};

/**
 * The Specialist's dashboard (6 Dec 2026, the user's approved picture):
 * Quick Actions, Today, the Sales graph and the Highlights. The School Admin
 * has their own (school-admin/dashboard).
 */
export default function Dashboard({
    today: todayCounts,
    salesGraph,
    stockCards,
}: {
    /** The order counts for today. */
    today: TodayCounts;
    salesGraph: SalesGraphData;
    /** The Highlights (reorder, best seller, top buyer, preorders). */
    stockCards: StockCardsData;
}) {
    const { auth, menu_counts: counts } = usePage<{
        auth: Auth;
        menu_counts: Record<string, number> | null;
    }>().props;
    const firstName = auth.user.name.split(' ')[0];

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

    const todayText = new Intl.DateTimeFormat('en-PH', {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
        year: 'numeric',
    }).format(new Date());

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

    const todayCards: {
        label: string;
        value: number;
        icon: LucideIcon;
        tone: StatusCardTone;
    }[] = [
        {
            label: 'Orders Today',
            value: todayCounts.orders_today,
            icon: ShoppingBag,
            tone: 'slate',
        },
        {
            label: 'Pending Payment',
            value: todayCounts.waiting_for_payment,
            icon: Hourglass,
            tone: 'amber',
        },
        {
            label: 'Ready for Release',
            value: todayCounts.ready_for_release,
            icon: Package,
            tone: 'blue',
        },
    ];

    return (
        <>
            <Head title="Dashboard" />

            <div className="space-y-5">
                <PageHeader
                    title={`${greeting()}, ${firstName}`}
                    description={`${todayText} · Orders, sales and stock`}
                />

                <section className="space-y-2.5">
                    <h2 className="text-sm font-black tracking-wide text-slate-700 uppercase">
                        Quick Actions
                    </h2>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
                        {actions.map((action) => (
                            <QuickActionTile
                                key={action.label}
                                action={action}
                            />
                        ))}
                    </div>
                </section>

                <section className="space-y-2.5">
                    <h2 className="text-sm font-black tracking-wide text-slate-700 uppercase">
                        Today
                    </h2>
                    <div className="grid gap-4 sm:grid-cols-3">
                        {todayCards.map((card) => (
                            <StatusCard
                                key={card.label}
                                label={card.label}
                                value={card.value.toLocaleString('en-PH')}
                                icon={card.icon}
                                tone={card.tone}
                            />
                        ))}
                    </div>
                </section>

                <div className="grid gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
                    <DashboardSalesGraph data={salesGraph} />
                    <StockCards data={stockCards} />
                </div>
            </div>
        </>
    );
}

/** A Quick Actions tile: a big link with an icon, and a red count when there is work. */
function QuickActionTile({ action }: { action: QuickAction }) {
    const Icon = action.icon;

    return (
        <Link
            href={action.href}
            className={cn(
                'relative flex flex-col items-center gap-1.5 rounded-2xl border px-2 py-3 text-center text-sm font-black shadow-sm transition hover:-translate-y-0.5 hover:shadow-md',
                action.main
                    ? 'border-[#0D6EFD] bg-[#0D6EFD] text-white hover:bg-blue-700'
                    : 'border-slate-200 bg-white text-slate-900 hover:border-blue-200',
            )}
        >
            {action.badge !== undefined && action.badge > 0 && (
                <span
                    className="absolute top-2 right-2.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1.5 text-[11px] font-black text-white"
                    aria-label={`${action.badge} waiting`}
                >
                    {action.badge > 99 ? '99+' : action.badge}
                </span>
            )}
            <span
                className={cn(
                    'flex size-10 items-center justify-center rounded-xl',
                    action.main
                        ? 'bg-white/20 text-white'
                        : 'bg-blue-50 text-[#0D6EFD]',
                )}
            >
                <Icon size={21} />
            </span>
            {action.label}
        </Link>
    );
}
