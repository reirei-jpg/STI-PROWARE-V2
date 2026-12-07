import { Head, Link, router, useForm } from '@inertiajs/react';
import { LoaderCircle, Plus, Settings, UserPlus } from 'lucide-react';
import { useState } from 'react';
import MaintenanceController from '@/actions/App/Http/Controllers/MaintenanceController';
import ConfirmDialog from '@/components/confirm-dialog';
import InputError from '@/components/input-error';
import PageHeader from '@/components/page-header';
import Panel, { TableHeading, TableScroll } from '@/components/panel';
import {
    primaryButtonClassName,
    secondaryButtonClassName,
    StockDialogFooter,
    StockDialogTop,
} from '@/components/stock-dialog';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/dialog';
import UserAccounts from '@/components/user-accounts';
import { formatDateOrdered } from '@/lib/format';
import { wholeNumberInput } from '@/lib/number-input';
import { cn } from '@/lib/utils';
import type { AccountFilters, AccountList } from '@/types';

/** A setting's value, its limits (or its choices), and who changed it last. */
type SettingValue = {
    value: number;
    min?: number;
    max?: number;
    choices?: number[];
    changed_at: string | null;
    changed_by: string | null;
};

type SettingRow = {
    name: string;
    description: string;
    /** One and many: ['day', 'days']. */
    unit: [string, string];
    setting: SettingValue;
    /** The name the server reads the number by, and where it is saved. */
    field: string;
    url: string;
    fieldLabel: string;
    help: string;
};

/** A buyer allowed more of one item than everyone else. */
type LimitException = {
    id: number;
    name: string;
    email: string;
    most_per_item: number;
};

type Tab = 'settings' | 'accounts' | 'limits';

const dialogClassName =
    'gap-0 overflow-hidden rounded-3xl border-slate-200 p-0 sm:max-w-lg [&>button:last-child]:hidden';

const fieldClassName =
    'h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-slate-900 focus:border-blue-400 focus:ring-2 focus:ring-blue-100 focus:outline-none aria-invalid:border-red-400 aria-invalid:focus:ring-red-100';

/** "1 day", "1,000 pieces". */
const counted = (count: number, [one, many]: [string, string]) =>
    `${count.toLocaleString('en-PH')} ${count === 1 ? one : many}`;

/**
 * The Specialist's Maintenance page, as tables in three tabs (7 Dec 2026):
 * System Settings, User Accounts (students and STI staff) and Purchase Limit
 * Exceptions. Changes apply right away, on the website and the phone app.
 */
