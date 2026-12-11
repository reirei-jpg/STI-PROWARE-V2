import { useState } from 'react';
import { AppSidebar } from '@/components/app-sidebar';
import StaffTopBar from '@/components/staff-top-bar';
import { cn } from '@/lib/utils';

/**
 * The staff layout carried over from V1: fixed blue sidebar, white top bar
 * and a light grey-blue page background. A page asks for the new look
 * (11 Dec 2026, the user's approved picture; Collection Report first) with
 * `Page.layout = { look: 'light' }`: a light menu, and the page in a white
 * box beside it.
 */
export default function AppLayout({
    look = 'blue',
    children,
}: {
    look?: 'blue' | 'light';
    children: React.ReactNode;
}) {
    const [menuHidden, setMenuHidden] = useState(false);

    if (look === 'light') {
        return (
            <div
                data-new-look
                className="min-h-screen bg-slate-50 text-slate-950"
            >
                {!menuHidden && <AppSidebar light />}
                <div
                    className={cn(
                        'md:py-2 md:pr-2',
                        menuHidden ? 'md:pl-2' : 'md:pl-64',
                    )}
                >
                    <div className="min-h-screen bg-white md:min-h-[calc(100vh-1rem)] md:rounded-[14px] md:border md:border-slate-200">
                        <StaffTopBar
                            light
                            menuHidden={menuHidden}
                            onToggleMenu={() => setMenuHidden(!menuHidden)}
                        />
                        <main className="p-4 md:p-4.5">{children}</main>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-[#F3F7FA]">
            <AppSidebar />
            <StaffTopBar />

            <main className="min-h-screen px-4 pt-24 pb-10 md:ml-72 md:px-8">
                {children}
            </main>
        </div>
    );
}
