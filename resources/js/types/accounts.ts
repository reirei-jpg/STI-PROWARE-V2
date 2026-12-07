import type { Paginated } from './purchase-orders';

/** A row of User Accounts (ManagedAccounts). */
export type ManagedAccount = {
    id: number;
    name: string;
    email: string;
    /** A student's Student ID or an STI staff buyer's Employee ID. */
    id_number: string | null;
    /** "Student", "STI Staff", "PROWARE Specialist"… */
    role_label: string;
    is_buyer: boolean;
    /** The only active PROWARE Specialist: cannot be deactivated. */
    is_last_specialist: boolean;
    status: 'active' | 'locked' | 'deactivated';
    locked_until: string | null;
    /** From 3, someone may be guessing the password. */
    locks_today: number;
};

export type AccountList = {
    rows: Paginated<ManagedAccount>;
    /** How many accounts each filter has. */
    counts: Record<string, number>;
};

export type AccountFilters = { show: string; search: string | null };
