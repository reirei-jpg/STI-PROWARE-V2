import { Link, router, usePage } from '@inertiajs/react';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import {
    CalendarClock,
    ChevronDown,
    ChevronsUpDown,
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
    Users,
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
import UserAccountController from '@/actions/App/Http/Controllers/UserAccountController';
import { TOP_BAR_BUTTON } from '@/components/new-look';
import SidebarBrand from '@/components/sidebar-brand';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useCurrentUrl } from '@/hooks/use-current-url';
import { useInitials } from '@/hooks/use-initials';
import { roleLabels } from '@/lib/roles';
import { cn, toUrl } from '@/lib/utils';
import { dashboard, logout } from '@/routes';
import { edit } from '@/routes/profile';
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
 * unlinked items, orders pending payment.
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
    // Record Payment is not in the menu (6 Dec 2026): it opens from the
    // Dashboard's scanner or a Record Payment button, so it sits under Dashboard.
    if (auth.user.role === 'cashier') {
        return [
            {
                title: 'Overview',
                items: [
                    {
                        title: 'Dashboard',
                        href: CashierController.index(),
                        icon: LayoutDashboard,
                        pages: [
                            {
                                path: CashierController.record().url,
                                title: 'Record Payment',
                            },
                        ],
                    },
                ],
            },
            {
                title: 'Payments',
                items: [
                    {
                        title: 'Pending Payment',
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
                        title: 'Collection Report',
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
                        title: 'Collection Report',
                        href: CashierRecordsController.collections(),
                        icon: Wallet,
                    },
                ],
            },
            {
                title: 'System',
                items: [
                    {
                        title: 'User Accounts',
                        href: UserAccountController.index(),
                        icon: Users,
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

/** A link of the new look's navy menu, and the page that is open (yellow). */
const NAVY_LINK =
    'flex items-center rounded-lg text-[#dbe6fb] transition outline-none hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-white/60';
const NAVY_LINK_ON =
    'bg-[#FFD400] font-semibold text-[#0b1f4d] hover:bg-[#FFD400] hover:text-[#0b1f4d]';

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
function Badge({
    count,
    onWhite,
    newLook,
}: {
    count?: number;
    onWhite: boolean;
    newLook: boolean;
}) {
    if (!count) {
        return null;
    }

    return (
        <span
            className={cn(
                'inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1.5 text-[11px] font-black',
                newLook
                    ? onWhite
                        ? 'bg-[#0b1f4d] font-semibold text-white'
                        : 'bg-white font-semibold text-[#0b1f4d]'
                    : onWhite
                      ? 'bg-[#0D6EFD] text-white'
                      : 'bg-white text-[#0D6EFD]',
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
/**
 * The address of the menu link for the current page: the most specific one
 * that matches (sub-menu links count too: /products/corrections is more
 * specific than /products).
 */
function activeHref(
    sections: NavSection[],
    currentUrl: string,
): string | undefined {
    const matches = (path: string): boolean =>
        currentUrl === path || currentUrl.startsWith(`${path}/`);

    return sections
        .flatMap((section) => section.items)
        .flatMap((item) => [item, ...(item.children ?? [])])
        .flatMap((item) =>
            [toUrl(item.href), ...(item.alsoActiveOn ?? [])].map((path) => ({
                path,
                href: toUrl(item.href),
            })),
        )
        .filter(({ path }) => matches(path))
        .sort((a, b) => b.path.length - a.path.length)[0]?.href;
}

/**
 * Where the current page is in the menu, for the top bar (1 Dec 2026),
 * e.g. ["Inventory", "Stock In", "Stock Movements"]; empty when it is not
 * in the menu.
 */
export function useMenuTrail(): string[] {
    const sections = useStaffMenuSections();
    const { currentUrl } = useCurrentUrl();
    const active = activeHref(sections, currentUrl);

    for (const section of sections) {
        for (const item of section.items) {
            const child = (item.children ?? []).find(
                (link) => toUrl(link.href) === active,
            );

            if (child) {
                return [section.title, item.title, child.title];
            }

            if (!item.children?.length && toUrl(item.href) === active) {
                const page = item.pages?.find(
                    (opened) => opened.path === currentUrl,
                );

                return page
                    ? [section.title, item.title, page.title]
                    : [section.title, item.title];
            }
        }
    }

    return [];
}

export function StaffMenu({
    onNavigate,
    newLook = false,
}: {
    onNavigate?: () => void;
    newLook?: boolean;
}) {
    const sections = useStaffMenuSections();
    const { currentUrl } = useCurrentUrl();
    const items = sections.flatMap((section) => section.items);
    const activePath = activeHref(sections, currentUrl);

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

    // Without groups (e.g. the cashier's menu) no row has an arrow.
    const hasGroups = items.some((item) => (item.children ?? []).length > 0);

    const toggle = (title: string) =>
        setOpenGroups((groups) =>
            groups.includes(title)
                ? groups.filter((group) => group !== title)
                : [...groups, title],
        );

    return (
        <nav className={newLook ? 'space-y-5' : 'space-y-4'}>
            {sections.map((section) => (
                <div key={section.title}>
                    <p
                        className={
                            newLook
                                ? 'mb-2 px-2 text-xs font-medium text-[#9fb3df]'
                                : 'mb-1 px-3 text-[11px] font-black tracking-[0.14em] text-blue-100/70 uppercase'
                        }
                    >
                        {section.title}
                    </p>
                    <div className={newLook ? 'space-y-0.5' : 'space-y-1'}>
                        {section.items.map((item) => {
                            const Icon = item.icon;
                            const children = item.children ?? [];
                            const isGroup = children.length > 0;
                            const open =
                                isGroup && openGroups.includes(item.title);
                            const holdsCurrent = item.title === currentGroup;
                            const active =
                                !isGroup && toUrl(item.href) === activePath;
                            const rowClasses = newLook
                                ? cn(
                                      NAVY_LINK,
                                      'h-8.5 w-full gap-2.5 px-2.25 text-left text-sm',
                                      active
                                          ? NAVY_LINK_ON
                                          : holdsCurrent &&
                                                'font-semibold text-white',
                                  )
                                : cn(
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
                                        <Icon
                                            size={newLook ? 16 : 18}
                                            className="shrink-0"
                                        />
                                    )}
                                    <span className="flex-1 truncate">
                                        {item.title}
                                    </span>
                                    {/* The group's badge hides while its list (with its own) is open. */}
                                    {!open && (
                                        <Badge
                                            count={item.badge}
                                            onWhite={active}
                                            newLook={newLook}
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
                                        (!newLook || hasGroups) && (
                                            <span
                                                aria-hidden="true"
                                                className="w-4 shrink-0"
                                            />
                                        )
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
                                        <div
                                            className={cn(
                                                'mt-1 space-y-0.5 border-l',
                                                newLook
                                                    ? 'ml-4 border-white/20 pl-2.5'
                                                    : 'ml-5 border-white/25 pl-3',
                                            )}
                                        >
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
                                                        className={
                                                            newLook
                                                                ? cn(
                                                                      NAVY_LINK,
                                                                      'h-8 gap-2 px-2 text-[13.5px]',
                                                                      childActive &&
                                                                          NAVY_LINK_ON,
                                                                  )
                                                                : cn(
                                                                      'flex items-center gap-3 rounded-lg px-3 py-1.5 text-[13px] font-semibold transition',
                                                                      childActive
                                                                          ? 'bg-white text-[#0D6EFD] shadow-sm'
                                                                          : 'text-blue-50/90 hover:bg-white/10 hover:text-white',
                                                                  )
                                                        }
                                                    >
                                                        <span className="flex-1 truncate">
                                                            {child.title}
                                                        </span>
                                                        <Badge
                                                            count={child.badge}
                                                            onWhite={
                                                                childActive
                                                            }
                                                            newLook={newLook}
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

/**
 * The signed-in user at the bottom of the sidebar, the only place the name
 * shows (1 Dec 2026): clicking it opens Settings and Log out.
 */
function SidebarProfile() {
    const { auth } = usePage<{ auth: Auth }>().props;
    const getInitials = useInitials();

    return (
        <AccountMenu side="top" align="start">
            <button
                type="button"
                className="flex w-full items-center gap-3 rounded-2xl bg-white/10 px-3 py-2.5 text-left transition outline-none hover:bg-white/15 focus-visible:ring-2 focus-visible:ring-white/60"
                data-test="account-menu-button"
            >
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
                <ChevronsUpDown size={16} className="shrink-0 text-blue-100" />
            </button>
        </AccountMenu>
    );
}

/** The signed-in user on the new look's navy top bar: the initials and the name; opens Settings and Log out. */
export function AccountButton() {
    const { auth } = usePage<{ auth: Auth }>().props;
    const getInitials = useInitials();

    return (
        <AccountMenu side="bottom" align="end">
            <button
                type="button"
                title={auth.user.name}
                aria-label={`${auth.user.name}: Settings and Log out`}
                className={cn(
                    TOP_BAR_BUTTON,
                    'flex gap-2.25 px-1.25 text-[15px] font-semibold sm:pr-3',
                )}
                data-test="account-menu-button"
            >
                <span className="flex size-7.5 shrink-0 items-center justify-center rounded-full bg-[#FFD400] text-xs font-bold text-[#0b1f4d]">
                    {getInitials(auth.user.name)}
                </span>
                <span className="hidden max-w-44 truncate sm:inline">
                    {auth.user.name}
                </span>
                <ChevronDown size={16} className="hidden shrink-0 sm:block" />
            </button>
        </AccountMenu>
    );
}

/** The menu behind the signed-in user: the name and email, Settings, Log out. */
function AccountMenu({
    side,
    align,
    children,
}: {
    side: 'top' | 'bottom';
    align: 'start' | 'end';
    /** The button that opens it. */
    children: ReactNode;
}) {
    const { auth } = usePage<{ auth: Auth }>().props;

    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>

            <DropdownMenuContent
                side={side}
                align={align}
                className="w-64 overflow-hidden rounded-2xl border-slate-200 p-0 shadow-xl shadow-slate-900/10"
            >
                <div className="border-b border-slate-100 px-4 py-3">
                    <p className="truncate text-sm font-black text-slate-900">
                        {auth.user.name}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-slate-500">
                        {auth.user.email}
                    </p>
                </div>
                <div className="p-2">
                    <DropdownMenuItem asChild>
                        <Link
                            href={edit()}
                            className="flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-slate-700 focus:bg-blue-50 focus:text-blue-700"
                        >
                            <Settings size={17} />
                            Settings
                        </Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild>
                        <Link
                            href={logout()}
                            as="button"
                            onClick={() => router.flushAll()}
                            className="flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-red-600 focus:bg-red-50 focus:text-red-600"
                            data-test="logout-button"
                        >
                            <LogOut size={17} />
                            Log out
                        </Link>
                    </DropdownMenuItem>
                </div>
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

/**
 * The blue sidebar content: logo, the grouped menu (scrolls when long) and
 * the signed-in user at the bottom. In the new look (11 Dec 2026): dark navy,
 * and the user is on the top bar (AccountButton).
 */
export function StaffSidebarContent({
    onNavigate,
    newLook = false,
}: {
    onNavigate?: () => void;
    newLook?: boolean;
}) {
    const workspaceName = useWorkspaceName();

    if (newLook) {
        return (
            <div className="flex h-full flex-col gap-6 bg-[#0b1f4d] px-4 py-5.5 text-white">
                <SidebarBrand subtitle={workspaceName} newLook />
                <div className="min-h-0 flex-1 [scrollbar-width:thin] [scrollbar-color:rgb(255_255_255/0.28)_transparent] overflow-y-auto">
                    <StaffMenu onNavigate={onNavigate} newLook />
                </div>
            </div>
        );
    }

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
 * The fixed sidebar shown on larger screens: blue, or dark navy for the pages
 * in the new look.
 */
export function AppSidebar({ newLook = false }: { newLook?: boolean }) {
    return (
        <aside
            className={cn(
                'fixed inset-y-0 left-0 z-30 hidden md:block',
                newLook ? 'w-64' : 'w-72',
            )}
        >
            <StaffSidebarContent newLook={newLook} />
        </aside>
    );
}
