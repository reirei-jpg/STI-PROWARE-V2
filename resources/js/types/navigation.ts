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
    /** How many things need doing there, shown as a badge (none when 0). */
    badge?: number;
    /**
     * Pages opened from this one that are not in the menu: the top bar
     * shows their name after it, e.g. Dashboard › Record Payment.
     */
    pages?: { path: string; title: string }[];
};

/** A group of the sidebar under a small title, e.g. INVENTORY (1 Dec 2026). */
export type NavSection = {
    title: string;
    items: NavItem[];
};
