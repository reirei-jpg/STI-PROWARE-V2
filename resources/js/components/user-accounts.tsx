import { router, useHttp } from '@inertiajs/react';
import {
    Copy,
    KeyRound,
    LoaderCircle,
    LockOpen,
    Search,
    TriangleAlert,
    UserPlus,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import LockedAccountController from '@/actions/App/Http/Controllers/LockedAccountController';
import UserAccountController from '@/actions/App/Http/Controllers/UserAccountController';
import ConfirmDialog from '@/components/confirm-dialog';
import InputError from '@/components/input-error';
import Pagination from '@/components/pagination';
import { TableHeading, TableScroll } from '@/components/panel';
import {
    primaryButtonClassName,
    secondaryButtonClassName,
    StockDialogFooter,
    StockDialogTop,
} from '@/components/stock-dialog';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/dialog';
import { formatDateTime } from '@/lib/format';
import { cn, isSameSearch } from '@/lib/utils';
import type { AccountFilters, AccountList, ManagedAccount } from '@/types';

const dialogClassName =
    'gap-0 overflow-hidden rounded-3xl border-slate-200 p-0 sm:max-w-lg [&>button:last-child]:hidden';

const fieldClassName =
    'h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-900 focus:border-blue-400 focus:ring-2 focus:ring-blue-100 focus:outline-none aria-invalid:border-red-400 aria-invalid:focus:ring-red-100';

const rowButtonClassName =
    'inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-sm font-black whitespace-nowrap transition';

const greenButtonClassName = `${rowButtonClassName} border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100`;

const statuses: Record<
    ManagedAccount['status'],
    { label: string; className: string }
> = {
    active: { label: 'Active', className: 'bg-emerald-100 text-emerald-700' },
    locked: { label: 'Locked', className: 'bg-red-100 text-red-700' },
    deactivated: {
        label: 'Deactivated',
        className: 'bg-slate-200 text-slate-600',
    },
};

type Action = 'unlock' | 'deactivate' | 'activate';

/** The answer with the temporary password, given once. */
type PasswordAnswer = {
    name: string;
    email: string;
    temporary_password: string;
};

const FAILED = 'The request could not be completed. Try again.';
const OFFLINE =
    'You are offline. Check your internet connection and try again.';

/**
 * User Accounts (7 Dec 2026): the accounts the signed-in staff manages, with
 * a search, filters, Reset Password and Unlock. The Specialist has it in
 * Maintenance for students and STI staff; the School Admin has it as a page
 * for the Specialist and the cashiers, with Deactivate and Activate.
 */
export default function UserAccounts({
    accounts,
    filters,
    choices,
    searchLabel,
    canDeactivate = false,
    onFilter,
}: {
    accounts: AccountList;
    filters: AccountFilters;
    /** The filter buttons, in order: [value, label]. */
    choices: [string, string][];
    searchLabel: string;
    canDeactivate?: boolean;
    onFilter: (filters: AccountFilters) => void;
}) {
    const [search, setSearch] = useState(filters.search ?? '');
    const [resetting, setResetting] = useState<ManagedAccount | null>(null);
    const [confirming, setConfirming] = useState<{
        account: ManagedAccount;
        action: Action;
    } | null>(null);
    const [busy, setBusy] = useState(false);
    const firstRender = useRef(true);
    const { rows } = accounts;

    // Search as it is typed, after a short pause.
    useEffect(() => {
        if (firstRender.current) {
            firstRender.current = false;

            return;
        }

        if (isSameSearch(search, filters.search)) {
            return;
        }

        const timer = window.setTimeout(
            () => onFilter({ ...filters, search: search.trim() || null }),
            400,
        );

        return () => window.clearTimeout(timer);
        // Only the typed text should trigger a search.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [search]);

    const confirm = ({ account, action }: NonNullable<typeof confirming>) => {
        const url = {
            unlock: LockedAccountController.unlock(account.id).url,
            deactivate: UserAccountController.deactivate(account.id).url,
            activate: UserAccountController.activate(account.id).url,
        }[action];

        setBusy(true);
        router.post(
            url,
            {},
            {
                preserveScroll: true,
                onFinish: () => {
                    setBusy(false);
                    setConfirming(null);
                },
            },
        );
    };

    return (
        <>
            <div className="flex flex-col gap-3 border-b border-slate-100 px-5 py-3 lg:flex-row lg:items-center lg:justify-between">
                <label className="flex h-11 items-center gap-2 rounded-xl border border-slate-200 px-3 text-slate-400 focus-within:border-blue-400 focus-within:ring-2 focus-within:ring-blue-100 lg:w-80">
                    <Search size={18} className="shrink-0" />
                    <input
                        type="search"
                        maxLength={120}
                        value={search}
                        onChange={(event) => setSearch(event.target.value)}
                        placeholder={searchLabel}
                        aria-label={searchLabel}
                        className="w-full min-w-0 bg-transparent text-sm font-semibold text-slate-800 outline-none placeholder:font-normal placeholder:text-slate-400"
                    />
                </label>
                <div className="flex flex-wrap gap-2">
                    {choices.map(([value, label]) => (
                        <button
                            key={value}
                            type="button"
                            onClick={() =>
                                onFilter({ ...filters, show: value })
                            }
                            aria-pressed={filters.show === value}
                            className={cn(
                                'h-9 rounded-xl px-3.5 text-sm font-black whitespace-nowrap transition',
                                filters.show === value
                                    ? 'bg-[#0D6EFD] text-white'
                                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200',
                            )}
                        >
                            {label} {accounts.counts[value] ?? 0}
                        </button>
                    ))}
                </div>
            </div>

            {rows.data.length === 0 ? (
                <div className="px-6 py-14 text-center">
                    <p className="font-black text-slate-800">
                        {filters.search
                            ? 'No account matches your search'
                            : filters.show === 'locked'
                              ? 'No account is locked'
                              : filters.show === 'deactivated'
                                ? 'No account is deactivated'
                                : 'No accounts yet'}
                    </p>
                    {filters.search && (
                        <button
                            type="button"
                            onClick={() => {
                                setSearch('');
                                onFilter({ show: 'all', search: null });
                            }}
                            className={`mt-4 ${secondaryButtonClassName}`}
                        >
                            Clear search
                        </button>
                    )}
                </div>
            ) : (
                <TableScroll stickyActions className="max-h-none">
                    <table className="w-full text-sm">
                        <thead className="bg-slate-50">
                            <tr>
                                <TableHeading>Name</TableHeading>
                                <TableHeading>Role</TableHeading>
                                <TableHeading>Email</TableHeading>
                                <TableHeading>Status</TableHeading>
                                <TableHeading align="right">
                                    Actions
                                </TableHeading>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {rows.data.map((account) => (
                                <AccountRow
                                    key={account.id}
                                    account={account}
                                    canDeactivate={canDeactivate}
                                    onReset={() => setResetting(account)}
                                    onAction={(action) =>
                                        setConfirming({ account, action })
                                    }
                                />
                            ))}
                        </tbody>
                    </table>
                </TableScroll>
            )}
            <Pagination pagination={rows} itemName="accounts" />

            {resetting && (
                <ResetPasswordDialog
                    account={resetting}
                    onClose={() => setResetting(null)}
                />
            )}
            {confirming && (
                <ConfirmDialog
                    open
                    {...confirmWords(confirming.account.name)[
                        confirming.action
                    ]}
                    cancelLabel="Cancel"
                    busy={busy}
                    onConfirm={() => confirm(confirming)}
                    onClose={() => setConfirming(null)}
                />
            )}
        </>
    );
}

function AccountRow({
    account,
    canDeactivate,
    onReset,
    onAction,
}: {
    account: ManagedAccount;
    canDeactivate: boolean;
    onReset: () => void;
    onAction: (action: Action) => void;
}) {
    const status = statuses[account.status];

    return (
        <tr>
            <td className="px-5 py-2.5">
                <p className="font-black text-slate-900">{account.name}</p>
                {account.id_number && (
                    <p className="text-xs text-slate-500">
                        {account.id_number}
                    </p>
                )}
            </td>
            <td className="px-5 py-2.5 whitespace-nowrap text-slate-600">
                {account.role_label}
            </td>
            <td className="px-5 py-2.5 break-all text-slate-600">
                {account.email}
            </td>
            <td className="px-5 py-2.5">
                <span
                    className={cn(
                        'inline-flex rounded-full px-2.5 py-1 text-xs font-black',
                        status.className,
                    )}
                >
                    {status.label}
                </span>
                {account.locked_until && (
                    <p className="mt-1 text-xs text-slate-500">
                        until {formatDateTime(account.locked_until)}
                    </p>
                )}
                {account.locks_today >= 3 && (
                    <p className="mt-1 flex items-start gap-1 text-xs font-bold text-red-700">
                        <TriangleAlert size={13} className="mt-0.5 shrink-0" />
                        Locked {account.locks_today} times today: someone may be
                        guessing the password.
                    </p>
                )}
            </td>
            <td className="px-5 py-2.5">
                <div className="flex justify-end gap-2">
                    {account.status === 'locked' && (
                        <button
                            type="button"
                            onClick={() => onAction('unlock')}
                            className={greenButtonClassName}
                        >
                            <LockOpen size={15} />
                            Unlock
                        </button>
                    )}
                    {account.status !== 'deactivated' && (
                        <button
                            type="button"
                            onClick={onReset}
                            className={`${rowButtonClassName} border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100`}
                        >
                            Reset Password
                        </button>
                    )}
                    {canDeactivate && account.status === 'deactivated' && (
                        <button
                            type="button"
                            onClick={() => onAction('activate')}
                            className={greenButtonClassName}
                        >
                            Activate
                        </button>
                    )}
                    {canDeactivate && account.status !== 'deactivated' && (
                        <button
                            type="button"
                            onClick={() => onAction('deactivate')}
                            disabled={account.is_last_specialist}
                            className={`${rowButtonClassName} border-red-200 bg-white text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-white`}
                        >
                            Deactivate
                        </button>
                    )}
                </div>
                {canDeactivate && account.is_last_specialist && (
                    <p className="mt-1 text-right text-xs text-slate-500">
                        Add another Specialist first.
                    </p>
                )}
            </td>
        </tr>
    );
}

function confirmWords(name: string): Record<
    Action,
    {
        title: string;
        description: string;
        confirmLabel: string;
        tone: 'green' | 'red';
    }
> {
    return {
        unlock: {
            title: `Unlock ${name}'s account?`,
            description: `Verify that the request came from ${name} before you continue. The account can sign in right away.`,
            confirmLabel: 'Unlock',
            tone: 'green',
        },
        deactivate: {
            title: `Deactivate ${name}'s account?`,
            description: `${name} will be signed out everywhere and can no longer sign in. All records are kept, and the account can be activated again.`,
            confirmLabel: 'Deactivate',
            tone: 'red',
        },
        activate: {
            title: `Activate ${name}'s account?`,
            description: `${name} can sign in again with the same password.`,
            confirmLabel: 'Activate',
            tone: 'green',
        },
    };
}

/** Reset Password: check who is asking, then the temporary password once. */
function ResetPasswordDialog({
    account,
    onClose,
}: {
    account: ManagedAccount;
    onClose: () => void;
}) {
    const http = useHttp<Record<string, never>, PasswordAnswer>({});
    const [answer, setAnswer] = useState<PasswordAnswer | null>(null);
    const [problem, setProblem] = useState<string | null>(null);

    if (answer) {
        return (
            <TemporaryPasswordDialog
                label="Password Reset"
                answer={answer}
                onClose={onClose}
            />
        );
    }

    const isStudent = account.role_label === 'Student';
    const owner = !account.is_buyer
        ? account.name
        : isStudent
          ? 'The student'
          : 'The staff member';

    const reset = () => {
        setProblem(null);
        void http
            .post(UserAccountController.resetPassword(account.id).url, {
                onSuccess: (response) => setAnswer(response),
                onError: (errors) =>
                    setProblem(
                        String(Object.values(errors).flat()[0] ?? FAILED),
                    ),
                onHttpException: () => {
                    setProblem(FAILED);

                    return false;
                },
                onNetworkError: () => {
                    setProblem(OFFLINE);

                    return false;
                },
            })
            .catch(() => setProblem((shown) => shown ?? FAILED));
    };

    return (
        <Dialog open onOpenChange={(open) => !open && onClose()}>
            <DialogContent className={dialogClassName}>
                <StockDialogTop
                    icon={KeyRound}
                    label="Reset Password"
                    title={account.name}
                    subtitle={
                        <>
                            {account.role_label}
                            {account.id_number && ` · ${account.id_number}`}
                            <br />
                            {account.email}
                        </>
                    }
                />
                <div className="space-y-2 px-6 py-5 text-sm leading-6 text-slate-600">
                    <p className="font-bold text-slate-900">
                        {account.is_buyer
                            ? `Verify the ${isStudent ? "student's" : "staff member's"} school ID before you continue.`
                            : `Verify that the request came from ${account.name} before you continue.`}
                    </p>
                    <p>
                        PROWARE will create a temporary password, shown only
                        once. {owner} must set a new password at the next
                        sign-in on the website.
                    </p>
                    <InputError message={problem ?? undefined} />
                </div>
                <DialogButtons>
                    <button
                        type="button"
                        onClick={reset}
                        disabled={http.processing}
                        className={primaryButtonClassName}
                    >
                        {http.processing && (
                            <LoaderCircle size={16} className="animate-spin" />
                        )}
                        Reset Password
                    </button>
                </DialogButtons>
            </DialogContent>
        </Dialog>
    );
}

/** Add Account: a PROWARE Specialist or Cashier, by the School Admin. */
export function AddAccountDialog({ onClose }: { onClose: () => void }) {
    const http = useHttp<
        { role: string; name: string; email: string },
        PasswordAnswer
    >({ role: 'cashier', name: '', email: '' });
    const [answer, setAnswer] = useState<PasswordAnswer | null>(null);
    const [problem, setProblem] = useState<string | null>(null);

    if (answer) {
        return (
            <TemporaryPasswordDialog
                label="Account Added"
                answer={answer}
                onClose={onClose}
            />
        );
    }

    const add = () => {
        setProblem(null);
        void http
            .post(UserAccountController.store().url, {
                onSuccess: (response) => setAnswer(response),
                onHttpException: () => {
                    setProblem(FAILED);

                    return false;
                },
                onNetworkError: () => {
                    setProblem(OFFLINE);

                    return false;
                },
            })
            // The fields show what is wrong.
            .catch(() => undefined);
    };

    return (
        <Dialog open onOpenChange={(open) => !open && onClose()}>
            <DialogContent className={dialogClassName}>
                <StockDialogTop
                    icon={UserPlus}
                    label="User Accounts"
                    title="Add Account"
                    subtitle="PROWARE will create a temporary password, shown only once."
                />
                <form
                    noValidate
                    onSubmit={(event) => {
                        event.preventDefault();
                        add();
                    }}
                >
                    <div className="space-y-4 px-6 py-5">
                        <div className="space-y-1.5">
                            <span className="text-sm font-bold text-slate-700">
                                Role
                            </span>
                            <div className="grid grid-cols-2 gap-2">
                                {(
                                    [
                                        ['cashier', 'Cashier'],
                                        ['specialist', 'PROWARE Specialist'],
                                    ] as const
                                ).map(([value, label]) => (
                                    <button
                                        key={value}
                                        type="button"
                                        onClick={() =>
                                            http.setData('role', value)
                                        }
                                        aria-pressed={http.data.role === value}
                                        className={cn(
                                            'h-11 rounded-xl text-sm font-black transition',
                                            http.data.role === value
                                                ? 'bg-[#0D6EFD] text-white'
                                                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50',
                                        )}
                                    >
                                        {label}
                                    </button>
                                ))}
                            </div>
                            <InputError message={http.errors.role} />
                        </div>
                        <label className="block space-y-1.5">
                            <span className="text-sm font-bold text-slate-700">
                                Full Name
                            </span>
                            <input
                                value={http.data.name}
                                maxLength={120}
                                autoComplete="off"
                                onChange={(event) =>
                                    http.setData('name', event.target.value)
                                }
                                aria-invalid={http.errors.name !== undefined}
                                className={fieldClassName}
                            />
                            <InputError message={http.errors.name} />
                        </label>
                        <label className="block space-y-1.5">
                            <span className="text-sm font-bold text-slate-700">
                                STI Email
                            </span>
                            <input
                                type="email"
                                value={http.data.email}
                                maxLength={255}
                                autoComplete="off"
                                placeholder="cashier2@proware.sti.edu.ph"
                                onChange={(event) =>
                                    http.setData('email', event.target.value)
                                }
                                aria-invalid={http.errors.email !== undefined}
                                className={fieldClassName}
                            />
                            <InputError message={http.errors.email} />
                        </label>
                        <InputError message={problem ?? undefined} />
                    </div>
                    <DialogButtons>
                        <button
                            type="submit"
                            disabled={http.processing}
                            className={primaryButtonClassName}
                        >
                            {http.processing && (
                                <LoaderCircle
                                    size={16}
                                    className="animate-spin"
                                />
                            )}
                            Add Account
                        </button>
                    </DialogButtons>
                </form>
            </DialogContent>
        </Dialog>
    );
}

/**
 * The temporary password, shown only here. A click outside or Escape does
 * not close it, so it is not lost by accident.
 */
function TemporaryPasswordDialog({
    label,
    answer,
    onClose,
}: {
    label: string;
    answer: PasswordAnswer;
    onClose: () => void;
}) {
    const [copied, setCopied] = useState(false);
    // Missing on a plain http address: the password can still be read out.
    const clipboard = navigator.clipboard as Clipboard | undefined;

    const done = () => {
        onClose();
        router.reload({ only: ['accounts'] });
    };

    return (
        <Dialog open onOpenChange={(open) => !open && done()}>
            <DialogContent
                className={dialogClassName}
                onInteractOutside={(event) => event.preventDefault()}
                onEscapeKeyDown={(event) => event.preventDefault()}
            >
                <StockDialogTop
                    icon={KeyRound}
                    label={label}
                    title={answer.name}
                    subtitle={answer.email}
                />
                <div className="space-y-3 px-6 py-5">
                    <p className="text-sm font-bold text-slate-700">
                        Temporary Password
                    </p>
                    <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
                        <span className="font-mono text-xl font-black text-slate-900 select-all">
                            {answer.temporary_password}
                        </span>
                        {clipboard && (
                            <button
                                type="button"
                                onClick={() =>
                                    void clipboard
                                        .writeText(answer.temporary_password)
                                        .then(() => setCopied(true))
                                        .catch(() => undefined)
                                }
                                className={secondaryButtonClassName}
                            >
                                <Copy size={15} />
                                {copied ? 'Copied' : 'Copy'}
                            </button>
                        )}
                    </div>
                    <p className="text-sm leading-6 text-slate-600">
                        Give this password to {answer.name} now. It cannot be
                        shown again. A new password must be set at the next
                        sign-in on the website.
                    </p>
                </div>
                <StockDialogFooter info="">
                    <button
                        type="button"
                        onClick={done}
                        className={primaryButtonClassName}
                    >
                        Done
                    </button>
                </StockDialogFooter>
            </DialogContent>
        </Dialog>
    );
}

/** Cancel and the pop-up's own button. */
function DialogButtons({ children }: { children: ReactNode }) {
    return (
        <StockDialogFooter info="">
            <DialogClose type="button" className={secondaryButtonClassName}>
                Cancel
            </DialogClose>
            {children}
        </StockDialogFooter>
    );
}
