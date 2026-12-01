import { Head, router, useForm, usePage } from '@inertiajs/react';
import {
    ClipboardCheck,
    Eye,
    LoaderCircle,
    Pencil,
    Search,
    SearchX,
} from 'lucide-react';
import { Fragment, useEffect, useRef, useState } from 'react';
import StockCorrectionController from '@/actions/App/Http/Controllers/StockCorrectionController';
import ConfirmDialog from '@/components/confirm-dialog';
import InputError from '@/components/input-error';
import PageHeader from '@/components/page-header';
import {
    primaryButtonClassName,
    secondaryButtonClassName,
    StockDialogFooter,
    StockDialogHeader,
    StockDialogLoading,
    stockDialogClassName,
} from '@/components/stock-dialog';
import {
    StockPill,
    StockProductCells,
    stockTone,
} from '@/components/stock-product-cells';
import Pagination from '@/components/pagination';
import Panel, { TableHeading, TableScroll } from '@/components/panel';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/dialog';
import { useUnsavedChanges } from '@/hooks/use-unsaved-changes';
import { confirmLeave } from '@/lib/back-guard';
import { priceInput, wholeNumberInput } from '@/lib/number-input';
import { formatUnits } from '@/lib/units';
import { cn, isSameSearch } from '@/lib/utils';
import { groupVariants } from '@/lib/variant-groups';
import type {
    Paginated,
    StockCorrectionReasonOption,
    StockProduct,
    StockProductRow,
    StockVariant,
} from '@/types';

/** A size with what one piece last cost on the eStore (null: never delivered). */
type AdjustVariant = StockVariant & {
    last_piece_cost_centavos?: number | null;
};

type ProductStockDetails = {
    product: StockProduct;
    variants: AdjustVariant[];
};

type Opened = { product: StockProductRow; mode: 'view' | 'edit' };

const inputClasses =
    'h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-800 shadow-sm outline-none transition placeholder:font-normal placeholder:text-slate-400 focus:border-blue-400 focus:ring-2 focus:ring-blue-100 disabled:cursor-not-allowed disabled:bg-slate-50';

/**
 * Stock In > Stock Adjustments (redone 1 Dec 2026): the products with their
 * stock. View shows a product's sizes or colors and their pieces; Edit
 * adjusts several of them at once with one Reason (Other: what happened, typed). Every
 * adjustment shows in the Stock History and in Stock Movements.
 */
