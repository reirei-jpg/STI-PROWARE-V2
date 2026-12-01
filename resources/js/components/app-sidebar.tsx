import { Link, usePage } from '@inertiajs/react';
import {
    Banknote,
    CalendarClock,
    ChevronDown,
    ClipboardList,
    Clock,
    FileScan,
    Gift,
    LayoutDashboard,
    Package,
    ReceiptText,
    Settings,
    ShoppingBag,
    TrendingUp,
    Truck,
    Wallet,
} from 'lucide-react';
import CashierController from '@/actions/App/Http/Controllers/CashierController';
import CashierRecordsController from '@/actions/App/Http/Controllers/CashierRecordsController';
import DeliveryController from '@/actions/App/Http/Controllers/DeliveryController';
import FreeUniformController from '@/actions/App/Http/Controllers/FreeUniformController';
import ItemLinkController from '@/actions/App/Http/Controllers/ItemLinkController';
import MaintenanceController from '@/actions/App/Http/Controllers/MaintenanceController';
import OrderController from '@/actions/App/Http/Controllers/OrderController';
import PreorderController from '@/actions/App/Http/Controllers/PreorderController';
import ProductController from '@/actions/App/Http/Controllers/ProductController';
import ProductStockController from '@/actions/App/Http/Controllers/ProductStockController';
import PurchaseOrderController from '@/actions/App/Http/Controllers/PurchaseOrderController';
import PurchaseOrderScanController from '@/actions/App/Http/Controllers/PurchaseOrderScanController';
import CancelledReportController from '@/actions/App/Http/Controllers/CancelledReportController';
import ReorderReportController from '@/actions/App/Http/Controllers/ReorderReportController';
import SalesReportController from '@/actions/App/Http/Controllers/SalesReportController';
import StockCorrectionController from '@/actions/App/Http/Controllers/StockCorrectionController';
import StockMovementController from '@/actions/App/Http/Controllers/StockMovementController';
import SidebarBrand from '@/components/sidebar-brand';
import { useCurrentUrl } from '@/hooks/use-current-url';
import { toUrl } from '@/lib/utils';
import { dashboard } from '@/routes';
import type { Auth, NavItem, UserRole } from '@/types';

const workspaceNames: Record<UserRole, string> = {
    specialist: 'Specialist Workspace',
    school_admin: 'School Admin Workspace',
    student: 'Student',
    employee: 'STI Staff',
    cashier: 'Cashier Workspace',
};

/**
 * The name of the signed-in user's workspace, e.g. "Specialist Workspace".
 */
export function useWorkspaceName(): string {
    const { auth } = usePage<{ auth: Auth }>().props;

    return workspaceNames[auth.user.role];
}

function useStaffMenuItems(): NavItem[] {
    const { auth } = usePage<{ auth: Auth }>().props;

    // The cashier takes payments and keeps their records (panel revision, 20 Nov 2026).
    if (auth.user.role === 'cashier') {
        return [
            {
                title: 'Dashboard',
                href: CashierController.index(),
                icon: LayoutDashboard,
            },
            {
                title: 'Record Payment',
                href: CashierController.record(),
                icon: Banknote,
            },
            {
                title: 'Awaiting Payment',
                href: CashierRecordsController.awaiting(),
                icon: Clock,
            },
            {
                title: 'Payment History',
                href: CashierRecordsController.history(),
                icon: ReceiptText,
            },
            {
                title: 'Collections',
                href: CashierRecordsController.collections(),
                icon: Wallet,
            },
        ];
    }

    // Products, with Corrections under it (25 Nov 2026).
    const productsMenu: NavItem = {
        title: 'Products',
        href: ProductController.index(),
        icon: Package,
        // Sub-menu (25 Nov 2026; Add Product and Unlinked Items added 1 Dec).
        children: [
            { title: 'All Products', href: ProductController.index() },
            { title: 'Add Product', href: ProductController.create() },
            { title: 'Unlinked Items', href: ItemLinkController.index() },
        ],
    };

    // Stock In, with everything about the stock under it (1 Dec 2026).
    const stockMenu: NavItem = {
        title: 'Stock In',
        href: DeliveryController.index(),
        icon: Truck,
        children: [
            { title: 'Receive Stock', href: DeliveryController.index() },
            {
                title: 'Stock Adjustments',
                href: StockCorrectionController.index(),
            },
            {
                title: 'Stock Movements',
                href: StockMovementController.index(),
            },
            {
                title: 'Stock History',
                href: ProductStockController.choose(),
            },
        ],
    };

    const items: NavItem[] = [
        { title: 'Dashboard', href: dashboard(), icon: LayoutDashboard },
        {
            title: 'Purchase Orders',
            href: PurchaseOrderController.index(),
            icon: ClipboardList,
        },
    ];

    // The School Admin also manages the products and the stock (panel
    // revision, 24 Nov 2026), and views the cashier's collections.
    if (auth.user.role === 'school_admin') {
        items.push(
            {
                title: 'Scan eStore PO',
                href: PurchaseOrderScanController.create(),
                icon: FileScan,
            },
            stockMenu,
            productsMenu,
            {
                title: 'Payment History',
                href: CashierRecordsController.history(),
                icon: ReceiptText,
            },
            {
                title: 'Collections',
                href: CashierRecordsController.collections(),
                icon: Wallet,
            },
        );
    }

    if (auth.user.role === 'specialist') {
        items.push(
            {
                title: 'Orders',
                href: OrderController.index(),
                icon: ShoppingBag,
            },
            {
                title: 'Scan eStore PO',
                href: PurchaseOrderScanController.create(),
                icon: FileScan,
            },
            stockMenu,
            productsMenu,
            {
                title: 'Preorders',
                href: PreorderController.index(),
                icon: CalendarClock,
            },
            {
                title: 'Free Uniforms',
                href: FreeUniformController.index(),
                icon: Gift,
            },
            {
                title: 'Reports',
                href: SalesReportController.index(),
                icon: TrendingUp,
                // Sub-menu (25 Nov 2026; renamed and split 27 Nov 2026).
                children: [
                    {
                        title: 'Sales Report',
                        href: SalesReportController.index(),
                    },
                    {
                        title: 'Inventory Report',
                        href: SalesReportController.inventory(),
                    },
                    {
                        title: 'Reorder Report',
                        href: ReorderReportController.index(),
                    },
                    {
                        title: 'Cancelled Orders',
                        href: CancelledReportController.index(),
                    },
                ],
            },
            {
                title: 'Maintenance',
                href: MaintenanceController.index(),
                icon: Settings,
            },
        );
    }

    return items;
}

