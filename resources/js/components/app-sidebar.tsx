import { Link, router, usePage } from '@inertiajs/react';
import { useEffect, useState } from 'react';
import {
    Banknote,
    CalendarClock,
    ChevronDown,
    ClipboardList,
    Clock,
    FileScan,
    Gift,
    LayoutDashboard,
    LogOut,
    Package,
    ReceiptText,
    Settings,
    ShoppingBag,
    TrendingUp,
    Truck,
    Wallet,
} from 'lucide-react';
import CancelledReportController from '@/actions/App/Http/Controllers/CancelledReportController';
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
import ReorderReportController from '@/actions/App/Http/Controllers/ReorderReportController';
import SalesReportController from '@/actions/App/Http/Controllers/SalesReportController';
import StockCorrectionController from '@/actions/App/Http/Controllers/StockCorrectionController';
import StockMovementController from '@/actions/App/Http/Controllers/StockMovementController';
import { roleLabels } from '@/components/account-menu';
import SidebarBrand from '@/components/sidebar-brand';
import { useCurrentUrl } from '@/hooks/use-current-url';
import { useInitials } from '@/hooks/use-initials';
import { cn, toUrl } from '@/lib/utils';
import { dashboard, logout } from '@/routes';
import type { Auth, NavItem, NavSection, UserRole } from '@/types';

const workspaceNames: Record<UserRole, string> = {
    specialist: 'Specialist Workspace',
    school_admin: 'School Admin Workspace',
    student: 'Student',
    employee: 'STI Staff',
    cashier: 'Cashier Workspace',
};

/** The sidebar badges: what needs doing (HandleInertiaRequests::menuCounts). */
type MenuCounts = {
    orders?: number;
    stock_in?: number;
    products?: number;
    awaiting_payment?: number;
};

/**
 * The name of the signed-in user's workspace, e.g. "Specialist Workspace".
 */
export function useWorkspaceName(): string {
    const { auth } = usePage<{ auth: Auth }>().props;

    return workspaceNames[auth.user.role];
}

/**
 * The staff menu in groups under small titles (1 Dec 2026), with a badge
 * on what needs doing: paid orders to release, delayed deliveries,
 * unlinked items, orders awaiting payment.
 */
