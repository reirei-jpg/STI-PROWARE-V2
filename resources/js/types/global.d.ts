import type { Auth } from '@/types/auth';
import type { StaffNotifications } from '@/types/notifications';

declare module 'react' {
    interface InputHTMLAttributes<T> {
        passwordrules?: string;
    }
}

declare module '@inertiajs/core' {
    export interface InertiaConfig {
        sharedPageProps: {
            name: string;
            auth: Auth;
            notifications: StaffNotifications | null;
            /** How many lines are in a signed-in student's cart; null for others. */
            cart_count: number | null;
            /** How many items are in a signed-in buyer's wishlist; null for others. */
            wishlist_count: number | null;
            /** The store menu's live tags (null on staff pages). */
            store_menu: {
                sale_percent: number | null;
                sale_up_to: boolean;
                on_sale: boolean;
                preorders_open: boolean;
                preorders_close_on: string | null;
            } | null;
            [key: string]: unknown;
        };
    }
}
