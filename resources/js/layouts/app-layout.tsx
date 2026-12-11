import { useState } from 'react';
import { AppSidebar } from '@/components/app-sidebar';
import StaffTopBar from '@/components/staff-top-bar';
import { cn } from '@/lib/utils';

/**
 * The staff layout carried over from V1: fixed blue sidebar, white top bar
 * and a light grey-blue page background. A page asks for the new look
 * (11 Dec 2026, the user's approved picture; Collection Report first) with
 * `Page.layout = { newLook: true }`: a dark navy menu and top bar, and the
 * page in a white box beside and under them. A page that is not in the menu
 * (Account Settings, Edit Product) gives its `pageName` for the top bar (not
 * `name`: every page is sent the system's own name under that one).
 */
export default function AppLayout({
    newLook = false,
    pageName,
    children,
}: {
    newLook?: boolean;
    pageName?: string;
    children: React.ReactNode;
}) {
    const [menuHidden, setMenuHidden] = useState(false);

    if (newLook) {
        return (
            <div
                data-new-look
                className="min-h-screen bg-[#0b1f4d] text-slate-950"
            >
                {!menuHidden && <AppSidebar newLook />}
                <div
                    className={cn(
                        'md:py-2 md:pr-2',
                        menuHidden ? 'md:pl-2' : 'md:pl-64',
                    )}
                >
                    <StaffTopBar
                        newLook
                        pageName={pageName}
                        menuHidden={menuHidden}
                        onToggleMenu={() => setMenuHidden(!menuHidden)}
                    />
                    <main className="min-h-[calc(100vh-4rem)] rounded-t-[14px] bg-white p-4 md:min-h-[calc(100vh-5rem)] md:rounded-[14px] md:p-4.5">
                        {children}
                    </main>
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