export default function StockAdjustments({
    products,
    filters,
    reasons,
    product_stock,
}: {
    products: Paginated<StockProductRow>;
    filters: { search: string | null };
    reasons: StockCorrectionReasonOption[];
    product_stock?: ProductStockDetails | null;
}) {
    const { errors } = usePage<{ errors: Record<string, string> }>().props;
    const [search, setSearch] = useState(filters.search ?? '');
    const [opened, setOpened] = useState<Opened | null>(null);
    const firstRender = useRef(true);

    // Search as the user types, after a short pause.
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
                router.get(
                    StockCorrectionController.index().url,
                    search.trim() === '' ? {} : { search: search.trim() },
                    {
                        preserveState: true,
                        preserveScroll: true,
                        replace: true,
                    },
                ),
            400,
        );

        return () => window.clearTimeout(timer);
        // Only the typed search starts a new search.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [search]);

    const open = (product: StockProductRow, mode: Opened['mode']) => {
        setOpened({ product, mode });
        router.reload({
            data: { product: product.id },
            only: ['product_stock'],
        });
    };

    // Another product's sizes (from before) count as loading.
    const details =
        opened && product_stock?.product.id === opened.product.id
            ? product_stock
            : null;

    return (
        <>
            <Head title="Stock Adjustments" />

            <div className="space-y-6">
                <PageHeader
                    title="Stock Adjustments"
                    description="Correct a product's stock when something goes wrong: damaged, lost or returned pieces, or a shelf count. Every adjustment is kept in the Stock History."
                />

                <Panel>
                    <div className="border-b border-slate-100 px-6 py-4">
                        <label className="flex h-11 w-full items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-slate-400 shadow-sm focus-within:border-blue-400 focus-within:ring-2 focus-within:ring-blue-100 sm:w-80">
                            <Search size={18} className="shrink-0" />
                            <input
                                type="search"
                                maxLength={120}
                                value={search}
                                onChange={(event) =>
                                    setSearch(event.target.value)
                                }
                                placeholder="Search product or item code"
                                className="w-full min-w-0 bg-transparent text-sm font-semibold text-slate-800 outline-none placeholder:font-normal placeholder:text-slate-400"
                                aria-label="Search product or item code"
                            />
                        </label>
                        <InputError className="mt-2" message={errors.search} />
                    </div>

                    {products.data.length === 0 ? (
                        <div className="px-6 py-16 text-center">
                            <SearchX
                                size={44}
                                className="mx-auto text-slate-300"
                            />
                            <p className="mt-4 text-lg font-black text-slate-800">
                                {filters.search
                                    ? 'No product matches the search'
                                    : 'No product yet'}
                            </p>
                        </div>
                    ) : (
                        <TableScroll
                            stickyActions
                            className="max-h-none [&_th]:px-4 [&_th:first-child]:px-2.5"
                        >
                            <table className="w-full min-w-180">
                                <thead className="bg-slate-50">
                                    <tr>
                                        <TableHeading>Product</TableHeading>
                                        <TableHeading>Status</TableHeading>
                                        <TableHeading align="right">
                                            Variants
                                        </TableHeading>
                                        <TableHeading align="right">
                                            Stock on Hand
                                        </TableHeading>
                                        <TableHeading align="right">
                                            Actions
                                        </TableHeading>
                                    </tr>
                                </thead>
                                <tbody>
                                    {products.data.map((product) => (
                                        <tr
                                            key={product.id}
                                            className="border-t border-slate-100 text-sm transition hover:bg-blue-50/40"
                                        >
                                            <StockProductCells
                                                product={product}
                                            />
                                            <td className="px-2.5 py-4 text-right">
                                                <div className="flex justify-end gap-2">
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            open(
                                                                product,
                                                                'view',
                                                            )
                                                        }
                                                        className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 text-sm font-black whitespace-nowrap text-blue-700 transition hover:bg-blue-100"
                                                    >
                                                        <Eye size={15} />
                                                        View
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            open(
                                                                product,
                                                                'edit',
                                                            )
                                                        }
                                                        className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#0D6EFD] px-3 text-sm font-black whitespace-nowrap text-white transition hover:bg-blue-700"
                                                    >
                                                        <Pencil size={15} />
                                                        Edit
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </TableScroll>
                    )}
                    <Pagination pagination={products} itemName="products" />
                </Panel>
            </div>

            <ViewDialog
                opened={opened?.mode === 'view' ? opened : null}
                details={details}
                onEdit={() => opened && setOpened({ ...opened, mode: 'edit' })}
                onClose={() => setOpened(null)}
            />
            <EditDialog
                opened={opened?.mode === 'edit' ? opened : null}
                details={details}
                reasons={reasons}
                onClose={() => setOpened(null)}
            />
        </>
    );
}

/** A group's heading row in the View and Edit tables, e.g. "Grade 12 (Senior High)". */
function GroupHeading({ name, colSpan }: { name: string; colSpan: number }) {
    return (
        <tr className="border-t-2 border-blue-100 bg-blue-50">
            <td
                colSpan={colSpan}
                className="px-5 py-3 text-base font-black text-blue-800"
            >
                {name}
            </td>
        </tr>
    );
}

/** A size or color's name; the product's name when it has none. */
function variantName(details: ProductStockDetails, variant: StockVariant) {
    return details.product.has_options ? variant.label : details.product.name;
}

