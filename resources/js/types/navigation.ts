import type { InertiaLinkProps } from '@inertiajs/react';
import type { LucideIcon } from 'lucide-react';

export type NavItem = {
    title: string;
    href: NonNullable<InertiaLinkProps['href']>;
    icon?: LucideIcon | null;
    /** Other pages that belong under this link, e.g. a receipt under Payment History. */
    alsoActiveOn?: string[];
    /** Its sub-menu, shown under it while one of its pages is open (e.g. Sales Reports > Cancelled). */
    children?: NavItem[];
};
