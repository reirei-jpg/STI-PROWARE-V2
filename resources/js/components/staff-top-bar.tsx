import { CalendarDays, ChevronRight, Menu, PanelLeft } from 'lucide-react';
import { Fragment, useState } from 'react';
import {
    AccountButton,
    StaffSidebarContent,
    useMenuTrail,
    useWorkspaceName,
} from '@/components/app-sidebar';
import { TOP_BAR_BUTTON } from '@/components/new-look';
import NotificationBell from '@/components/notification-bell';
import {
    Sheet,
    SheetContent,
    SheetDescription,
    SheetTitle,
} from '@/components/ui/sheet';
import { cn } from '@/lib/utils';

/**
 * The white bar across the top (redone 1 Dec 2026): where the page is in
 * the menu on the left (e.g. Inventory › Stock In › Stock Movements), today's
 * date and the notifications on the right. The user's name and account menu
 * are at the bottom of the sidebar. On small screens it also opens the menu.
 * In the new look (11 Dec 2026) it is navy like the menu, above the page's
 * white box: its first button hides or shows the menu, and the user's
 * button on the right opens Settings and Log out.
 */
export default function StaffTopBar({
    newLook = false,
    pageName,
    menuHidden = false,
    onToggleMenu,
}: {
    newLook?: boolean;
    /** The name of a page that is not in the menu, e.g. Edit Product. */
    pageName?: string;
    menuHidden?: boolean;
    onToggleMenu?: () => void;
}) {
    const workspaceName = useWorkspaceName();
    const trail = useMenuTrail();
    const [menuOpen, setMenuOpen] = useState(false);
    const today = new Intl.DateTimeFormat('en-PH', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        year: 'numeric',
    }).format(new Date());
    // A page not in the menu (e.g. Settings) shows its own name, or the
    // workspace's; one opened from a menu page (Edit Product) takes its place.
    const shown =
        trail.length === 0
            ? [pageName ?? workspaceName]
            : pageName
              ? [...trail.slice(0, -1), pageName]
              : trail;

    const menu = (
        <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
            <SheetContent
                side="left"
                className="w-72 border-none p-0 [&>button]:text-white"
            >
                <SheetTitle className="sr-only">Menu</SheetTitle>
                <SheetDescription className="sr-only">
                    Go to another page
                </SheetDescription>
                <StaffSidebarContent
                    newLook={newLook}
                    onNavigate={() => setMenuOpen(false)}
                />
            </SheetContent>
        </Sheet>
    );

    if (newLook) {
        return (
            <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 bg-[#0b1f4d] px-3 text-white md:px-1.5 md:pb-2">
                <div className="flex min-w-0 items-center gap-3.5">
                    <button
                        type="button"
                        onClick={() => setMenuOpen(true)}
                        className={cn(TOP_BAR_BUTTON, 'flex w-10.5 md:hidden')}
                        aria-label="Open menu"
                    >
                        <Menu size={22} />
                    </button>
                    <button
                        type="button"
                        onClick={onToggleMenu}
                        className={cn(TOP_BAR_BUTTON, 'hidden w-10.5 md:flex')}
                        aria-label={
                            menuHidden ? 'Show the menu' : 'Hide the menu'
                        }
                        title={menuHidden ? 'Show the menu' : 'Hide the menu'}
                        data-test="toggle-menu"
                    >
                        <PanelLeft size={21} />
                    </button>
                    <nav
                        aria-label="You are here"
                        className="flex min-w-0 items-center gap-2 text-base font-medium"
                    >
                        {shown.map((part, index) => {
                            const last = index === shown.length - 1;

                            return (
                                <Fragment key={`${part}-${index}`}>
                                    {index > 0 && (
                                        <ChevronRight
                                            size={17}
                                            className="hidden shrink-0 text-[#b9c9ee] lg:block"
                                        />
                                    )}
                                    <span
                                        aria-current={last ? 'page' : undefined}
                                        className={
                                            last
                                                ? 'truncate text-[19px] font-bold'
                                                : 'hidden shrink-0 text-[#b9c9ee] lg:inline'
                                        }
                                    >
                                        {part}
                                    </span>
                                </Fragment>
                            );
                        })}
                    </nav>
                </div>

                <div className="flex shrink-0 items-center gap-3">
                    <span className="mr-1 hidden items-center gap-2 text-[15px] font-medium xl:flex">
                        <CalendarDays size={17} />
                        {today}
                    </span>
                    <NotificationBell onNavy />
                    <AccountButton />
                </div>

                {menu}
            </header>
        );
    }

    return (
        <header className="fixed top-0 right-0 left-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white/90 px-4 backdrop-blur md:left-72 md:px-8">
            <div className="flex min-w-0 items-center gap-3">
                <button
                    type="button"
                    onClick={() => setMenuOpen(true)}
                    className="rounded-xl p-2 text-slate-600 transition hover:bg-slate-100 md:hidden"
                    aria-label="Open menu"
                >
                    <Menu size={22} />
                </button>

                <nav
                    aria-label="You are here"
                    className="flex min-w-0 items-center gap-1.5 text-sm"
                >
                    {shown.map((part, index) => {
                        const last = index === shown.length - 1;

                        return (
                            <Fragment key={`${part}-${index}`}>
                                {index > 0 && (
                                    <ChevronRight
                                        size={15}
                                        className="shrink-0 text-slate-300"
                                    />
                                )}
                                <span
                                    aria-current={last ? 'page' : undefined}
                                    className={
                                        last
                                            ? 'truncate font-black text-slate-900'
                                            : 'hidden shrink-0 font-semibold text-slate-500 sm:inline'
                                    }
                                >
                                    {part}
                                </span>
                            </Fragment>
                        );
                    })}
                </nav>
            </div>

            <div className="flex shrink-0 items-center gap-4">
                <span className="hidden text-sm font-semibold text-slate-500 lg:inline">
                    {today}
                </span>
                <NotificationBell />
            </div>

            {menu}
        </header>
    );
}
