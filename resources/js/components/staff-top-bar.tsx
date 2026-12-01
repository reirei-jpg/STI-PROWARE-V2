import { ChevronRight, Menu } from 'lucide-react';
import { Fragment, useState } from 'react';
import {
    StaffSidebarContent,
    useMenuTrail,
    useWorkspaceName,
} from '@/components/app-sidebar';
import NotificationBell from '@/components/notification-bell';
import {
    Sheet,
    SheetContent,
    SheetDescription,
    SheetTitle,
} from '@/components/ui/sheet';

/**
 * The white bar across the top (redone 1 Dec 2026): where the page is in
 * the menu on the left (e.g. Inventory › Stock In › Stock Movements), today's
 * date and the notifications on the right. The user's name and account menu
 * are at the bottom of the sidebar. On small screens it also opens the menu.
 */
export default function StaffTopBar() {
    const workspaceName = useWorkspaceName();
    const trail = useMenuTrail();
    const [menuOpen, setMenuOpen] = useState(false);
    const today = new Intl.DateTimeFormat('en-PH', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        year: 'numeric',
    }).format(new Date());
    // A page not in the menu (e.g. Settings) shows the workspace's name.
    const shown = trail.length > 0 ? trail : [workspaceName];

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
                        onNavigate={() => setMenuOpen(false)}
                    />
                </SheetContent>
            </Sheet>
        </header>
    );
}
