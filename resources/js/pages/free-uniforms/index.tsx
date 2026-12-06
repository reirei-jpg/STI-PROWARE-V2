import { Head, router } from '@inertiajs/react';
import type { LucideIcon } from 'lucide-react';
import {
    Download,
    Eye,
    Gift,
    Hourglass,
    Plus,
    Search,
    SearchX,
    Shirt,
    Users,
    X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import FreeUniformController from '@/actions/App/Http/Controllers/FreeUniformController';
import FreeUniformGroupDialog from '@/components/free-uniform-group-dialog';
import PageHeader from '@/components/page-header';
import Pagination from '@/components/pagination';
import Panel, { TableHeading, TableScroll } from '@/components/panel';
import RecordFreeUniformGroupDialog from '@/components/record-free-uniform-group-dialog';
import UniformSetsDialog from '@/components/uniform-sets-dialog';
import { formatDateOrdered, formatDateTime } from '@/lib/format';
import { cn, isSameSearch } from '@/lib/utils';
import type {
    FreeUniformFilters,
    FreeUniformGroupDetails,
    FreeUniformGroupRow,
    FreeUniformsShow,
    FreeUniformsSummary,
    Paginated,
    UniformSetOption,
} from '@/types';

const primaryButtonClasses =
    'inline-flex items-center justify-center gap-2 rounded-xl bg-[#0D6EFD] px-5 py-3 text-sm font-black text-white shadow-lg shadow-blue-500/20 transition hover:bg-blue-700';

const secondaryButtonClasses =
    'inline-flex items-center justify-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm font-black text-blue-700 transition hover:bg-blue-100';

function count(value: number, one: string, many: string): string {
    return `${value.toLocaleString('en-PH')} ${value === 1 ? one : many}`;
}

/**
 * The cards, which choose the list, as on Orders (6 Dec 2026): each in its
 * colour with its own icon; the chosen one is tinted in its colour, and
 * clicked again shows All Groups.
 */
const cards: {
    value: FreeUniformsShow;
    label: string;
    icon: LucideIcon;
    tone: string;
    iconBox: string;
    chosen: string;
    number: (summary: FreeUniformsSummary) => string;
    detail: (summary: FreeUniformsSummary) => string;
}[] = [
    {
        value: 'all',
        label: 'All Groups',
        icon: Users,
        tone: 'text-blue-700',
        iconBox: 'bg-blue-100',
        chosen: 'border-blue-500 bg-blue-50 ring-2 ring-blue-100 hover:bg-blue-50',
        number: (summary) => count(summary.groups, 'group', 'groups'),
        detail: (summary) => count(summary.students, 'student', 'students'),
    },
    {
        value: 'still_to_give',
        label: 'Pending',
        icon: Hourglass,
        tone: 'text-amber-700',
        iconBox: 'bg-amber-100',
        chosen: 'border-amber-500 bg-amber-50 ring-2 ring-amber-100 hover:bg-amber-50',
        number: (summary) =>
            count(summary.still_to_give, 'student', 'students'),
        detail: (summary) =>
            `waiting for a piece · ${count(summary.groups_pending, 'group', 'groups')}`,
    },
    {
        value: 'given',
        label: 'All Given',
        icon: Gift,
        tone: 'text-emerald-700',
        iconBox: 'bg-emerald-100',
        chosen: 'border-emerald-500 bg-emerald-50 ring-2 ring-emerald-100 hover:bg-emerald-50',
        number: (summary) => count(summary.groups_given, 'group', 'groups'),
        detail: () => 'every student got the set',
    },
];

/** One line above the table on what it shows. */
const notes: Record<FreeUniformsShow, string> = {
    all: 'Every group, newest enrollment date first. View Details shows each student, their set and sizes.',
    still_to_give:
        'A piece was out of stock when the group was recorded. Open View Details to give it once it is in stock.',
    given: 'Groups whose every student got the set, newest enrollment date first.',
};

/**
 * Free Uniforms (the enrollment promo), as a back office (new look 6 Dec
 * 2026, from the approved picture, laid out as Orders): students who enroll
 * together in a group of at least N each get one uniform set (a polo and
 * pants, or a blouse and ladies' pants or a skirt) for free. Record a group
 * and Uniform sets on top; the search with Export to Excel on its right;
 * three cards that choose the list (All Groups, Pending, All Given); one
 * line on what the list shows; the groups with View Details. Free pieces
 * leave stock as "Free (promo)", never as a sale.
 */
export default function FreeUniformsIndex({
    groups,
    summary,
    sets,
    products,
    details,
    filters,
    today,
}: {
    groups: Paginated<FreeUniformGroupRow>;
    summary: FreeUniformsSummary;
    sets: UniformSetOption[];
    products: { id: number; name: string }[];
    details?: FreeUniformGroupDetails | null;
    filters: FreeUniformFilters;
    today: string;
}) {
    const [search, setSearch] = useState(filters.search ?? '');
    const [recording, setRecording] = useState(false);
    const [managingSets, setManagingSets] = useState(false);
    const [viewingId, setViewingId] = useState<number | null>(null);
    const firstRender = useRef(true);

    const showList = (next: Partial<FreeUniformFilters>) => {
        const merged = { ...filters, ...next };
        const query: Record<string, string> = {};

        if (merged.show !== 'all') {
            query.show = merged.show;
        }

        if (merged.search) {
            query.search = merged.search;
        }

        router.get(FreeUniformController.index().url, query, {
            preserveState: true,
            preserveScroll: true,
            replace: true,
        });
    };

    // Search as the Specialist types, after a short pause.
    useEffect(() => {
        if (firstRender.current) {
            firstRender.current = false;

            return;
        }

        if (isSameSearch(search, filters.search)) {
            return;
        }

        const timer = window.setTimeout(
            () =>
                showList({
                    search: search.trim() === '' ? null : search.trim(),
                }),
            400,
        );

        return () => window.clearTimeout(timer);
        // Only the typed text should trigger a search.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [search]);

    const openDetails = (groupId: number) => {
        setViewingId(groupId);
        router.reload({ data: { details: groupId }, only: ['details'] });
    };

    return (
        <>
            <Head title="Free Uniforms" />

            <div className="space-y-4">
                <PageHeader
                    title="Free Uniforms (Promo)"
                    description={`Students who enroll together (${summary.group_size} or more) each get one free set: a polo and pants, or a blouse and ladies' pants or a skirt.`}
                    actions={
                        <div className="flex flex-wrap gap-2 lg:flex-nowrap">
                            <button
                                type="button"
                                onClick={() =>
                                    sets.length === 0
                                        ? setManagingSets(true)
                                        : setRecording(true)
                                }
                                className={`${primaryButtonClasses} whitespace-nowrap`}
                            >
                                <Plus size={18} />
                                Record a group
                            </button>
                            <button
                                type="button"
                                onClick={() => setManagingSets(true)}
                                className={`${secondaryButtonClasses} whitespace-nowrap`}
                            >
                                <Shirt size={17} />
                                Uniform sets
                            </button>
                        </div>
                    }
                />

                {sets.length === 0 && (
                    <p className="rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm leading-6 text-amber-900">
                        <span className="font-black">
                            Set up the uniform sets first.
                        </span>{' '}
                        Open Uniform sets and add each course, e.g. BSIT = BSIT
                        Blouse or BSIT Polo + BSIT Pants. Then you can record
                        groups.
                    </p>
                )}

                <section className="flex flex-col gap-2.5 rounded-2xl border border-slate-200 bg-white p-2.5 shadow-sm sm:flex-row">
                    <label className="flex h-11 flex-1 items-center gap-2 rounded-xl border border-slate-200 px-3 text-slate-400 focus-within:border-blue-400 focus-within:ring-2 focus-within:ring-blue-100">
                        <Search size={18} className="shrink-0" />
                        <input
                            type="search"
                            maxLength={120}
                            value={search}
                            onChange={(event) => setSearch(event.target.value)}
                            placeholder="Search by student name or Enrollment Form #"
                            className="w-full min-w-0 bg-transparent text-sm font-semibold text-slate-800 outline-none placeholder:font-normal placeholder:text-slate-400"
                            aria-label="Search by student name or Enrollment Form #"
                        />
                    </label>
                    <a
                        href={
                            FreeUniformController.export({
                                query: filters.search
                                    ? { search: filters.search }
                                    : {},
                            }).url
                        }
                        data-test="export-free-uniforms"
                        className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-black whitespace-nowrap text-slate-700 shadow-sm transition hover:bg-slate-50"
                    >
                        <Download size={16} />
                        Export to Excel
                    </a>
                </section>

                <section className="grid gap-3 sm:grid-cols-3">
                    {cards.map((card) => {
                        const active = filters.show === card.value;
                        const Icon = card.icon;

                        return (
                            <button
                                key={card.value}
                                type="button"
                                data-test={`card-${card.value}`}
                                // The chosen card clicked again shows every group.
                                onClick={() =>
                                    showList({
                                        show:
                                            active && card.value !== 'all'
                                                ? 'all'
                                                : card.value,
                                    })
                                }
                                aria-pressed={active}
                                className={cn(
                                    'flex items-center justify-between gap-3 rounded-2xl border bg-white px-5 py-3 text-left shadow-sm transition hover:bg-slate-50',
                                    active ? card.chosen : 'border-slate-200',
                                )}
                            >
                                <span className="flex flex-col">
                                    <span
                                        className={cn(
                                            'text-xs font-black tracking-wide uppercase',
                                            card.tone,
                                        )}
                                    >
                                        {card.label}
                                    </span>
                                    <span className="mt-0.5 text-xl font-black tracking-tight text-slate-900">
                                        {card.number(summary)}
                                    </span>
                                    <span className="text-xs font-bold text-slate-500">
                                        {card.detail(summary)}
                                    </span>
                                </span>
                                <span
                                    className={cn(
                                        'flex size-10 shrink-0 items-center justify-center rounded-xl',
                                        card.iconBox,
                                        card.tone,
                                    )}
                                >
                                    <Icon size={20} />
                                </span>
                            </button>
                        );
                    })}
                </section>

                <Panel>
                    <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-5 py-3">
                        <p className="text-sm text-slate-500">
                            {notes[filters.show]}
                        </p>
                        {filters.search && (
                            <button
                                type="button"
                                onClick={() => {
                                    setSearch('');
                                    showList({ search: null });
                                }}
                                className="ml-auto inline-flex h-9 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-black text-slate-700 shadow-sm transition hover:bg-slate-50"
                            >
                                <X size={15} />
                                Clear search
                            </button>
                        )}
                    </div>

                    <GroupsTable
                        groups={groups}
                        isFiltered={Boolean(
                            filters.search || filters.show !== 'all',
                        )}
                        onView={openDetails}
                    />
                </Panel>
            </div>

            <RecordFreeUniformGroupDialog
                open={recording}
                sets={sets}
                groupSize={summary.group_size}
                today={today}
                onClose={() => setRecording(false)}
            />

            <UniformSetsDialog
                open={managingSets}
                sets={sets}
                products={products}
                onClose={() => setManagingSets(false)}
            />

            <FreeUniformGroupDialog
                open={viewingId !== null}
                // Another group's details (from before) count as loading.
                details={
                    details === null || details?.id === viewingId
                        ? details
                        : undefined
                }
                onClose={() => setViewingId(null)}
            />
        </>
    );
}

/** The groups recorded: when, who, which sets, what is still to give. */
function GroupsTable({
    groups,
    isFiltered,
    onView,
}: {
    groups: Paginated<FreeUniformGroupRow>;
    isFiltered: boolean;
    onView: (groupId: number) => void;
}) {
    if (groups.data.length === 0) {
        return (
            <div className="px-6 py-16 text-center">
                {isFiltered ? (
                    <SearchX size={44} className="mx-auto text-slate-300" />
                ) : (
                    <Gift size={44} className="mx-auto text-slate-300" />
                )}
                <h3 className="mt-4 text-lg font-black text-slate-800">
                    {isFiltered
                        ? 'No group matches'
                        : 'No free uniforms recorded yet'}
                </h3>
                <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-500">
                    {isFiltered
                        ? 'Check the name or Enrollment Form #, or show all groups.'
                        : 'When students enroll together, use Record a group to give each of them a free set.'}
                </p>
            </div>
        );
    }

    return (
        <>
            <TableScroll stickyActions>
                <table className="w-full min-w-225">
                    <thead className="bg-slate-50">
                        <tr>
                            <TableHeading>Group</TableHeading>
                            <TableHeading>Recipients</TableHeading>
                            <TableHeading>Status</TableHeading>
                            <TableHeading>Recorded By</TableHeading>
                            <TableHeading align="right">Actions</TableHeading>
                        </tr>
                    </thead>
                    <tbody>
                        {groups.data.map((group) => (
                            <tr
                                key={group.id}
                                className="border-t border-slate-100 align-top text-sm transition hover:bg-slate-50/70"
                            >
                                <td className="px-5 py-4">
                                    <p className="font-mono font-black text-blue-700">
                                        Group #{group.id}
                                    </p>
                                    <p className="mt-0.5 text-xs text-slate-500">
                                        Enrolled{' '}
                                        {formatDateOrdered(group.enrolled_on)}
                                    </p>
                                </td>
                                {/* As on Sales Reports: the count, the sets under it; names in View Details. */}
                                <td className="px-5 py-4">
                                    <p className="font-black text-slate-900">
                                        {group.students_count}{' '}
                                        {group.students_count === 1
                                            ? 'student'
                                            : 'students'}
                                    </p>
                                    <p className="mt-0.5 text-xs font-semibold text-slate-500">
                                        {group.sets}
                                    </p>
                                </td>
                                <td className="px-5 py-4">
                                    <span
                                        className={cn(
                                            'inline-flex rounded-full px-3 py-1 text-xs font-black whitespace-nowrap',
                                            group.still_to_give > 0
                                                ? 'bg-amber-100 text-amber-800'
                                                : 'bg-emerald-100 text-emerald-800',
                                        )}
                                    >
                                        {group.still_to_give > 0
                                            ? `${group.still_to_give} pending`
                                            : 'All given'}
                                    </span>
                                </td>
                                <td className="px-5 py-4">
                                    <p className="font-semibold text-slate-700">
                                        {group.recorded_by}
                                    </p>
                                    <p className="mt-0.5 text-xs text-slate-400">
                                        {formatDateTime(group.recorded_at)}
                                    </p>
                                </td>
                                <td className="px-5 py-4 text-right">
                                    <button
                                        type="button"
                                        onClick={() => onView(group.id)}
                                        className="inline-flex h-10 items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3.5 text-sm font-black whitespace-nowrap text-blue-700 transition hover:bg-blue-100"
                                    >
                                        <Eye size={15} />
                                        View Details
                                    </button>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </TableScroll>

            <Pagination pagination={groups} itemName="groups" />
        </>
    );
}