/** View: the product's sizes or colors with their pieces. */
function ViewDialog({
    opened,
    details,
    onEdit,
    onClose,
}: {
    opened: Opened | null;
    details: ProductStockDetails | null;
    onEdit: () => void;
    onClose: () => void;
}) {
    return (
        <Dialog
            open={opened !== null}
            onOpenChange={(isOpen) => !isOpen && onClose()}
        >
            <DialogContent className={stockDialogClassName}>
                {opened && (
                    <StockDialogHeader
                        icon={Eye}
                        label="Stock on Hand"
                        product={opened.product}
                    />
                )}
                {details === null ? (
                    <StockDialogLoading text="Loading the variants…" />
                ) : (
                    <div className="min-h-0 overflow-y-auto">
                        <table className="w-full text-sm">
                            <thead className="sticky top-0 bg-slate-50">
                                <tr>
                                    <TableHeading>Variant</TableHeading>
                                    <TableHeading>Item Code</TableHeading>
                                    <TableHeading align="right">
                                        Stock on Hand
                                    </TableHeading>
                                    <TableHeading>Status</TableHeading>
                                </tr>
                            </thead>
                            <tbody>
                                {groupVariants(details.variants).map(
                                    (group) => (
                                        <Fragment key={group.name ?? 'all'}>
                                            {group.name && (
                                                <GroupHeading
                                                    name={group.name}
                                                    colSpan={4}
                                                />
                                            )}
                                            {group.items.map(
                                                ({ variant, label }) => (
                                                    <tr
                                                        key={variant.id}
                                                        className="border-t border-slate-100"
                                                    >
                                                        <td
                                                            className={cn(
                                                                'py-3 pr-5 font-bold text-slate-900',
                                                                group.name
                                                                    ? 'pl-10'
                                                                    : 'pl-5',
                                                            )}
                                                        >
                                                            {details.product
                                                                .has_options
                                                                ? label
                                                                : details
                                                                      .product
                                                                      .name}
                                                        </td>
                                                        <td className="px-5 py-3 font-mono text-xs text-slate-600">
                                                            {variant.estore_item_code ??
                                                                '—'}
                                                        </td>
                                                        <td
                                                            className={cn(
                                                                'px-5 py-3 text-right font-black whitespace-nowrap',
                                                                stockTone(
                                                                    variant,
                                                                ),
                                                            )}
                                                        >
                                                            {formatUnits(
                                                                variant.stock_on_hand,
                                                                'Piece',
                                                            )}
                                                        </td>
                                                        <td className="px-5 py-3">
                                                            <StockPill
                                                                variant={
                                                                    variant
                                                                }
                                                            />
                                                        </td>
                                                    </tr>
                                                ),
                                            )}
                                        </Fragment>
                                    ),
                                )}
                            </tbody>
                        </table>
                    </div>
                )}
                <StockDialogFooter info="Each variant's stock and reorder status">
                    <DialogClose className={secondaryButtonClassName}>
                        Close
                    </DialogClose>
                    <button
                        type="button"
                        disabled={details === null}
                        onClick={onEdit}
                        className={primaryButtonClassName}
                    >
                        <Pencil size={16} />
                        Edit
                    </button>
                </StockDialogFooter>
            </DialogContent>
        </Dialog>
    );
}

/** Edit: one Reason, a number for each size or color to adjust. */
function EditDialog({
    opened,
    details,
    reasons,
    onClose,
}: {
    opened: Opened | null;
    details: ProductStockDetails | null;
    reasons: StockCorrectionReasonOption[];
    onClose: () => void;
}) {
    return (
        <Dialog
            open={opened !== null}
            onOpenChange={(isOpen) => !isOpen && confirmLeave(onClose)}
        >
            <DialogContent className={stockDialogClassName}>
                {opened && details === null && (
                    <>
                        <StockDialogHeader
                            icon={ClipboardCheck}
                            label="Adjust Stock"
                            product={opened.product}
                        />
                        <StockDialogLoading text="Loading the variants…" />
                    </>
                )}
                {opened && details && (
                    <AdjustForm
                        key={details.product.id}
                        row={opened.product}
                        details={details}
                        reasons={reasons}
                        onClose={onClose}
                    />
                )}
            </DialogContent>
        </Dialog>
    );
}

type AdjustFormData = {
    reason: string;
    note: string;
    /** By size or color id: pieces to take out, or the count on the shelf. */
    amounts: Record<number, string>;
    /** By size or color id: pesos per piece, for a count that adds pieces. */
    costs: Record<number, string>;
};