export default function Maintenance({
    tab,
    accounts,
    filters,
    followUpDays,
    reorderLeadDays,
    promoGroupSize,
    mostPerItem,
    slowMovingPieces,
    slowMovingDays,
    buyersAllowedMore,
}: {
    tab: Tab;
    accounts: AccountList;
    filters: AccountFilters;
    followUpDays: SettingValue;
    reorderLeadDays: SettingValue;
    promoGroupSize: SettingValue;
    mostPerItem: SettingValue;
    slowMovingPieces: SettingValue;
    slowMovingDays: SettingValue;
    buyersAllowedMore: LimitException[];
}) {
    const settings: SettingRow[] = [
        {
            name: 'Maximum Quantity per Item',
            description: 'Maximum pieces of one item per buyer',
            unit: ['piece', 'pieces'],
            setting: mostPerItem,
            field: 'most_per_item',
            url: MaintenanceController.updateMostPerItem().url,
            fieldLabel: 'Maximum quantity',
            help: 'A buyer cannot order or preorder more than this of one item. Buyers under Purchase Limit Exceptions keep their own limit.',
        },
        {
            name: 'Delayed Delivery Threshold',
            description: 'Days before an incomplete order is marked delayed',
            unit: ['day', 'days'],
            setting: followUpDays,
            field: 'follow_up_days',
            url: MaintenanceController.updateFollowUpDays().url,
            fieldLabel: 'Days after the Date Ordered',
            help: 'A purchase order not fully received by then is marked Delayed on Purchase Orders, Receive Stock and the dashboards.',
        },
        {
            name: 'Head Office Lead Time',
            description: 'Expected delivery time from Head Office',
            unit: ['day', 'days'],
            setting: reorderLeadDays,
            field: 'lead_days',
            url: MaintenanceController.updateReorderLeadDays().url,
            fieldLabel: 'Lead time',
            help: 'Used for the suggested Reorder Points. Reorder Points set on Edit Product are kept.',
        },
        {
            name: 'Free Uniform Group Size',
            description: 'Minimum number of students enrolling together',
            unit: ['student', 'students'],
            setting: promoGroupSize,
            field: 'group_size',
            url: MaintenanceController.updatePromoGroupSize().url,
            fieldLabel: 'Minimum students',
            help: 'Each student in a group of this size or larger receives one free uniform set. Groups already recorded are not changed.',
        },
        {
            name: 'Slow-Moving Threshold',
            description: 'Maximum pieces sold to be considered slow-moving',
            unit: ['piece', 'pieces'],
            setting: slowMovingPieces,
            field: 'slow_moving_pieces',
            url: MaintenanceController.updateSlowMovingPieces().url,
            fieldLabel: 'Maximum pieces sold',
            help: 'An item that sold this many pieces or fewer is slow-moving. An item that sold more is fast-moving.',
        },
        {
            name: 'Slow-Moving Review Period',
            description: 'Number of days of sales reviewed',
            unit: ['day', 'days'],
            setting: slowMovingDays,
            field: 'slow_moving_days',
            url: MaintenanceController.updateSlowMovingDays().url,
            fieldLabel: 'Review period',
            help: 'The Slow-moving list on All Products opens with this period. Reports use the period chosen on the page.',
        },
    ];

    const tabs: { value: Tab; label: string; count?: number }[] = [
        { value: 'settings', label: 'System Settings' },
        {
            value: 'accounts',
            label: 'User Accounts',
            count: accounts.counts.all,
        },
        {
            value: 'limits',
            label: 'Purchase Limit Exceptions',
            count: buyersAllowedMore.length,
        },
    ];

    return (
        <>
            <Head title="Maintenance" />

            <div className="space-y-5">
                <PageHeader
                    title="Maintenance"
                    description="Manage system settings, user accounts and purchase limits."
                />

                <Panel>
                    <nav
                        aria-label="Maintenance"
                        className="flex flex-wrap gap-x-6 border-b border-slate-200 px-5"
                    >
                        {tabs.map(({ value, label, count }) => (
                            <Link
                                key={value}
                                href={
                                    MaintenanceController.index({
                                        query:
                                            value === 'settings'
                                                ? {}
                                                : { tab: value },
                                    }).url
                                }
                                preserveScroll
                                aria-current={
                                    tab === value ? 'page' : undefined
                                }
                                className={cn(
                                    '-mb-px flex items-center gap-2 border-b-2 px-1 py-3.5 text-sm font-black whitespace-nowrap transition',
                                    tab === value
                                        ? 'border-[#0D6EFD] text-blue-700'
                                        : 'border-transparent text-slate-500 hover:text-slate-800',
                                )}
                            >
                                {label}
                                {count !== undefined && (
                                    <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs text-slate-600">
                                        {count.toLocaleString('en-PH')}
                                    </span>
                                )}
                            </Link>
                        ))}
                    </nav>

                    {tab === 'settings' && <SystemSettings rows={settings} />}
                    {tab === 'accounts' && (
                        <UserAccounts
                            accounts={accounts}
                            filters={filters}
                            choices={[
                                ['all', 'All'],
                                ['student', 'Students'],
                                ['employee', 'STI Staff'],
                                ['locked', 'Locked'],
                            ]}
                            searchLabel="Search name, email or ID number"
                            onFilter={({ show, search }) =>
                                router.get(
                                    MaintenanceController.index().url,
                                    {
                                        tab: 'accounts',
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
                    )}
                    {tab === 'limits' && (
                        <LimitExceptions
                            buyers={buyersAllowedMore}
                            setting={mostPerItem}
                        />
                    )}
                </Panel>
            </div>
        </>
    );
}

function SystemSettings({ rows }: { rows: SettingRow[] }) {
    const [editing, setEditing] = useState<SettingRow | null>(null);

    return (
        <>
            <TableScroll stickyActions className="max-h-none">
                <table className="w-full text-sm">
                    <thead className="bg-slate-50">
                        <tr>
                            <TableHeading>Setting</TableHeading>
                            <TableHeading>Description</TableHeading>
                            <TableHeading>Current Value</TableHeading>
                            <TableHeading>Last Updated</TableHeading>
                            <TableHeading align="right">Actions</TableHeading>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                        {rows.map((row) => (
                            <tr key={row.field}>
                                <td className="px-5 py-2.5 font-black text-slate-900">
                                    {row.name}
                                </td>
                                <td className="px-5 py-2.5 text-slate-500">
                                    {row.description}
                                </td>
                                <td className="px-5 py-2.5 font-black whitespace-nowrap text-slate-900">
                                    {counted(row.setting.value, row.unit)}
                                </td>
                                <td className="px-5 py-2.5 whitespace-nowrap text-slate-500">
                                    {row.setting.changed_at ? (
                                        <>
                                            <p className="font-bold text-slate-700">
                                                {formatDateOrdered(
                                                    row.setting.changed_at,
                                                )}
                                            </p>
                                            <p className="text-xs">
                                                {row.setting.changed_by}
                                            </p>
                                        </>
                                    ) : (
                                        'Default value'
                                    )}
                                </td>
                                <td className="px-5 py-2.5 text-right">
                                    <button
                                        type="button"
                                        onClick={() => setEditing(row)}
                                        aria-label={`Edit ${row.name}`}
                                        className="inline-flex h-9 items-center rounded-xl border border-blue-200 bg-blue-50 px-4 text-sm font-black text-blue-700 transition hover:bg-blue-100"
                                    >
                                        Edit
                                    </button>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </TableScroll>

            {editing && (
                <EditSettingDialog
                    row={editing}
                    onClose={() => setEditing(null)}
                />
            )}
        </>
    );
}

function EditSettingDialog({
    row,
    onClose,
}: {
    row: SettingRow;
    onClose: () => void;
}) {
    const { setting, field, unit } = row;
    const form = useForm<Record<string, string>>({
        [field]: String(setting.value),
    });
    const typed = form.data[field] ?? '';
    const error = form.errors[field];

    return (
        <Dialog open onOpenChange={(open) => !open && onClose()}>
            <DialogContent className={dialogClassName}>
                <StockDialogTop
                    icon={Settings}
                    label="Edit Setting"
                    title={row.name}
                    subtitle={row.description}
                />
                <form
                    noValidate
                    onSubmit={(event) => {
                        event.preventDefault();
                        form.patch(row.url, {
                            preserveScroll: true,
                            onSuccess: onClose,
                        });
                    }}
                >
                    <div className="space-y-2 px-6 py-5">
                        {setting.choices ? (
                            <>
                                <p className="text-sm font-bold text-slate-700">
                                    {row.fieldLabel}
                                </p>
                                <div className="flex flex-wrap gap-2">
                                    {setting.choices.map((choice) => (
                                        <button
                                            key={choice}
                                            type="button"
                                            onClick={() =>
                                                form.setData(
                                                    field,
                                                    String(choice),
                                                )
                                            }
                                            aria-pressed={
                                                typed === String(choice)
                                            }
                                            className={cn(
                                                'h-11 rounded-xl px-4 text-sm font-black transition',
                                                typed === String(choice)
                                                    ? 'bg-[#0D6EFD] text-white'
                                                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50',
                                            )}
                                        >
                                            {choice}
                                        </button>
                                    ))}
                                    <span className="self-center text-sm font-bold text-slate-500">
                                        {unit[1]}
                                    </span>
                                </div>
                            </>
                        ) : (
                            <label className="block space-y-1.5">
                                <span className="text-sm font-bold text-slate-700">
                                    {row.fieldLabel} ({setting.min} to{' '}
                                    {setting.max?.toLocaleString('en-PH')})
                                </span>
                                <span className="flex items-center gap-3">
                                    <input
                                        inputMode="numeric"
                                        autoFocus
                                        value={typed}
                                        onChange={(event) =>
                                            form.setData(
                                                field,
                                                wholeNumberInput(
                                                    event.target.value,
                                                    setting.max ?? 0,
                                                ),
                                            )
                                        }
                                        aria-invalid={error !== undefined}
                                        className={`${fieldClassName} w-32`}
                                    />
                                    <span className="text-sm font-bold text-slate-500">
                                        {typed === '1' ? unit[0] : unit[1]}
                                    </span>
                                </span>
                            </label>
                        )}
                        <InputError message={error} />
                        <p className="pt-1 text-sm leading-6 text-slate-500">
                            {row.help}
                        </p>
                    </div>
                    <StockDialogFooter info="">
                        <DialogClose
                            type="button"
                            className={secondaryButtonClassName}
                        >
                            Cancel
                        </DialogClose>
                        <button
                            type="submit"
                            disabled={
                                form.processing ||
                                typed === String(setting.value)
                            }
                            className={primaryButtonClassName}
                        >
                            {form.processing && (
                                <LoaderCircle
                                    size={16}
                                    className="animate-spin"
                                />
                            )}
                            Save Changes
                        </button>
                    </StockDialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

/**
 * Buyers allowed more of one item than everyone else (e.g. 500 shirts for an
 * event), until the exception is removed.
 */
function LimitExceptions({
    buyers,
    setting,
}: {
    buyers: LimitException[];
    setting: SettingValue;
}) {
    const [adding, setAdding] = useState(false);
    const [removing, setRemoving] = useState<LimitException | null>(null);
    const [busy, setBusy] = useState(false);
    const limit = counted(setting.value, ['piece', 'pieces']);

    const remove = (buyer: LimitException) => {
        setBusy(true);
        router.delete(
            MaintenanceController.removeBuyerAllowance(buyer.id).url,
            {
                preserveScroll: true,
                onFinish: () => {
                    setBusy(false);
                    setRemoving(null);
                },
            },
        );
    };

    return (
        <>
            <div className="flex flex-col gap-3 border-b border-slate-100 px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm text-slate-500">
                    Buyers who may order more than the Maximum Quantity per Item
                    ({limit}).
                </p>
                <button
                    type="button"
                    onClick={() => setAdding(true)}
                    className={`${primaryButtonClassName} shrink-0 justify-center`}
                >
                    <Plus size={17} />
                    Add Exception
                </button>
            </div>

            {buyers.length === 0 ? (
                <div className="px-6 py-14 text-center">
                    <p className="font-black text-slate-800">
                        No purchase limit exceptions
                    </p>
                    <p className="mt-1 text-sm text-slate-500">
                        Every buyer can order up to {limit} of one item.
                    </p>
                </div>
            ) : (
                <TableScroll stickyActions>
                    <table className="w-full text-sm">
                        <thead className="bg-slate-50">
                            <tr>
                                <TableHeading>Name</TableHeading>
                                <TableHeading>Email</TableHeading>
                                <TableHeading align="right">
                                    Maximum Quantity
                                </TableHeading>
                                <TableHeading align="right">
                                    Actions
                                </TableHeading>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {buyers.map((buyer) => (
                                <tr key={buyer.id}>
                                    <td className="px-5 py-2.5 font-black text-slate-900">
                                        {buyer.name}
                                    </td>
                                    <td className="px-5 py-2.5 break-all text-slate-600">
                                        {buyer.email}
                                    </td>
                                    <td className="px-5 py-2.5 text-right font-black whitespace-nowrap text-slate-900">
                                        {counted(buyer.most_per_item, [
                                            'piece',
                                            'pieces',
                                        ])}
                                    </td>
                                    <td className="px-5 py-2.5 text-right">
                                        <button
                                            type="button"
                                            onClick={() => setRemoving(buyer)}
                                            className="inline-flex h-9 items-center rounded-xl border border-red-200 bg-white px-3 text-sm font-black text-red-700 transition hover:bg-red-50"
                                        >
                                            Remove
                                        </button>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </TableScroll>
            )}

            {adding && (
                <AddExceptionDialog
                    setting={setting}
                    onClose={() => setAdding(false)}
                />
            )}
            {removing && (
                <ConfirmDialog
                    open
                    title={`Remove ${removing.name}'s exception?`}
                    description={`${removing.name} returns to the Maximum Quantity per Item: ${limit}. A cart above it must be lowered before an order is placed.`}
                    cancelLabel="Cancel"
                    confirmLabel="Remove"
                    tone="red"
                    busy={busy}
                    onConfirm={() => remove(removing)}
                    onClose={() => setRemoving(null)}
                />
            )}
        </>
    );
}

function AddExceptionDialog({
    setting,
    onClose,
}: {
    setting: SettingValue;
    onClose: () => void;
}) {
    const form = useForm({ email: '', most_per_item: '' });
    const max = setting.max ?? 0;

    return (
        <Dialog open onOpenChange={(open) => !open && onClose()}>
            <DialogContent className={dialogClassName}>
                <StockDialogTop
                    icon={UserPlus}
                    label="Purchase Limit Exceptions"
                    title="Add Exception"
                    subtitle="Allow one buyer to order more of one item, e.g. for an event."
                />
                <form
                    noValidate
                    onSubmit={(event) => {
                        event.preventDefault();
                        form.post(MaintenanceController.allowBuyerMore().url, {
                            preserveScroll: true,
                            onSuccess: onClose,
                        });
                    }}
                >
                    <div className="space-y-4 px-6 py-5">
                        <label className="block space-y-1.5">
                            <span className="text-sm font-bold text-slate-700">
                                Buyer's Email
                            </span>
                            <input
                                type="email"
                                autoFocus
                                value={form.data.email}
                                onChange={(event) =>
                                    form.setData('email', event.target.value)
                                }
                                placeholder="delacruz.123456@sti.edu.ph"
                                aria-invalid={form.errors.email !== undefined}
                                className={`${fieldClassName} w-full`}
                            />
                            <InputError message={form.errors.email} />
                        </label>
                        <label className="block space-y-1.5">
                            <span className="text-sm font-bold text-slate-700">
                                Maximum Quantity (
                                {(setting.value + 1).toLocaleString('en-PH')} to{' '}
                                {max.toLocaleString('en-PH')})
                            </span>
                            <span className="flex items-center gap-3">
                                <input
                                    inputMode="numeric"
                                    value={form.data.most_per_item}
                                    onChange={(event) =>
                                        form.setData(
                                            'most_per_item',
                                            wholeNumberInput(
                                                event.target.value,
                                                max,
                                            ),
                                        )
                                    }
                                    placeholder="500"
                                    aria-invalid={
                                        form.errors.most_per_item !== undefined
                                    }
                                    className={`${fieldClassName} w-32`}
                                />
                                <span className="text-sm font-bold text-slate-500">
                                    pieces
                                </span>
                            </span>
                            <InputError message={form.errors.most_per_item} />
                        </label>
                    </div>
                    <StockDialogFooter info="">
                        <DialogClose
                            type="button"
                            className={secondaryButtonClassName}
                        >
                            Cancel
                        </DialogClose>
                        <button
                            type="submit"
                            disabled={form.processing}
                            className={primaryButtonClassName}
                        >
                            {form.processing && (
                                <LoaderCircle
                                    size={16}
                                    className="animate-spin"
                                />
                            )}
                            Add Exception
                        </button>
                    </StockDialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