/**
 * The menu links, as in V1: white text on blue, the current page as a
 * white pill. When several links match the current address, the most
 * specific one wins (so "Scan eStore PO" is highlighted on the scan page,
 * not "Purchase Orders").
 */
export function StaffMenu({ onNavigate }: { onNavigate?: () => void }) {
    const items = useStaffMenuItems();
    const { currentUrl } = useCurrentUrl();

    const matches = (path: string): boolean =>
        currentUrl === path || currentUrl.startsWith(`${path}/`);

    // Sub-menu links count too: /products/corrections is more specific than /products.
    const activePath = items
        .flatMap((item) => [item, ...(item.children ?? [])])
        .flatMap((item) =>
            [toUrl(item.href), ...(item.alsoActiveOn ?? [])].map((path) => ({
                path,
                href: toUrl(item.href),
            })),
        )
        .filter(({ path }) => matches(path))
        .sort((a, b) => b.path.length - a.path.length)[0]?.href;

    return (
        <nav className="space-y-1.5">
            {items.map((item) => {
                const Icon = item.icon;
                const children = item.children ?? [];
                const open =
                    children.length > 0 &&
                    [item, ...children].some(
                        (link) => toUrl(link.href) === activePath,
                    );
                const active =
                    children.length === 0 && toUrl(item.href) === activePath;

                return (
                    <div key={item.title}>
                        <Link
                            href={item.href}
                            onClick={onNavigate}
                            aria-expanded={
                                children.length > 0 ? open : undefined
                            }
                            className={`flex items-center gap-4 rounded-xl px-4 py-3 text-sm font-semibold transition ${
                                active
                                    ? 'bg-white text-[#0D6EFD] shadow-sm'
                                    : open
                                      ? 'bg-white/15 text-white'
                                      : 'text-blue-50 hover:bg-white/15 hover:text-white'
                            }`}
                        >
                            {Icon && <Icon size={19} />}
                            <span className="flex-1">{item.title}</span>
                            {children.length > 0 && (
                                <ChevronDown
                                    size={16}
                                    className={`transition ${open ? '' : '-rotate-90 opacity-70'}`}
                                />
                            )}
                        </Link>
                        {open && (
                            <div className="mt-1 ml-6 space-y-1 border-l border-white/25 pl-3">
                                {children.map((child) => {
                                    const childActive =
                                        toUrl(child.href) === activePath;

                                    return (
                                        <Link
                                            key={child.title}
                                            href={child.href}
                                            onClick={onNavigate}
                                            aria-current={
                                                childActive ? 'page' : undefined
                                            }
                                            className={`block rounded-lg px-3 py-2 text-sm font-semibold transition ${
                                                childActive
                                                    ? 'bg-white text-[#0D6EFD] shadow-sm'
                                                    : 'text-blue-50 hover:bg-white/15 hover:text-white'
                                            }`}
                                        >
                                            {child.title}
                                        </Link>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                );
            })}
        </nav>
    );
}

/**
 * The blue sidebar content: logo, menu and footer.
 */
export function StaffSidebarContent({
    onNavigate,
}: {
    onNavigate?: () => void;
}) {
    const workspaceName = useWorkspaceName();

    return (
        <div className="flex h-full flex-col bg-[#0D6EFD] px-5 py-7 text-white">
            <SidebarBrand subtitle={workspaceName} />

            <div className="mt-8 border-t border-white/10" />

            <div className="mt-6">
                <StaffMenu onNavigate={onNavigate} />
            </div>

            <div className="mt-auto pt-10">
                <div className="border-t border-white/10 pt-5">
                    <p className="px-3 text-xs font-medium text-blue-100">
                        STI PROWARE
                    </p>
                    <p className="mt-1 px-3 text-[11px] text-blue-200/70">
                        Version 2.0
                    </p>
                </div>
            </div>
        </div>
    );
}

/**
 * The fixed blue sidebar shown on larger screens.
 */
export function AppSidebar() {
    return (
        <aside className="fixed inset-y-0 left-0 z-30 hidden w-72 overflow-y-auto md:block">
            <StaffSidebarContent />
        </aside>
    );
}
