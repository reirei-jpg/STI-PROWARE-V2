import { Head, Link, usePage, usePoll } from '@inertiajs/react';
import type { InertiaLinkProps } from '@inertiajs/react';
import {
    ChartLine,
    FileScan,
    Gift,
    PackageCheck,
    Plus,
    Scale,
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
import SchoolAdminOverview from '@/components/school-admin-overview';
import type { SchoolAdminOverviewData } from '@/components/school-admin-overview';
import StockCards from '@/components/stock-cards';
import type { StockCardsData } from '@/components/stock-cards';
import { cn } from '@/lib/utils';
import type { Auth, LockedAccount } from '@/types';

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
 * The staff dashboard. The Specialist's (6 Dec 2026, the user's approved
 * picture): Quick Actions, Today, the Sales graph and the Highlights. The
 * School Admin's monitors the eStore orders (SchoolAdminOverview).
 */
export default function Dashboard({
    today: todayCounts,
    salesGraph,
    overview,
    stockCards,
    lockedAccounts,
}: {
    /** The Specialist's order counts for today; null for the School Admin. */
    today: TodayCounts | null;
    /** The Specialist's sales graph; null for the School Admin. */
    salesGraph: SalesGraphData | null;
    overview: SchoolAdminOverviewData | null;
    /** The Highlights (reorder, best seller, top buyer, preorders); null for the School Admin. */
    stockCards: StockCardsData | null;
    /** For the School Admin: the Specialist's or the cashier's account when locked. */
    lockedAccounts: LockedAccount[];
}) {
    const { auth, menu_counts: counts } = usePage<{
        auth: Auth;
        menu_counts: Record<string, number> | null;
    }>().props;
    const firstName = auth.user.name.split(' ')[0];
    const isSpecialist = todayCounts !== null;

    // The Specialist's dashboard checks every 30 seconds for new orders,
    // sales, the badges and notices (the bell), without reloading the page.
    usePoll(
        30000,
        {
            only: [
                'today',
                'salesGraph',
                'stockCards',
                'menu_counts',
                'notifications',
            ],
        },
        { autoStart: isSpecialist },
    );

    if (todayCounts === null || salesGraph === null || stockCards === null) {
        return overview === null ? null : (
            <SchoolAdminOverview
                firstName={firstName}
                overview={overview}
                lockedAccounts={lockedAccounts}
            />
        );
    }

    const hour = new Date().getHours();
    const greeting =
        hour < 12
            ? 'Good morning'
            : hour < 18
              ? 'Good afternoon'
              : 'Good evening';
    const todayText = new Intl.DateTimeFormat('en-PH', {
        weekday: 'long',
        month: 'short',
        day: 'numeric',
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

    const todayCards: { label: string; value: number; tone: string }[] = [
        {
            label: 'Orders Today',
            value: todayCounts.orders_today,
            tone: 'text-slate-900',
        },
        {
            label: 'Waiting for Payment',
            value: todayCounts.waiting_for_payment,
            tone: 'text-amber-700',
        },
        {
            label: 'Ready for Release',
            value: todayCounts.ready_for_release,
            tone: 'text-slate-900',
        },
    ];

    return (
        <>
            <Head title="Dashboard" />

            <div className="space-y-5">
                <PageHeader
                    title={`${greeting}, ${firstName}`}
                    description={`${todayText} · your shortcuts, today's orders and sales at a glance.`}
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
                            <div
                                key={card.label}
                                className="flex flex-col rounded-2xl border border-slate-200 bg-white px-5 py-3 shadow-sm"
                            >
                                <span className="text-xs font-black tracking-wide text-slate-500 uppercase">
                                    {card.label}
                                </span>
                                <span
                                    className={cn(
                                        'mt-1 text-xl font-black tracking-tight',
                                        card.tone,
                                    )}
                                >
                                    {card.value.toLocaleString('en-PH')}
                                </span>
                            </div>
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