function useStaffMenuSections(): NavSection[] {
    const { auth, menu_counts: counts } = usePage<{
        auth: Auth;
        menu_counts: MenuCounts | null;
    }>().props;

    const dashboardItem: NavItem = {
        title: 'Dashboard',
        href: dashboard(),
        icon: LayoutDashboard,
    };

    // The cashier takes payments and keeps their records (panel revision, 20 Nov 2026).
    if (auth.user.role === 'cashier') {
        return [
            {
                title: 'Overview',
                items: [
                    {
                        title: 'Dashboard',
                        href: CashierController.index(),
                        icon: LayoutDashboard,
                    },
                ],
            },
            {
                title: 'Payments',
                items: [
                    {
                        title: 'Record Payment',
                        href: CashierController.record(),
                        icon: Banknote,
                    },
                    {
                        title: 'Awaiting Payment',
                        href: CashierRecordsController.awaiting(),
                        icon: Clock,
                        badge: counts?.awaiting_payment,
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
                ],
            },
        ];
    }

    const inventory: NavItem[] = [
        {
            title: 'Purchase Orders',
            href: PurchaseOrderController.index(),
            icon: ClipboardList,
        },
        {
            title: 'Scan eStore PO',
            href: PurchaseOrderScanController.create(),
            icon: FileScan,
        },
        {
            title: 'Stock In',
            href: DeliveryController.index(),
            icon: Truck,
            badge: counts?.stock_in,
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
        },
        {
            title: 'Products',
            href: ProductController.index(),
            icon: Package,
            badge: counts?.products,
            children: [
                { title: 'All Products', href: ProductController.index() },
                { title: 'Add Product', href: ProductController.create() },
                {
                    title: 'Unlinked Items',
                    href: ItemLinkController.index(),
                    badge: counts?.products,
                },
            ],
        },
    ];

    // The School Admin also manages the products and the stock (panel
    // revision, 24 Nov 2026), and views the cashier's collections.
    if (auth.user.role === 'school_admin') {
        return [
            { title: 'Overview', items: [dashboardItem] },
            { title: 'Inventory', items: inventory },
            {
                title: 'Payments',
                items: [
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
                ],
            },
        ];
    }

    return [
        { title: 'Overview', items: [dashboardItem] },
        {
            title: 'Sales',
            items: [
                {
                    title: 'Orders',
                    href: OrderController.index(),
                    icon: ShoppingBag,
                    badge: counts?.orders,
                },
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
            ],
        },
        { title: 'Inventory', items: inventory },
        {
            title: 'Insights',
            items: [
                {
                    title: 'Reports',
                    href: SalesReportController.index(),
                    icon: TrendingUp,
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
            ],
        },
        {
            title: 'System',
            items: [
                {
                    title: 'Maintenance',
                    href: MaintenanceController.index(),
                    icon: Settings,
                },
            ],
        },
    ];
}

const OPEN_GROUPS_KEY = 'proware.sidebar.open-groups';

/** The sidebar groups left open, as this browser remembers them. */
function readOpenGroups(): string[] {
    try {
        const saved: unknown = JSON.parse(
            window.localStorage.getItem(OPEN_GROUPS_KEY) ?? '[]',
        );

        return Array.isArray(saved)
            ? saved.filter(
                  (title): title is string => typeof title === 'string',
              )
            : [];
    } catch {
        return [];
    }
}

function saveOpenGroups(groups: string[]): void {
    try {
        window.localStorage.setItem(OPEN_GROUPS_KEY, JSON.stringify(groups));
    } catch {
        // Not remembered (e.g. a private window); the sidebar still works.
    }
}

/** A small count of what needs doing; nothing when 0. */
function Badge({ count, onWhite }: { count?: number; onWhite: boolean }) {
    if (!count) {
        return null;
    }

    return (
        <span
            className={cn(
                'inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1.5 text-[11px] font-black',
                onWhite ? 'bg-[#0D6EFD] text-white' : 'bg-white text-[#0D6EFD]',
            )}
        >
            {count > 99 ? '99+' : count}
        </span>
    );
}

/**
 * The menu links in groups, white text on blue (V1's colors): the current
 * page as a white pill. When several links match the current address, the
 * most specific one wins (so "Scan eStore PO" is highlighted on the scan
 * page, not "Purchase Orders").
 */
export function StaffMenu({ onNavigate }: { onNavigate?: () => void }) {
    const sections = useStaffMenuSections();
    const { currentUrl } = useCurrentUrl();
    const items = sections.flatMap((section) => section.items);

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

    // The group holding the current page.
    const currentGroup = items.find((item) =>
        (item.children ?? []).some((child) => toUrl(child.href) === activePath),
    )?.title;

    // Groups opened or closed by a click (1 Dec 2026): several can be open,
    // and they stay so from page to page (remembered by this browser).
    const [openGroups, setOpenGroups] = useState<string[]>(() => {
        const saved = readOpenGroups();

        return currentGroup && !saved.includes(currentGroup)
            ? [...saved, currentGroup]
            : saved;
    });

    // Going to a page of a closed group (e.g. from the Dashboard) opens it.
    useEffect(() => {
        if (currentGroup) {
            setOpenGroups((groups) =>
                groups.includes(currentGroup)
                    ? groups
                    : [...groups, currentGroup],
            );
        }
    }, [currentGroup]);

    useEffect(() => saveOpenGroups(openGroups), [openGroups]);

    const toggle = (title: string) =>
        setOpenGroups((groups) =>
            groups.includes(title)
                ? groups.filter((group) => group !== title)
                : [...groups, title],
        );

    return (
        <nav className="space-y-4">
            {sections.map((section) => (
                <div key={section.title}>
                    <p className="mb-1 px-3 text-[11px] font-black tracking-[0.14em] text-blue-100/70 uppercase">
                        {section.title}
                    </p>
                    <div className="space-y-1">
                        {section.items.map((item) => {
                            const Icon = item.icon;
                            const children = item.children ?? [];
                            const isGroup = children.length > 0;
                            const open =
                                isGroup && openGroups.includes(item.title);
                            const holdsCurrent = item.title === currentGroup;
                            const active =
                                !isGroup && toUrl(item.href) === activePath;
                            const rowClasses = cn(
                                'flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm font-semibold transition',
                                active
                                    ? 'bg-white text-[#0D6EFD] shadow-sm'
                                    : holdsCurrent
                                      ? 'bg-white/15 text-white'
                                      : 'text-blue-50 hover:bg-white/10 hover:text-white',
                            );
                            const row = (
                                <>
                                    {Icon && (
                                        <Icon size={18} className="shrink-0" />
                                    )}
                                    <span className="flex-1 truncate">
                                        {item.title}
                                    </span>
                                    {/* The group's badge hides while its list (with its own) is open. */}
                                    {!open && (
                                        <Badge
                                            count={item.badge}
                                            onWhite={active}
                                        />
                                    )}
                                    {/* Every row keeps the arrow's space, so the badges line up. */}
                                    {isGroup ? (
                                        <ChevronDown
                                            size={16}
                                            className={cn(
                                                'shrink-0 transition',
                                                !open &&
                                                    '-rotate-90 opacity-70',
                                            )}
                                        />
                                    ) : (
                                        <span
                                            aria-hidden="true"
                                            className="w-4 shrink-0"
                                        />
                                    )}
                                </>
                            );

                            return (
                                <div key={item.title}>
                                    {/* A group opens or closes its list on a click; it does not change the page. */}
                                    {isGroup ? (
                                        <button
                                            type="button"
                                            onClick={() => toggle(item.title)}
                                            aria-expanded={open}
                                            className={rowClasses}
                                        >
                                            {row}
                                        </button>
                                    ) : (
                                        <Link
                                            href={item.href}
                                            onClick={onNavigate}
                                            aria-current={
                                                active ? 'page' : undefined
                                            }
                                            className={rowClasses}
                                        >
                                            {row}
                                        </Link>
                                    )}
                                    {open && (
                                        <div className="mt-1 ml-5 space-y-0.5 border-l border-white/25 pl-3">
                                            {children.map((child) => {
                                                const childActive =
                                                    toUrl(child.href) ===
                                                    activePath;

                                                return (
                                                    <Link
                                                        key={child.title}
                                                        href={child.href}
                                                        onClick={onNavigate}
                                                        aria-current={
                                                            childActive
                                                                ? 'page'
                                                                : undefined
                                                        }
                                                        className={cn(
                                                            'flex items-center gap-3 rounded-lg px-3 py-1.5 text-[13px] font-semibold transition',
                                                            childActive
                                                                ? 'bg-white text-[#0D6EFD] shadow-sm'
                                                                : 'text-blue-50/90 hover:bg-white/10 hover:text-white',
                                                        )}
                                                    >
                                                        <span className="flex-1 truncate">
                                                            {child.title}
                                                        </span>
                                                        <Badge
                                                            count={child.badge}
                                                            onWhite={
                                                                childActive
                                                            }
                                                        />
                                                        {/* Same space as the arrow above, so the badges line up. */}
                                                        <span
                                                            aria-hidden="true"
                                                            className="w-4 shrink-0"
                                                        />
                                                    </Link>
                                                );
                                            })}
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                </div>
            ))}
        </nav>
    );
}

/** The signed-in user at the bottom of the sidebar, with Log out. */
function SidebarProfile() {
    const { auth } = usePage<{ auth: Auth }>().props;
    const getInitials = useInitials();

    return (
        <div className="flex items-center gap-3 rounded-2xl bg-white/10 px-3 py-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-xs font-black text-[#0D6EFD]">
                {getInitials(auth.user.name)}
            </span>
            <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-bold text-white">
                    {auth.user.name}
                </span>
                <span className="block truncate text-xs text-blue-100">
                    {roleLabels[auth.user.role]}
                </span>
            </span>
            <Link
                href={logout()}
                as="button"
                onClick={() => router.flushAll()}
                aria-label="Log out"
                title="Log out"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-blue-100 transition hover:bg-white/15 hover:text-white"
            >
                <LogOut size={17} />
            </Link>
        </div>
    );
}

/**
 * The blue sidebar content: logo, the grouped menu (scrolls when long) and
 * the signed-in user at the bottom.
 */
export function StaffSidebarContent({
    onNavigate,
}: {
    onNavigate?: () => void;
}) {
    const workspaceName = useWorkspaceName();

    return (
        <div className="flex h-full flex-col bg-[#0D6EFD] px-4 py-5 text-white">
            <div className="px-1">
                <SidebarBrand subtitle={workspaceName} />
            </div>

            <div className="mt-5 border-t border-white/10" />

            <div className="mt-4 min-h-0 flex-1 overflow-y-auto pr-1">
                <StaffMenu onNavigate={onNavigate} />
            </div>

            <div className="mt-4 border-t border-white/10 pt-4">
                <SidebarProfile />
            </div>
        </div>
    );
}

/**
 * The fixed blue sidebar shown on larger screens.
 */
export function AppSidebar() {
    return (
        <aside className="fixed inset-y-0 left-0 z-30 hidden w-72 md:block">
            <StaffSidebarContent />
        </aside>
    );
}
