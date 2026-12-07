import { Head, router } from '@inertiajs/react';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import UserAccountController from '@/actions/App/Http/Controllers/UserAccountController';
import PageHeader from '@/components/page-header';
import Panel from '@/components/panel';
import { primaryButtonClassName } from '@/components/stock-dialog';
import UserAccounts, { AddAccountDialog } from '@/components/user-accounts';
import type { AccountFilters, AccountList } from '@/types';

/**
 * The School Admin's User Accounts page (7 Dec 2026): the PROWARE Specialist
 * and Cashier accounts.
 */
export default function UserAccountsIndex({
    accounts,
    filters,
}: {
    accounts: AccountList;
    filters: AccountFilters;
}) {
    const [adding, setAdding] = useState(false);

    return (
        <>
            <Head title="User Accounts" />

            <div className="space-y-5">
                <PageHeader
                    title="User Accounts"
                    description="Manage the PROWARE Specialist and Cashier accounts."
                    actions={
                        <button
                            type="button"
                            onClick={() => setAdding(true)}
                            className={primaryButtonClassName}
                        >
                            <Plus size={17} />
                            Add Account
                        </button>
                    }
                />

                <Panel>
                    <UserAccounts
                        accounts={accounts}
                        filters={filters}
                        choices={[
                            ['all', 'All'],
                            ['specialist', 'Specialist'],
                            ['cashier', 'Cashier'],
                            ['locked', 'Locked'],
                            ['deactivated', 'Deactivated'],
                        ]}
                        searchLabel="Search name or email"
                        canDeactivate
                        onFilter={({ show, search }) =>
                            router.get(
                                UserAccountController.index().url,
                                {
                                    ...(show !== 'all' && { show }),
                                    ...(search && { search }),
                                },
                                {
                                    preserveState: true,
                                    preserveScroll: true,
                                    replace: true,
                                },
                            )
                        }
                    />
                </Panel>
            </div>

            {adding && <AddAccountDialog onClose={() => setAdding(false)} />}
        </>
    );
}