function AdjustForm({
    row,
    details,
    reasons,
    onClose,
}: {
    /** The product's row in the list, for the pop-up's top. */
    row: StockProductRow;
    details: ProductStockDetails;
    reasons: StockCorrectionReasonOption[];
    onClose: () => void;
}) {
    const form = useForm<AdjustFormData>({
        reason: '',
        note: '',
        amounts: {},
        costs: {},
    });
    const { data, setData, processing } = form;
    const errors = form.errors as Record<string, string | undefined>;
    const reason = reasons.find((option) => option.value === data.reason);
    const [confirming, setConfirming] = useState(false);
    const unsaved = useUnsavedChanges(form.isDirty && !processing);

    // The sizes with a number, in the order they are sent (errors come back by that order).
    const typed = details.variants.filter(
        (variant) => (data.amounts[variant.id] ?? '') !== '',
    );

    const rows = details.variants.map((variant) => {
        const text = data.amounts[variant.id] ?? '';
        const index = typed.indexOf(variant);
        let after: number | null = null;
        let problem: string | null = null;

        if (reason && text !== '') {
            const amount = Number(text);

            if (reason.removes_pieces) {
                if (amount < 1) {
                    problem = 'Take out at least 1 piece.';
                } else if (amount > variant.stock_on_hand) {
                    problem = `Only ${formatUnits(variant.stock_on_hand, 'Piece')} ${variant.stock_on_hand === 1 ? 'is' : 'are'} in stock.`;
                } else {
                    after = variant.stock_on_hand - amount;
                }
            } else if (amount === variant.stock_on_hand) {
                problem = `The stock is already ${formatUnits(amount, 'Piece')}, so nothing would change.`;
            } else {
                after = amount;
            }
        }

        const addsPieces = after !== null && after > variant.stock_on_hand;
        // Added pieces take the size's last eStore price; one never delivered asks for it.
        const asksCost = addsPieces && variant.last_piece_cost_centavos == null;
        const costMissing = asksCost && !(Number(data.costs[variant.id]) > 0);

        return {
            variant,
            text,
            after,
            asksCost,
            costMissing,
            problem:
                problem ??
                (index >= 0 ? errors[`items.${index}.amount`] : undefined) ??
                null,
            costError:
                index >= 0 ? errors[`items.${index}.unit_cost`] : undefined,
        };
    });

    const toAdjust = rows.filter((row) => row.after !== null);
    // Other asks what happened; a count that goes up asks why there are more
    // pieces (at least 5 characters either way).
    const isOther = data.reason === 'other';
    const goesUp = toAdjust.some(
        (row) => (row.after ?? 0) > row.variant.stock_on_hand,
    );
    const asksNote = isOther || goesUp;
    const noteTooShort =
        asksNote && data.note.trim() !== '' && data.note.trim().length < 5;
    const canSave =
        reason !== undefined &&
        (!asksNote || data.note.trim().length >= 5) &&
        typed.length > 0 &&
        rows.every((row) => row.text === '' || row.after !== null) &&
        rows.every((row) => !row.costMissing);

    const save = () => {
        form.transform((values) => ({
            reason: values.reason,
            note: asksNote ? values.note : null,
            items: typed.map((variant) => ({
                product_variant_id: variant.id,
                amount: values.amounts[variant.id],
                unit_cost: values.costs[variant.id] ?? null,
            })),
        }));
        form.post(StockCorrectionController.store(details.product.id).url, {
            preserveScroll: true,
            onSuccess: onClose,
            onFinish: () => setConfirming(false),
        });
    };

    const summary = toAdjust
        .map(
            (row) =>
                `${variantName(details, row.variant)}: ${formatUnits(row.variant.stock_on_hand, 'Piece')} → ${formatUnits(row.after ?? 0, 'Piece')}`,
        )
        .join('; ');

    return (
        <form
            onSubmit={(event) => {
                event.preventDefault();
                setConfirming(true);
            }}
            className="flex min-h-0 flex-col"
        >
            {unsaved.prompt}
            {reason && (
                <ConfirmDialog
                    open={confirming}
                    title={`Adjust the stock of ${details.product.name}?`}
                    description={`${summary}. Reason: ${reason.label}${asksNote ? ` (${data.note.trim()})` : ''}. It is kept in the Stock History with your name. This cannot be undone.`}
                    cancelLabel="Check again"
                    confirmLabel="Save Adjustment"
                    busy={processing}
                    onConfirm={save}
                    onClose={() => setConfirming(false)}
                />
            )}
            <StockDialogHeader
                icon={ClipboardCheck}
                label="Adjust Stock"
                product={row}
            />

            <div className="space-y-5 overflow-y-auto px-6 py-5">
                <div className="grid gap-4">
                    <fieldset className="grid gap-2">
                        <legend className="mb-2 text-sm font-black text-slate-700">
                            Reason <span className="text-red-600">*</span>
                        </legend>
                        <div className="grid gap-2 sm:grid-cols-3">
                            {reasons.map((option) => (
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
                        <InputError message={errors.reason} />
                    </fieldset>
                </div>

                <section className="space-y-2">
                    <p className="text-sm font-black text-slate-700">
                        {reason === undefined
                            ? 'Variants (choose the reason first)'
                            : reason.removes_pieces
                              ? 'Pieces to take out, only for the variants to adjust'
                              : 'The count on the shelf, only for the variants to adjust'}
                    </p>
                    <div className="overflow-hidden rounded-2xl border border-slate-200">
                        <table className="w-full text-sm">
                            <thead className="bg-slate-50">
                                <tr>
                                    <TableHeading>Variant</TableHeading>
                                    <TableHeading align="right">
                                        Stock on Hand
                                    </TableHeading>
                                    <TableHeading align="right">
                                        {reason?.removes_pieces === false
                                            ? 'Count on Shelf'
                                            : 'Take Out'}
                                    </TableHeading>
                                    <TableHeading align="right">
                                        After
                                    </TableHeading>
                                </tr>
                            </thead>
                            <tbody>
                                {groupVariants(
                                    rows.map((row) => ({
                                        label: row.variant.label,
                                        choices: row.variant.choices,
                                        row,
                                    })),
                                ).map((group) => (
                                    <Fragment key={group.name ?? 'all'}>
                                        {group.name && (
                                            <GroupHeading
                                                name={group.name}
                                                colSpan={4}
                                            />
                                        )}
                                        {group.items.map(
                                            ({ variant: { row }, label }) => (
                                                <tr
                                                    key={row.variant.id}
                                                    className="border-t border-slate-100 align-top"
                                                >
                                                    <td
                                                        className={cn(
                                                            'py-3 pr-5',
                                                            group.name
                                                                ? 'pl-10'
                                                                : 'pl-5',
                                                        )}
                                                    >
                                                        <p className="font-bold text-slate-900">
                                                            {details.product
                                                                .has_options
                                                                ? label
                                                                : details
                                                                      .product
                                                                      .name}
                                                        </p>
                                                        {row.variant
                                                            .estore_item_code && (
                                                            <p className="font-mono text-xs text-slate-500">
                                                                {
                                                                    row.variant
                                                                        .estore_item_code
                                                                }
                                                            </p>
                                                        )}
                                                    </td>
                                                    <td className="px-5 py-3 text-right font-bold whitespace-nowrap text-slate-700">
                                                        {formatUnits(
                                                            row.variant
                                                                .stock_on_hand,
                                                            'Piece',
                                                        )}
                                                    </td>
                                                    <td className="w-40 px-5 py-2">
                                                        <input
                                                            value={row.text}
                                                            disabled={
                                                                reason ===
                                                                undefined
                                                            }
                                                            onChange={(event) =>
                                                                setData(
                                                                    'amounts',
                                                                    {
                                                                        ...data.amounts,
                                                                        [row
                                                                            .variant
                                                                            .id]:
                                                                            wholeNumberInput(
                                                                                event
                                                                                    .target
                                                                                    .value,
                                                                                1000000,
                                                                            ),
                                                                    },
                                                                )
                                                            }
                                                            inputMode="numeric"
                                                            placeholder="—"
                                                            aria-label={`${reason?.removes_pieces === false ? 'Count on shelf' : 'Pieces to take out'} of ${variantName(details, row.variant)}`}
                                                            className={cn(
                                                                inputClasses,
                                                                'h-10 text-right',
                                                                row.problem &&
                                                                    'border-red-300',
                                                            )}
                                                        />
                                                        {row.asksCost && (
                                                            <label className="mt-2 grid gap-1">
                                                                <span className="text-xs font-bold text-slate-600">
                                                                    Never
                                                                    delivered:
                                                                    eStore price
                                                                    per piece
                                                                </span>
                                                                <input
                                                                    value={
                                                                        data
                                                                            .costs[
                                                                            row
                                                                                .variant
                                                                                .id
                                                                        ] ?? ''
                                                                    }
                                                                    onChange={(
                                                                        event,
                                                                    ) =>
                                                                        setData(
                                                                            'costs',
                                                                            {
                                                                                ...data.costs,
                                                                                [row
                                                                                    .variant
                                                                                    .id]:
                                                                                    priceInput(
                                                                                        event
                                                                                            .target
                                                                                            .value,
                                                                                    ),
                                                                            },
                                                                        )
                                                                    }
                                                                    inputMode="decimal"
                                                                    placeholder="₱0.00"
                                                                    className={cn(
                                                                        inputClasses,
                                                                        'h-10 text-right',
                                                                        row.costError &&
                                                                            'border-red-300',
                                                                    )}
                                                                />
                                                            </label>
                                                        )}
                                                        <InputError
                                                            className="mt-1 text-right"
                                                            message={
                                                                row.problem ??
                                                                row.costError
                                                            }
                                                        />
                                                    </td>
                                                    <td className="px-5 py-3 text-right font-black whitespace-nowrap">
                                                        {row.after === null ? (
                                                            <span className="text-slate-300">
                                                                —
                                                            </span>
                                                        ) : (
                                                            <span
                                                                className={
                                                                    row.after >
                                                                    row.variant
                                                                        .stock_on_hand
                                                                        ? 'text-emerald-700'
                                                                        : 'text-red-600'
                                                                }
                                                            >
                                                                {formatUnits(
                                                                    row.after,
                                                                    'Piece',
                                                                )}
                                                            </span>
                                                        )}
                                                    </td>
                                                </tr>
                                            ),
                                        )}
                                    </Fragment>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    <InputError message={errors.items} />
                </section>

                {asksNote && (
                    <label className="grid gap-1.5">
                        <span className="text-sm font-black text-slate-700">
                            {goesUp
                                ? 'Why are there more pieces?'
                                : 'Describe what happened'}{' '}
                            <span className="text-red-600">*</span>
                        </span>
                        <input
                            value={data.note}
                            onChange={(event) =>
                                setData('note', event.target.value)
                            }
                            maxLength={200}
                            placeholder={
                                goesUp
                                    ? 'e.g. Found 1 in the back room'
                                    : 'e.g. Found 2 mixed up with another size'
                            }
                            className={cn(
                                inputClasses,
                                (noteTooShort || errors.note) &&
                                    'border-red-300',
                            )}
                        />
                        <InputError
                            message={
                                noteTooShort
                                    ? 'Write at least 5 characters.'
                                    : errors.note
                            }
                        />
                    </label>
                )}
            </div>

            <StockDialogFooter
                info={
                    toAdjust.length === 0
                        ? 'Nothing to adjust yet'
                        : `${toAdjust.length} ${toAdjust.length === 1 ? 'variant' : 'variants'} to adjust`
                }
            >
                <DialogClose className={secondaryButtonClassName}>
                    Cancel
                </DialogClose>
                <button
                    type="submit"
                    disabled={processing || !canSave}
                    className={primaryButtonClassName}
                >
                    {processing ? (
                        <LoaderCircle size={16} className="animate-spin" />
                    ) : (
                        <ClipboardCheck size={16} />
                    )}
                    Save Adjustment
                </button>
            </StockDialogFooter>
        </form>
    );
}
