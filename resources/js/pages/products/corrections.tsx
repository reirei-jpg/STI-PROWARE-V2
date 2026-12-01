import { Head, Link, router, useForm } from '@inertiajs/react';
import {
    ArrowRight,
    ClipboardCheck,
    Eye,
    LoaderCircle,
    Pencil,
    Plus,
    Search,
    X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import ProductStockController from '@/actions/App/Http/Controllers/ProductStockController';
import StockCorrectionController from '@/actions/App/Http/Controllers/StockCorrectionController';
import CorrectStockDialog from '@/components/correct-stock-dialog';
import InputError from '@/components/input-error';
import PageHeader from '@/components/page-header';
import Pagination from '@/components/pagination';
import Panel, { TableHeading, TableScroll } from '@/components/panel';
import {
    Dialog,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { useUnsavedChanges } from '@/hooks/use-unsaved-changes';
import { confirmLeave } from '@/lib/back-guard';
import { formatDateTime, formatPeso } from '@/lib/format';
import { formatUnits } from '@/lib/units';
import { cn, isSameSearch } from '@/lib/utils';
import type {
    Paginated,
    StockCorrectionReasonOption,
    StockCorrectionRow,
    StockProduct,
    StockVariant,
} from '@/types';

type Filters = { search: string | null; reason: string | null };

/** V1's colors: red pieces lost, blue a count, slate the rest. */
const kindClasses: Record<string, string> = {
    damaged: 'bg-red-100 text-red-700',
    lost: 'bg-red-100 text-red-700',
    returned_to_head_office: 'bg-amber-100 text-amber-800',
    recount: 'bg-blue-100 text-blue-700',
    given_free: 'bg-emerald-100 text-emerald-700',
    other: 'bg-slate-100 text-slate-700',
};

/**
 * Products > Corrections (25 Nov 2026): every stock correction of every
 * product, newest first. Add Correction (choose the product, then the same
 * pop-up as Correct stock, with the reason typed), Edit (only the kind and
 * the reason; the pieces never change, a wrong count gets a new
 * correction) and View.
 */
export default function StockCorrections({
    corrections,
    filters,
    reasons,
    kinds,
    products,
    add_stock,
}: {
    corrections: Paginated<StockCorrectionRow>;
    filters: Filters;
    reasons: StockCorrectionReasonOption[];
    kinds: { value: string; label: string }[];
    /** Loaded when Add Correction opens. */
    products?: { id: number; name: string }[];
    /** The product chosen in Add Correction: its sizes and stock. */
    add_stock?: { product: StockProduct; variants: StockVariant[] } | null;
}) {
    const [search, setSearch] = useState(filters.search ?? '');
    const [viewing, setViewing] = useState<StockCorrectionRow | null>(null);
    const [editing, setEditing] = useState<StockCorrectionRow | null>(null);
    const [choosing, setChoosing] = useState(false);
    const [addingId, setAddingId] = useState<number | null>(null);
    const firstRender = useRef(true);

    const show = (next: Partial<Filters>) => {
        const merged = { ...filters, ...next };
        const query: Record<string, string> = {};

        if (merged.search) {
            query.search = merged.search;
        }

        if (merged.reason) {
            query.reason = merged.reason;
        }

        router.get(StockCorrectionController.index().url, query, {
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
            () => show({ search: search.trim() === '' ? null : search.trim() }),
            400,
        );

        return () => window.clearTimeout(timer);
        // Only the typed search starts a new search.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [search]);

    const openAdd = () => {
        setChoosing(true);

        if (products === undefined) {
            router.reload({ only: ['products'] });
        }
    };

    const chooseProduct = (productId: number) => {
        setChoosing(false);
        setAddingId(productId);
        router.reload({ only: ['add_stock'], data: { add: productId } });
    };

    const adding =
        addingId !== null && add_stock?.product.id === addingId
            ? add_stock
            : null;

    return (
        <>
            <Head title="Stock Adjustments" />

            <div className="space-y-6">
                <PageHeader
                    title="Stock Adjustments"
                    description="Every stock adjustment: damaged, lost or returned pieces, and shelf counts, with the reason and who made it."
                    actions={
                        <button
                            type="button"
                            onClick={openAdd}
                            className="inline-flex items-center gap-2 rounded-xl bg-[#0D6EFD] px-4 py-2.5 text-sm font-black text-white shadow-sm transition hover:bg-blue-700"
                        >
                            <Plus size={17} />
                            Add Adjustment
                        </button>
                    }
                />

                <Panel>
                    <div className="flex flex-col gap-3 border-b border-slate-100 px-6 py-4 lg:flex-row lg:items-center lg:justify-between">
                        <label className="flex items-center gap-2 text-sm font-black text-slate-700">
                            Kind
                            <select
                                value={filters.reason ?? ''}
                                onChange={(event) =>
                                    show({
                                        reason:
                                            event.target.value === ''
                                                ? null
                                                : event.target.value,
                                    })
                                }
                                className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-800 shadow-sm outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
                            >
                                <option value="">All kinds</option>
                                {kinds.map((kind) => (
                                    <option key={kind.value} value={kind.value}>
                                        {kind.label}
                                    </option>
                                ))}
                            </select>
                        </label>
                        <label className="flex h-11 w-full items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-slate-400 shadow-sm focus-within:border-blue-400 focus-within:ring-2 focus-within:ring-blue-100 lg:w-80">
                            <Search size={18} className="shrink-0" />
                            <input
                                type="search"
                                maxLength={120}
                                value={search}
                                onChange={(event) =>
                                    setSearch(event.target.value)
                                }
                                placeholder="Search product, item code or reason"
                                className="w-full min-w-0 bg-transparent text-sm font-semibold text-slate-800 outline-none placeholder:font-normal placeholder:text-slate-400"
                                aria-label="Search product, item code or reason"
                            />
                        </label>
                    </div>

                    {corrections.data.length === 0 ? (
                        <div className="px-6 py-16 text-center">
                            <ClipboardCheck
                                size={44}
                                className="mx-auto text-slate-300"
                            />
                            <p className="mt-4 text-lg font-black text-slate-800">
                                {filters.search || filters.reason
                                    ? 'No adjustment matches'
                                    : 'No stock has been adjusted yet'}
                            </p>
                        </div>
                    ) : (
                        <TableScroll stickyActions>
                            <table className="w-full min-w-240">
                                <thead className="bg-slate-50">
                                    <tr>
                                        <TableHeading>Date</TableHeading>
                                        <TableHeading>Item</TableHeading>
                                        <TableHeading>Kind</TableHeading>
                                        <TableHeading align="right">
                                            Change
                                        </TableHeading>
                                        <TableHeading align="right">
                                            Stock
                                        </TableHeading>
                                        <TableHeading>Reason</TableHeading>
                                        <TableHeading>Recorded By</TableHeading>
                                        <TableHeading align="right">
                                            Actions
                                        </TableHeading>
                                    </tr>
                                </thead>
                                <tbody>
                                    {corrections.data.map((row) => (
                                        <tr
                                            key={row.id}
                                            onClick={() => setViewing(row)}
                                            className="cursor-pointer border-t border-slate-100 text-sm transition hover:bg-slate-50"
                                        >
                                            <td className="px-5 py-4 whitespace-nowrap text-slate-700">
                                                {formatDateTime(row.created_at)}
                                            </td>
                                            <td className="px-5 py-4">
                                                <p className="min-w-40 font-black text-slate-900">
                                                    {row.product_name}
                                                    {row.variant_label && (
                                                        <span className="font-bold text-slate-600">
                                                            {' '}
                                                            ·{' '}
                                                            {row.variant_label}
                                                        </span>
                                                    )}
                                                </p>
                                                {row.item_code && (
                                                    <p className="mt-0.5 font-mono text-xs text-slate-500">
                                                        {row.item_code}
                                                    </p>
                                                )}
                                            </td>
                                            <td className="px-5 py-4">
                                                <KindPill row={row} />
                                            </td>
                                            <td
                                                className={cn(
                                                    'px-5 py-4 text-right text-base font-black whitespace-nowrap',
                                                    row.quantity < 0
                                                        ? 'text-red-600'
                                                        : 'text-emerald-700',
                                                )}
                                            >
                                                {change(row.quantity)}
                                            </td>
                                            <td className="px-5 py-4 text-right whitespace-nowrap text-slate-700">
                                                {row.balance_before} →{' '}
                                                <span className="font-black text-slate-900">
                                                    {formatUnits(
                                                        row.balance_after,
                                                        'Piece',
                                                    )}
                                                </span>
                                            </td>
                                            <td className="px-5 py-4 text-slate-600">
                                                <p className="line-clamp-2 min-w-44">
                                                    {row.note ?? '—'}
                                                </p>
                                                {row.edited_at && (
                                                    <p className="text-xs text-slate-400">
                                                        Edited
                                                    </p>
                                                )}
                                            </td>
                                            <td className="px-5 py-4 whitespace-nowrap text-slate-700">
                                                {row.recorded_by ?? '—'}
                                            </td>
                                            <td className="px-5 py-4 text-right">
                                                <div className="flex justify-end gap-2">
                                                    <button
                                                        type="button"
                                                        onClick={(event) => {
                                                            event.stopPropagation();
                                                            setViewing(row);
                                                        }}
                                                        className="inline-flex h-10 items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3.5 text-sm font-black text-blue-700 transition hover:bg-blue-100"
                                                    >
                                                        <Eye size={15} />
                                                        View
                                                    </button>
                                                    {row.can_edit && (
                                                        <button
                                                            type="button"
                                                            onClick={(
                                                                event,
                                                            ) => {
                                                                event.stopPropagation();
                                                                setEditing(row);
                                                            }}
                                                            className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-black text-slate-700 transition hover:bg-slate-50"
                                                        >
                                                            <Pencil size={15} />
                                                            Edit
                                                        </button>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </TableScroll>
                    )}
                    <Pagination
                        pagination={corrections}
                        itemName="corrections"
                    />
                </Panel>
            </div>

            <ViewCorrectionDialog
                row={viewing}
                onClose={() => setViewing(null)}
                onEdit={(row) => {
                    setViewing(null);
                    setEditing(row);
                }}
            />
            <EditCorrectionDialog
                row={editing}
                reasons={reasons}
                onClose={() => setEditing(null)}
            />
            <ChooseProductDialog
                open={choosing}
                products={products}
                onChoose={chooseProduct}
                onClose={() => setChoosing(false)}
            />
            {addingId !== null && adding === null && (
                <LoadingOverlay onClose={() => setAddingId(null)} />
            )}
            {adding && (
                <CorrectStockDialog
                    open
                    product={adding.product}
                    variants={adding.variants}
                    reasons={reasons}
                    initialVariantId={null}
                    saveUrl={StockCorrectionController.store().url}
                    reasonRequired
                    onClose={() => setAddingId(null)}
                />
            )}
        </>
    );
}

/** "+3 pcs" or "−5 pcs". */
function change(quantity: number): string {
    return `${quantity > 0 ? '+' : '−'}${formatUnits(Math.abs(quantity), 'Piece')}`;
}

function KindPill({ row }: { row: StockCorrectionRow }) {
    return (
        <span
            className={cn(
                'inline-flex rounded-full px-2.5 py-1 text-xs font-black whitespace-nowrap',
                kindClasses[row.reason ?? 'other'] ??
                    'bg-slate-100 text-slate-700',
            )}
        >
            {row.reason_label ?? 'Adjustment'}
        </span>
    );
}

/** While the chosen product's sizes load. */
function LoadingOverlay({ onClose }: { onClose: () => void }) {
    return (
        <Dialog open onOpenChange={(open) => !open && onClose()}>
            <DialogContent className="max-w-sm rounded-3xl border-slate-200">
                <DialogTitle className="sr-only">Add Adjustment</DialogTitle>
                <DialogDescription className="flex flex-col items-center gap-3 py-6 text-sm font-bold text-slate-500">
                    <LoaderCircle
                        size={28}
                        className="animate-spin text-blue-600"
                    />
                    Loading the product's sizes…
                </DialogDescription>
            </DialogContent>
        </Dialog>
    );
}

/** Add Correction, step 1: which product (search by name). */
function ChooseProductDialog({
    open,
    products,
    onChoose,
    onClose,
}: {
    open: boolean;
    products: { id: number; name: string }[] | undefined;
    onChoose: (productId: number) => void;
    onClose: () => void;
}) {
    const [query, setQuery] = useState('');
    const matches = useMemo(
        () =>
            (products ?? []).filter((product) =>
                product.name.toLowerCase().includes(query.trim().toLowerCase()),
            ),
        [products, query],
    );

    return (
        <Dialog
            open={open}
            onOpenChange={(isOpen) => {
                if (!isOpen) {
                    setQuery('');
                    onClose();
                }
            }}
        >
            <DialogContent className="flex max-h-[85vh] max-w-lg flex-col gap-0 overflow-hidden rounded-3xl border-slate-200 p-0 [&>button:last-child]:hidden">
                <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-6 py-5">
                    <div>
                        <DialogTitle className="text-lg font-black text-slate-900">
                            Add Adjustment
                        </DialogTitle>
                        <DialogDescription className="text-sm text-slate-500">
                            Choose the product whose stock to correct.
                        </DialogDescription>
                    </div>
                    <DialogClose className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-400 transition hover:bg-slate-100 hover:text-slate-700">
                        <X size={20} />
                        <span className="sr-only">Close</span>
                    </DialogClose>
                </div>
                <div className="border-b border-slate-100 px-6 py-3">
                    <label className="flex h-11 w-full items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-slate-400 shadow-sm focus-within:border-blue-400 focus-within:ring-2 focus-within:ring-blue-100">
                        <Search size={18} className="shrink-0" />
                        <input
                            type="search"
                            value={query}
                            onChange={(event) => setQuery(event.target.value)}
                            maxLength={120}
                            placeholder="Search product"
                            autoFocus
                            className="w-full min-w-0 bg-transparent text-sm font-semibold text-slate-800 outline-none placeholder:font-normal placeholder:text-slate-400"
                            aria-label="Search product"
                        />
                    </label>
                </div>
                <div className="min-h-0 overflow-y-auto px-3 py-2">
                    {products === undefined ? (
                        <p className="flex items-center justify-center gap-2 py-10 text-sm font-bold text-slate-500">
                            <LoaderCircle
                                size={20}
                                className="animate-spin text-blue-600"
                            />
                            Loading the products…
                        </p>
                    ) : matches.length === 0 ? (
                        <p className="py-10 text-center text-sm font-bold text-slate-500">
                            No product matches “{query.trim()}”.
                        </p>
                    ) : (
                        matches.map((product) => (
                            <button
                                key={product.id}
                                type="button"
                                onClick={() => {
                                    setQuery('');
                                    onChoose(product.id);
                                }}
                                className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-3 text-left text-sm font-bold text-slate-800 transition hover:bg-blue-50 hover:text-blue-800"
                            >
                                {product.name}
                                <ArrowRight
                                    size={16}
                                    className="shrink-0 text-slate-400"
                                />
                            </button>
                        ))
                    )}
                </div>
            </DialogContent>
        </Dialog>
    );
}

/** One correction in full. */
function ViewCorrectionDialog({
    row,
    onClose,
    onEdit,
}: {
    row: StockCorrectionRow | null;
    onClose: () => void;
    onEdit: (row: StockCorrectionRow) => void;
}) {
    return (
        <Dialog open={row !== null} onOpenChange={(open) => !open && onClose()}>
            <DialogContent className="max-w-lg gap-0 rounded-3xl border-slate-200 p-0 [&>button:last-child]:hidden">
                {row && (
                    <>
                        <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-6 py-5">
                            <div>
                                <DialogTitle className="text-lg font-black text-slate-900">
                                    {row.product_name}
                                    {row.variant_label
                                        ? ` · ${row.variant_label}`
                                        : ''}
                                </DialogTitle>
                                <DialogDescription className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-500">
                                    <KindPill row={row} />
                                    {formatDateTime(row.created_at)}
                                </DialogDescription>
                            </div>
                            <DialogClose className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-400 transition hover:bg-slate-100 hover:text-slate-700">
                                <X size={20} />
                                <span className="sr-only">Close</span>
                            </DialogClose>
                        </div>

                        <dl className="divide-y divide-slate-100 px-6 py-2 text-sm">
                            {row.item_code && (
                                <Fact label="Item code">
                                    <span className="font-mono">
                                        {row.item_code}
                                    </span>
                                </Fact>
                            )}
                            <Fact label="Change">{change(row.quantity)}</Fact>
                            <Fact label="Stock">
                                {formatUnits(row.balance_before, 'Piece')} →{' '}
                                {formatUnits(row.balance_after, 'Piece')}
                            </Fact>
                            {row.cost_centavos !== null && (
                                <Fact label="eStore cost of the added pieces">
                                    {formatPeso(row.cost_centavos)}
                                </Fact>
                            )}
                            <Fact label="Reason">{row.note ?? '—'}</Fact>
                            <Fact label="Recorded by">
                                {row.recorded_by ?? '—'}
                            </Fact>
                            {row.edited_at && (
                                <Fact label="Last edited">
                                    {row.edited_by ?? '—'} ·{' '}
                                    {formatDateTime(row.edited_at)}
                                </Fact>
                            )}
                        </dl>

                        <div className="flex flex-wrap justify-end gap-3 border-t border-slate-100 px-6 py-4">
                            <Link
                                href={ProductStockController.index(
                                    row.product_id,
                                )}
                                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-black text-slate-700 transition hover:bg-slate-50"
                            >
                                Open Stock History
                            </Link>
                            {row.can_edit && (
                                <button
                                    type="button"
                                    onClick={() => onEdit(row)}
                                    className="inline-flex items-center gap-2 rounded-xl bg-[#0D6EFD] px-5 py-3 text-sm font-black text-white shadow-sm transition hover:bg-blue-700"
                                >
                                    <Pencil size={16} />
                                    Edit
                                </button>
                            )}
                        </div>
                    </>
                )}
            </DialogContent>
        </Dialog>
    );
}

/**
 * Edit: the kind and the typed reason only. One that added pieces can
 * only be a Recount or Other.
 */
function EditCorrectionDialog({
    row,
    reasons,
    onClose,
}: {
    row: StockCorrectionRow | null;
    reasons: StockCorrectionReasonOption[];
    onClose: () => void;
}) {
    return (
        <Dialog
            open={row !== null}
            onOpenChange={(open) => !open && confirmLeave(onClose)}
        >
            <DialogContent className="max-w-lg gap-0 rounded-3xl border-slate-200 p-0 [&>button:last-child]:hidden">
                {row && (
                    <EditForm row={row} reasons={reasons} onClose={onClose} />
                )}
            </DialogContent>
        </Dialog>
    );
}

function EditForm({
    row,
    reasons,
    onClose,
}: {
    row: StockCorrectionRow;
    reasons: StockCorrectionReasonOption[];
    onClose: () => void;
}) {
    const form = useForm({ reason: row.reason ?? '', note: row.note ?? '' });
    const { data, setData, processing, errors } = form;
    // Pieces added can only be a count (Recount or Other).
    const kinds = reasons.filter(
        (reason) => row.quantity < 0 || !reason.removes_pieces,
    );
    const note = data.note.trim();
    const noteProblem =
        note === ''
            ? null
            : note.length < 5
              ? 'Write at least 5 characters.'
              : null;
    const unsaved = useUnsavedChanges(form.isDirty && !processing);

    const save = () =>
        form.patch(StockCorrectionController.update(row.id).url, {
            preserveScroll: true,
            onSuccess: onClose,
        });

    return (
        <form
            onSubmit={(event) => {
                event.preventDefault();
                save();
            }}
        >
            {unsaved.prompt}
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-6 py-5">
                <div>
                    <DialogTitle className="text-lg font-black text-slate-900">
                        Edit Adjustment
                    </DialogTitle>
                    <DialogDescription className="text-sm text-slate-500">
                        {row.product_name}
                        {row.variant_label
                            ? ` · ${row.variant_label}`
                            : ''} ·{' '}
                        {change(row.quantity)} on{' '}
                        {formatDateTime(row.created_at)}
                    </DialogDescription>
                </div>
                <DialogClose className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-400 transition hover:bg-slate-100 hover:text-slate-700">
                    <X size={20} />
                    <span className="sr-only">Close</span>
                </DialogClose>
            </div>

            <div className="space-y-5 px-6 py-5">
                <p className="rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-600">
                    The pieces cannot be changed. If the count was wrong, add a
                    new adjustment.
                </p>

                <section className="space-y-2">
                    <p className="text-sm font-black text-slate-700">
                        Kind <span className="text-red-600">*</span>
                    </p>
                    <div className="grid gap-2 sm:grid-cols-2">
                        {kinds.map((option) => (
                            <label
                                key={option.value}
                                className={cn(
                                    'flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-bold transition',
                                    data.reason === option.value
                                        ? 'border-[#0D6EFD] bg-blue-50 text-blue-800'
                                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300',
                                )}
                            >
                                <input
                                    type="radio"
                                    name="reason"
                                    checked={data.reason === option.value}
                                    onChange={() =>
                                        setData('reason', option.value)
                                    }
                                    className="h-4 w-4 shrink-0 accent-[#0D6EFD]"
                                />
                                {option.label}
                            </label>
                        ))}
                    </div>
                    {row.quantity > 0 && (
                        <p className="text-xs text-slate-500">
                            Pieces were added, so it can only be Recount or
                            Other.
                        </p>
                    )}
                    <InputError message={errors.reason} />
                </section>

                <label className="grid gap-1.5">
                    <span className="text-sm font-black text-slate-700">
                        Reason <span className="text-red-600">*</span>
                    </span>
                    <textarea
                        value={data.note}
                        onChange={(event) =>
                            setData('note', event.target.value)
                        }
                        maxLength={200}
                        rows={3}
                        placeholder="Write what happened"
                        className={cn(
                            'w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-800 shadow-sm outline-none placeholder:font-normal placeholder:text-slate-400 focus:border-blue-400 focus:ring-2 focus:ring-blue-100',
                            (noteProblem || errors.note) && 'border-red-300',
                        )}
                    />
                    <span className="text-xs text-slate-500">
                        {data.note.length} / 200
                    </span>
                    <InputError message={noteProblem ?? errors.note} />
                </label>
            </div>

            <div className="flex justify-end gap-3 border-t border-slate-100 px-6 py-4">
                <DialogClose className="rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-black text-slate-700 transition hover:bg-slate-50">
                    Cancel
                </DialogClose>
                <button
                    type="submit"
                    disabled={
                        processing ||
                        !form.isDirty ||
                        data.reason === '' ||
                        note === '' ||
                        noteProblem !== null
                    }
                    className="inline-flex items-center gap-2 rounded-xl bg-[#0D6EFD] px-5 py-3 text-sm font-black text-white shadow-lg shadow-blue-500/20 transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                    {processing ? (
                        <LoaderCircle size={17} className="animate-spin" />
                    ) : (
                        <ClipboardCheck size={17} />
                    )}
                    Save Changes
                </button>
            </div>
        </form>
    );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div className="flex items-start justify-between gap-4 py-2.5">
            <dt className="text-slate-500">{label}</dt>
            <dd className="text-right font-bold text-slate-900">{children}</dd>
        </div>
    );
}
