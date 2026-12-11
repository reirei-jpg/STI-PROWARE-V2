import { Head, router, useForm, usePage } from '@inertiajs/react';
import {
    Boxes,
    CircleAlert,
    ClipboardCheck,
    Eye,
    LoaderCircle,
    Pencil,
    Save,
    SearchX,
} from 'lucide-react';
import { Fragment, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import StockCorrectionController from '@/actions/App/Http/Controllers/StockCorrectionController';
import ConfirmDialog from '@/components/confirm-dialog';
import InputError from '@/components/input-error';
import {
    BOX,
    LINE_BUTTON,
    NothingHere,
    PageTop,
    SearchBar,
    SOLID_BUTTON,
    StatusTag,
} from '@/components/new-look';
import type { StatusTone } from '@/components/new-look';
import {
    GroupRow,
    WINDOW,
    WindowFailed,
    WindowLoading,
    WindowTable,
    WindowTop,
} from '@/components/new-look-window';
import Pagination from '@/components/pagination';
import { TableScroll } from '@/components/panel';
import { deliveryInputClasses } from '@/components/record-delivery-parts';
import RequiredLabel from '@/components/required-label';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/dialog';
import { useUnsavedChanges } from '@/hooks/use-unsaved-changes';
import { confirmLeave } from '@/lib/back-guard';
import { priceInput, wholeNumberInput } from '@/lib/number-input';
import { formatUnits } from '@/lib/units';
import { cn, isSameSearch } from '@/lib/utils';
import { groupVariants } from '@/lib/variant-groups';
import type {
    Paginated,
    ProductStatus,
    ReorderView,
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

/**
 * The sizes of the product opened. They are kept here, since the page's own
 * `product_stock` is gone once an adjustment is sent: a refused one would
 * otherwise lose what was typed.
 */
type Loaded = {
    productId: number;
    details: ProductStockDetails | null;
    failed: boolean;
};

const SEARCH_LABEL = 'Search product or item code';

const productTones: Record<ProductStatus, StatusTone> = {
    draft: 'grey',
    preorder: 'amber',
    available: 'green',
    on_sale: 'red',
};

const reorderTones: Record<ReorderView['status'], StatusTone> = {
    out_of_stock: 'red',
    reorder: 'amber',
    on_order: 'blue',
    ok: 'green',
};

const counted = (count: number, one: string, many: string) =>
    `${count.toLocaleString('en-PH')} ${count === 1 ? one : many}`;

/**
 * Stock In > Stock Adjustments (the new look, 11 Dec 2026, from the approved
 * pictures): the products with their stock. View shows a product's sizes or
 * colors and their pieces; Edit adjusts several of them at once with one
 * Reason (Other: what happened, typed). Every adjustment shows in the Stock
 * History and in Stock Movements.
 */
export default function StockAdjustments({
    products,
    filters,
    reasons,
}: {
    products: Paginated<StockProductRow>;
    filters: { search: string | null };
    reasons: StockCorrectionReasonOption[];
}) {
    const { errors } = usePage<{ errors: Record<string, string> }>().props;
    const [search, setSearch] = useState(filters.search ?? '');
    const [searching, setSearching] = useState(false);
    const [opened, setOpened] = useState<Opened | null>(null);
    const [loaded, setLoaded] = useState<Loaded | null>(null);
    const firstRender = useRef(true);

    const show = (typed: string) =>
        router.get(
            StockCorrectionController.index().url,
            typed.trim() === '' ? {} : { search: typed.trim() },
            {
                preserveState: true,
                preserveScroll: true,
                replace: true,
                onStart: () => setSearching(true),
                onFinish: () => setSearching(false),
            },
        );

    // Search as the user types, after a short pause.
    useEffect(() => {
        if (firstRender.current) {
            firstRender.current = false;

            return;
        }

        if (isSameSearch(search, filters.search)) {
            return;
        }

        const timer = window.setTimeout(() => show(search), 400);

        return () => window.clearTimeout(timer);
        // Only the typed search starts a new search.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [search]);

    const load = (productId: number) => {
        const finished = (details: ProductStockDetails | null) =>
            setLoaded((current) =>
                // Another product may have been opened meanwhile.
                current?.productId === productId
                    ? {
                          productId,
                          details: details ?? current.details,
                          failed: details === null && current.details === null,
                      }
                    : current,
            );
        const failed = () => {
            finished(null);

            return false;
        };

        router.reload({
            data: { product: productId },
            only: ['product_stock'],
            onSuccess: (page) =>
                finished(
                    (page.props.product_stock ??
                        null) as ProductStockDetails | null,
                ),
            onHttpException: failed,
            onNetworkError: failed,
        });
    };

    const loadNew = (productId: number) => {
        setLoaded({ productId, details: null, failed: false });
        load(productId);
    };

    const open = (product: StockProductRow, mode: Opened['mode']) => {
        setOpened({ product, mode });
        loadNew(product.id);
    };

    const details = loaded?.details ?? null;
    const failed = loaded?.failed ?? false;
    const retry = () => opened && loadNew(opened.product.id);

    return (
        <>
            <Head title="Stock Adjustments" />

            <div className="space-y-3.5">
                <PageTop title="Stock Adjustments" />

                <section className={BOX}>
                    <div className="space-y-3 px-4.5 py-3">
                        <SearchBar
                            value={search}
                            onChange={setSearch}
                            loading={searching}
                            found={
                                isSameSearch(search, filters.search)
                                    ? products.total
                                    : null
                            }
                            maxLength={120}
                            placeholder={SEARCH_LABEL}
                            label={SEARCH_LABEL}
                        />
                        <InputError message={errors.search} />
                    </div>

                    <div
                        aria-busy={searching}
                        className={cn(
                            'overflow-hidden rounded-b-[21px] border-t border-slate-200 transition-opacity',
                            searching && 'pointer-events-none opacity-50',
                        )}
                    >
                        {products.data.length === 0 ? (
                            filters.search ? (
                                <NothingHere
                                    icon={SearchX}
                                    title={`No products match "${filters.search}"`}
                                    detail="Check the product name or item code typed."
                                >
                                    <button
                                        type="button"
                                        data-test="clear-search"
                                        onClick={() => {
                                            setSearch('');
                                            show('');
                                        }}
                                        className={cn(
                                            SOLID_BUTTON,
                                            'mt-4 h-9 px-3.75 text-sm',
                                        )}
                                    >
                                        Clear search
                                    </button>
                                </NothingHere>
                            ) : (
                                <NothingHere
                                    icon={Boxes}
                                    title="No products yet"
                                    detail="A product appears here once it is added in All Products."
                                />
                            )
                        ) : (
                            <ProductList products={products} onOpen={open} />
                        )}
                    </div>
                </section>
            </div>

            <ViewDialog
                opened={opened?.mode === 'view' ? opened : null}
                details={details}
                failed={failed}
                onRetry={retry}
                onEdit={() => opened && setOpened({ ...opened, mode: 'edit' })}
                onClose={() => setOpened(null)}
            />
            <EditDialog
                opened={opened?.mode === 'edit' ? opened : null}
                details={details}
                failed={failed}
                reasons={reasons}
                onRetry={retry}
                onRefused={() => opened && load(opened.product.id)}
                onClose={() => setOpened(null)}
            />
        </>
    );
}

StockAdjustments.layout = { newLook: true };

/** The products with their stock; the buttons stay in view on a small screen. */
function ProductList({
    products,
    onOpen,
}: {
    products: Paginated<StockProductRow>;
    onOpen: (product: StockProductRow, mode: Opened['mode']) => void;
}) {
    return (
        <>
            <TableScroll
                stickyActions
                className="max-h-none [&_tbody_td:last-child]:shadow-none [&_tbody_tr:hover_td:last-child]:bg-slate-50 [&_thead_th]:shadow-none"
            >
                <table className="w-full min-w-180 text-sm tabular-nums">
                    <thead>
                        <tr className="text-left text-[13px] text-slate-500 [&>th]:px-3.5 [&>th]:py-2.25 [&>th]:font-medium [&>th]:whitespace-nowrap [&>th:first-child]:pl-4.5 [&>th:last-child]:pr-4.5">
                            <th>Product</th>
                            <th>Status</th>
                            <th>Variants</th>
                            <th className="text-right">Stock on Hand</th>
                            <th>
                                <span className="sr-only">Actions</span>
                            </th>
                        </tr>
                    </thead>
                    <tbody>
                        {products.data.map((product) => (
                            <ProductLine
                                key={product.id}
                                product={product}
                                onOpen={(mode) => onOpen(product, mode)}
                            />
                        ))}
                    </tbody>
                </table>
            </TableScroll>
            <Pagination pagination={products} itemName="products" />
        </>
    );
}

/** One product: its name and code, status, variants, pieces, and its buttons. */
function ProductLine({
    product,
    onOpen,
}: {
    product: StockProductRow;
    onOpen: (mode: Opened['mode']) => void;
}) {
    const isOut = product.stock <= 0;

    return (
        <tr
            data-test="product-row"
            className="border-t border-slate-200 transition hover:bg-slate-50 [&>td]:px-3.5 [&>td]:py-2.25 [&>td:first-child]:pl-4.5 [&>td:last-child]:pr-4.5"
        >
            <td>
                <span className="block font-semibold">{product.name}</span>
                {product.item_code && (
                    <span className="block text-[13px] whitespace-nowrap text-slate-500">
                        {product.item_code}
                    </span>
                )}
            </td>
            <td>
                <StatusTag tone={isOut ? 'red' : productTones[product.status]}>
                    {isOut ? 'Out of stock' : product.status_label}
                </StatusTag>
            </td>
            <td className="whitespace-nowrap">
                {counted(product.variants_count, 'variant', 'variants')}
            </td>
            <td className="text-right whitespace-nowrap">
                <span
                    className={cn(
                        'block font-semibold',
                        isOut && 'text-red-700',
                    )}
                >
                    {formatUnits(product.stock, 'Piece')}
                </span>
                {!isOut &&
                    (product.out_of_stock > 0 || product.reorder > 0) && (
                        <span className="block text-[13px] font-medium">
                            {product.out_of_stock > 0 && (
                                <span className="text-red-700">
                                    {product.out_of_stock} out
                                </span>
                            )}
                            {product.out_of_stock > 0 &&
                                product.reorder > 0 && (
                                    <span className="text-slate-400"> · </span>
                                )}
                            {product.reorder > 0 && (
                                <span className="text-amber-700">
                                    {product.reorder} low
                                </span>
                            )}
                        </span>
                    )}
            </td>
            <td>
                <div className="flex justify-end gap-2">
                    <button
                        type="button"
                        data-test="edit"
                        onClick={() => onOpen('edit')}
                        aria-label={`Edit the stock of ${product.name}`}
                        className={cn(SOLID_BUTTON, 'h-8 px-3 text-[13px]')}
                    >
                        <Pencil size={14} />
                        Edit
                    </button>
                    <button
                        type="button"
                        data-test="view"
                        onClick={() => onOpen('view')}
                        aria-label={`View the stock of ${product.name}`}
                        className={cn(LINE_BUTTON, 'h-8 px-3 text-[13px]')}
                    >
                        <Eye size={14} />
                        <span className="hidden sm:inline">View</span>
                    </button>
                </div>
            </td>
        </tr>
    );
}

/** "PR43S01-01 · 11 pcs on hand · 3 variants", under a window's title. */
function productSummary(product: StockProductRow): string {
    return [
        product.item_code,
        `${formatUnits(product.stock, 'Piece')} on hand`,
        counted(product.variants_count, 'variant', 'variants'),
    ]
        .filter(Boolean)
        .join(' · ');
}

/** A size or color's name; the product's name when it has none. */
function variantName(details: ProductStockDetails, variant: StockVariant) {
    return details.product.has_options ? variant.label : details.product.name;
}

/** A size's stock status: red out of stock, amber to reorder, blue on order, green fine. */
function VariantStatus({ variant }: { variant: StockVariant }) {
    if (variant.stock_on_hand <= 0) {
        return <StatusTag tone="red">Out of stock</StatusTag>;
    }

    if (variant.reorder === null) {
        return <span className="text-slate-400">—</span>;
    }

    return (
        <StatusTag tone={reorderTones[variant.reorder.status]}>
            {variant.reorder.status_label}
        </StatusTag>
    );
}

/** View: the product's sizes or colors with their pieces. */
function ViewDialog({
    opened,
    details,
    failed,
    onRetry,
    onEdit,
    onClose,
}: {
    opened: Opened | null;
    details: ProductStockDetails | null;
    failed: boolean;
    onRetry: () => void;
    onEdit: () => void;
    onClose: () => void;
}) {
    return (
        <Dialog
            open={opened !== null}
            onOpenChange={(isOpen) => !isOpen && onClose()}
        >
            <DialogContent className={cn(WINDOW, 'sm:max-w-205')}>
                {opened && (
                    <WindowTop
                        icon={Boxes}
                        title={`Stock on Hand · ${opened.product.name}`}
                        detail={productSummary(opened.product)}
                    />
                )}
                {failed ? (
                    <WindowFailed
                        title="The variants could not be loaded"
                        onRetry={onRetry}
                    />
                ) : details === null ? (
                    <WindowLoading text="Loading the variants..." />
                ) : (
                    <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4.5">
                        <WindowTable
                            headings={
                                <>
                                    <th>Variant</th>
                                    <th>Item Code</th>
                                    <th className="text-right">
                                        Stock on Hand
                                    </th>
                                    <th>Status</th>
                                </>
                            }
                        >
                            {groupVariants(details.variants).map((group) => (
                                <Fragment key={group.name ?? 'all'}>
                                    {group.name && (
                                        <GroupRow
                                            name={group.name}
                                            colSpan={4}
                                        />
                                    )}
                                    {group.items.map(({ variant, label }) => (
                                        <tr
                                            key={variant.id}
                                            data-test="variant-row"
                                            className="border-t border-slate-100 [&>td]:px-3.5 [&>td]:py-2.25"
                                        >
                                            <td
                                                className={cn(
                                                    'font-semibold',
                                                    group.name && 'pl-7!',
                                                )}
                                            >
                                                {details.product.has_options
                                                    ? label
                                                    : details.product.name}
                                            </td>
                                            <td className="whitespace-nowrap text-slate-500">
                                                {variant.estore_item_code ??
                                                    '—'}
                                            </td>
                                            <td
                                                className={cn(
                                                    'text-right font-semibold whitespace-nowrap',
                                                    variant.stock_on_hand <= 0
                                                        ? 'text-red-700'
                                                        : variant.reorder
                                                              ?.status ===
                                                              'reorder' &&
                                                              'text-amber-700',
                                                )}
                                            >
                                                {formatUnits(
                                                    variant.stock_on_hand,
                                                    'Piece',
                                                )}
                                            </td>
                                            <td>
                                                <VariantStatus
                                                    variant={variant}
                                                />
                                            </td>
                                        </tr>
                                    ))}
                                </Fragment>
                            ))}
                        </WindowTable>
                    </div>
                )}
                <footer className="flex justify-end gap-2 border-t border-slate-200 px-6 py-3.5">
                    <button
                        type="button"
                        data-test="view-edit"
                        disabled={details === null}
                        onClick={onEdit}
                        className={cn(
                            SOLID_BUTTON,
                            'h-9.5 px-4 text-sm disabled:pointer-events-none disabled:opacity-45',
                        )}
                    >
                        <Pencil size={16} />
                        Edit
                    </button>
                    <DialogClose
                        className={cn(LINE_BUTTON, 'h-9.5 px-4 text-sm')}
                    >
                        Close
                    </DialogClose>
                </footer>
            </DialogContent>
        </Dialog>
    );
}

/** Edit: one Reason, a number for each size or color to adjust. */
function EditDialog({
    opened,
    details,
    failed,
    reasons,
    onRetry,
    onRefused,
    onClose,
}: {
    opened: Opened | null;
    details: ProductStockDetails | null;
    failed: boolean;
    reasons: StockCorrectionReasonOption[];
    onRetry: () => void;
    onRefused: () => void;
    onClose: () => void;
}) {
    return (
        <Dialog
            open={opened !== null}
            onOpenChange={(isOpen) => !isOpen && confirmLeave(onClose)}
        >
            <DialogContent className={cn(WINDOW, 'sm:max-w-4xl')}>
                {opened && (
                    <WindowTop
                        icon={ClipboardCheck}
                        title={`Adjust Stock · ${opened.product.name}`}
                        detail={productSummary(opened.product)}
                    />
                )}
                {failed ? (
                    <WindowFailed
                        title="The variants could not be loaded"
                        onRetry={onRetry}
                    />
                ) : details === null ? (
                    <WindowLoading text="Loading the variants..." />
                ) : (
                    <AdjustForm
                        key={details.product.id}
                        details={details}
                        reasons={reasons}
                        onRefused={onRefused}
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

/** What the server refused of a size, until its box is changed. */
type Refused = Record<number, { amount?: string; cost?: string }>;

function AdjustForm({
    details,
    reasons,
    onRefused,
    onClose,
}: {
    details: ProductStockDetails;
    reasons: StockCorrectionReasonOption[];
    /** Not saved: the pieces may have changed meanwhile, so they are read again. */
    onRefused: () => void;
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
    const [refused, setRefused] = useState<Refused>({});
    const [confirming, setConfirming] = useState(false);
    const unsaved = useUnsavedChanges(form.isDirty && !processing, {
        newLook: true,
    });

    // The sizes with a number, in the order they are sent (errors come back by that order).
    const typed = details.variants.filter(
        (variant) => (data.amounts[variant.id] ?? '') !== '',
    );

    const rows = details.variants.map((variant) => {
        const text = data.amounts[variant.id] ?? '';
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
            addsPieces,
            asksCost,
            costMissing,
            problem,
        };
    });

    const toAdjust = rows.filter((row) => row.after !== null);
    const hasProblems = rows.some((row) => row.problem !== null);
    // Other asks what happened; a count that goes up asks why there are more
    // pieces (at least 5 characters either way).
    const goesUp = toAdjust.some((row) => row.addsPieces);
    const asksNote = data.reason === 'other' || goesUp;
    const note = data.note.trim();
    const noteTooShort = asksNote && note !== '' && note.length < 5;
    const takesOut = reason?.removes_pieces !== false;

    // Why Save is off, as one short line; null once it can be saved.
    const missing =
        reason === undefined
            ? 'Choose the reason first.'
            : hasProblems || noteTooShort
              ? 'Fix the boxes marked in red first.'
              : toAdjust.length === 0
                ? takesOut
                    ? 'Type how many pieces to take out.'
                    : 'Type the count on the shelf.'
                : rows.some((row) => row.costMissing)
                  ? 'Enter the eStore price per piece.'
                  : asksNote && note === ''
                    ? goesUp
                        ? 'Write why there are more pieces.'
                        : 'Describe what happened.'
                    : null;

    /** A changed box is no longer what the server refused. */
    const accept = (variantId: number) =>
        setRefused((current) => {
            const rest = { ...current };

            delete rest[variantId];

            return rest;
        });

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
            onError: (refusals: Record<string, string>) => {
                setRefused(
                    Object.fromEntries(
                        typed.map((variant, index) => [
                            variant.id,
                            {
                                amount: refusals[`items.${index}.amount`],
                                cost: refusals[`items.${index}.unit_cost`],
                            },
                        ]),
                    ),
                );
                onRefused();
            },
            onFinish: () => setConfirming(false),
        });
    };

    return (
        <form
            onSubmit={(event) => {
                event.preventDefault();

                if (missing === null && !processing) {
                    setConfirming(true);
                }
            }}
            className="flex min-h-0 flex-1 flex-col"
        >
            {unsaved.prompt}
            {reason && (
                <ConfirmDialog
                    newLook
                    open={confirming}
                    title={`Adjust the stock of ${details.product.name}?`}
                    description={`Reason: ${reason.label}${asksNote ? ` (${note})` : ''}. It is kept in the Stock History with your name. This cannot be undone.`}
                    cancelLabel="Check again"
                    confirmLabel="Save Adjustment"
                    busy={processing}
                    onConfirm={save}
                    onClose={() => setConfirming(false)}
                >
                    <ul className="mt-2.5 max-h-64 divide-y divide-slate-100 overflow-y-auto rounded-[14px] border border-slate-200 text-sm tabular-nums">
                        {toAdjust.map((row) => (
                            <li
                                key={row.variant.id}
                                className="flex justify-between gap-4 px-3.5 py-2.25"
                            >
                                <span className="min-w-0 break-words">
                                    {variantName(details, row.variant)}
                                </span>
                                <span className="shrink-0">
                                    {formatUnits(
                                        row.variant.stock_on_hand,
                                        'Piece',
                                    )}{' '}
                                    →{' '}
                                    <span className={afterClasses(row)}>
                                        {formatUnits(row.after ?? 0, 'Piece')}
                                    </span>
                                </span>
                            </li>
                        ))}
                    </ul>
                </ConfirmDialog>
            )}

            <div className="min-h-0 flex-1 space-y-4.5 overflow-y-auto px-6 py-4.5">
                <fieldset>
                    <legend className="mb-1.75 text-sm font-medium">
                        <RequiredLabel starOnly required={reason === undefined}>
                            Reason
                        </RequiredLabel>
                    </legend>
                    <div className="flex flex-wrap gap-2">
                        {reasons.map((option) => (
                            <ReasonChoice
                                key={option.value}
                                label={option.label}
                                value={option.value}
                                chosen={data.reason === option.value}
                                onChoose={() => {
                                    setData('reason', option.value);
                                    setRefused({});
                                    form.clearErrors();
                                }}
                            />
                        ))}
                    </div>
                    <InputError className="mt-1.5" message={errors.reason} />
                </fieldset>

                <section>
                    <h3 className="text-base font-semibold">
                        Variants to adjust
                    </h3>
                    <p className="mb-2.5 text-sm text-slate-500">
                        {reason === undefined
                            ? 'Choose the reason first.'
                            : takesOut
                              ? 'Type how many pieces to take out, only for the variants to adjust.'
                              : 'Type the count on the shelf, only for the variants to adjust.'}
                    </p>
                    <WindowTable
                        headings={
                            <>
                                <th>Variant</th>
                                <th className="text-right">Stock on Hand</th>
                                <th className="text-right">
                                    {/* The star stays until one box is filled in correctly. */}
                                    <RequiredLabel
                                        starOnly
                                        required={
                                            toAdjust.length === 0 || hasProblems
                                        }
                                    >
                                        {takesOut
                                            ? 'Take Out'
                                            : 'Count on Shelf'}
                                    </RequiredLabel>
                                </th>
                                <th className="text-right">After</th>
                            </>
                        }
                    >
                        {groupVariants(
                            rows.map((row) => ({
                                label: row.variant.label,
                                choices: row.variant.choices,
                                row,
                            })),
                        ).map((group) => (
                            <Fragment key={group.name ?? 'all'}>
                                {group.name && (
                                    <GroupRow name={group.name} colSpan={4} />
                                )}
                                {group.items.map(
                                    ({ variant: { row }, label }) => {
                                        const { id } = row.variant;
                                        const name = variantName(
                                            details,
                                            row.variant,
                                        );
                                        const amountProblem =
                                            row.problem ?? refused[id]?.amount;

                                        return (
                                            <tr
                                                key={id}
                                                data-test="variant-row"
                                                className="border-t border-slate-100 align-top [&>td]:px-3.5 [&>td]:py-2.25"
                                            >
                                                <td
                                                    className={cn(
                                                        group.name && 'pl-7!',
                                                    )}
                                                >
                                                    <p className="font-semibold">
                                                        {details.product
                                                            .has_options
                                                            ? label
                                                            : details.product
                                                                  .name}
                                                    </p>
                                                    {row.variant
                                                        .estore_item_code && (
                                                        <p className="text-[13px] text-slate-500">
                                                            {
                                                                row.variant
                                                                    .estore_item_code
                                                            }
                                                        </p>
                                                    )}
                                                </td>
                                                <td className="text-right leading-9.5 whitespace-nowrap">
                                                    {formatUnits(
                                                        row.variant
                                                            .stock_on_hand,
                                                        'Piece',
                                                    )}
                                                </td>
                                                <td className="w-56">
                                                    <input
                                                        value={row.text}
                                                        disabled={
                                                            reason === undefined
                                                        }
                                                        title={
                                                            reason === undefined
                                                                ? 'Choose the reason first.'
                                                                : undefined
                                                        }
                                                        onChange={(event) => {
                                                            accept(id);
                                                            setData('amounts', {
                                                                ...data.amounts,
                                                                [id]: wholeNumberInput(
                                                                    event.target
                                                                        .value,
                                                                    1000000,
                                                                ),
                                                            });
                                                        }}
                                                        inputMode="numeric"
                                                        placeholder={
                                                            reason === undefined
                                                                ? ''
                                                                : '—'
                                                        }
                                                        data-test="amount"
                                                        aria-label={`${takesOut ? 'Pieces to take out' : 'Count on shelf'} of ${name}`}
                                                        aria-invalid={
                                                            amountProblem
                                                                ? true
                                                                : undefined
                                                        }
                                                        className={cn(
                                                            deliveryInputClasses,
                                                            'ml-auto block w-28 text-right disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-100 disabled:shadow-none',
                                                        )}
                                                    />
                                                    <InputError
                                                        className="mt-1 text-right text-[13px]"
                                                        message={amountProblem}
                                                    />
                                                    {row.asksCost && (
                                                        <label className="mt-2 block text-right">
                                                            <span className="block text-[13px] font-medium">
                                                                <RequiredLabel
                                                                    starOnly
                                                                    required={
                                                                        row.costMissing
                                                                    }
                                                                >
                                                                    eStore price
                                                                    per piece
                                                                </RequiredLabel>
                                                            </span>
                                                            <span className="block text-[13px] text-slate-500">
                                                                It was never
                                                                delivered.
                                                            </span>
                                                            <input
                                                                value={
                                                                    data.costs[
                                                                        id
                                                                    ] ?? ''
                                                                }
                                                                onChange={(
                                                                    event,
                                                                ) => {
                                                                    accept(id);
                                                                    setData(
                                                                        'costs',
                                                                        {
                                                                            ...data.costs,
                                                                            [id]: priceInput(
                                                                                event
                                                                                    .target
                                                                                    .value,
                                                                            ),
                                                                        },
                                                                    );
                                                                }}
                                                                inputMode="decimal"
                                                                placeholder="₱0.00"
                                                                data-test="cost"
                                                                aria-invalid={
                                                                    refused[id]
                                                                        ?.cost
                                                                        ? true
                                                                        : undefined
                                                                }
                                                                className={cn(
                                                                    deliveryInputClasses,
                                                                    'mt-1 ml-auto block w-28 text-right',
                                                                )}
                                                            />
                                                            <InputError
                                                                className="mt-1 text-[13px]"
                                                                message={
                                                                    refused[id]
                                                                        ?.cost
                                                                }
                                                            />
                                                        </label>
                                                    )}
                                                </td>
                                                <td className="w-32 text-right leading-9.5 whitespace-nowrap">
                                                    {row.after === null ? (
                                                        <span className="text-slate-400">
                                                            —
                                                        </span>
                                                    ) : (
                                                        <span
                                                            className={afterClasses(
                                                                row,
                                                            )}
                                                        >
                                                            {formatUnits(
                                                                row.after,
                                                                'Piece',
                                                            )}
                                                        </span>
                                                    )}
                                                </td>
                                            </tr>
                                        );
                                    },
                                )}
                            </Fragment>
                        ))}
                    </WindowTable>
                    <InputError className="mt-1.5" message={errors.items} />
                </section>

                {asksNote && (
                    <label className="grid gap-1.5">
                        <span className="text-sm font-medium">
                            <RequiredLabel starOnly required={note.length < 5}>
                                {goesUp
                                    ? 'Why are there more pieces?'
                                    : 'Describe what happened'}
                            </RequiredLabel>
                        </span>
                        <input
                            value={data.note}
                            onChange={(event) => {
                                setData('note', event.target.value);
                                form.clearErrors('note');
                            }}
                            maxLength={200}
                            data-test="note"
                            placeholder={
                                goesUp
                                    ? 'e.g. Found 1 in the back room'
                                    : 'e.g. Found 2 mixed up with another size'
                            }
                            aria-invalid={
                                noteTooShort || errors.note ? true : undefined
                            }
                            className={deliveryInputClasses}
                        />
                        <InputError
                            className="text-[13px]"
                            message={
                                noteTooShort
                                    ? 'Write at least 5 characters.'
                                    : errors.note
                            }
                        />
                    </label>
                )}
            </div>

            <footer className="flex flex-col gap-3 border-t border-slate-200 px-6 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                <p
                    role="status"
                    data-test="adjust-status"
                    className={cn(
                        'flex min-w-0 items-center gap-1.75 text-sm leading-5.25 font-medium',
                        missing !== null &&
                            (reason && (hasProblems || noteTooShort)
                                ? 'text-red-600'
                                : 'text-amber-700'),
                    )}
                >
                    {missing === null ? (
                        `${counted(toAdjust.length, 'variant', 'variants')} to adjust`
                    ) : (
                        <>
                            <CircleAlert size={15} className="shrink-0" />
                            {missing}
                        </>
                    )}
                </p>
                <div className="flex shrink-0 justify-end gap-2">
                    <button
                        type="button"
                        onClick={() => unsaved.confirmDiscard(onClose)}
                        className={cn(LINE_BUTTON, 'h-9.5 px-4 text-sm')}
                    >
                        Cancel
                    </button>
                    <button
                        type="submit"
                        data-test="save-adjustment"
                        disabled={processing || missing !== null}
                        className={cn(
                            SOLID_BUTTON,
                            'h-9.5 px-4 text-sm disabled:pointer-events-none disabled:opacity-45',
                        )}
                    >
                        {processing ? (
                            <LoaderCircle size={16} className="animate-spin" />
                        ) : (
                            <Save size={16} />
                        )}
                        {processing ? 'Saving...' : 'Save Adjustment'}
                    </button>
                </div>
            </footer>
        </form>
    );
}

/** The pieces after the adjustment: green when more, red when fewer. */
function afterClasses(row: { addsPieces: boolean }): string {
    return cn(
        'font-semibold',
        row.addsPieces ? 'text-green-700' : 'text-red-700',
    );
}

/** One reason to choose; the chosen one is navy with a yellow dot. */
function ReasonChoice({
    label,
    value,
    chosen,
    onChoose,
}: {
    label: ReactNode;
    value: string;
    chosen: boolean;
    onChoose: () => void;
}) {
    return (
        <label
            data-test={`reason-${value}`}
            className={cn(
                'flex h-10 flex-auto cursor-pointer items-center justify-center gap-2 rounded-[10px] border px-3.5 text-sm font-medium whitespace-nowrap transition active:scale-[0.98] has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-slate-400 has-[:focus-visible]:ring-offset-1',
                chosen
                    ? 'border-[#16397f] bg-[#16397f] text-white'
                    : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-100',
            )}
        >
            <input
                type="radio"
                name="reason"
                checked={chosen}
                onChange={onChoose}
                className="sr-only"
            />
            <span
                className={cn(
                    'size-3.5 shrink-0 rounded-full',
                    chosen
                        ? 'border-4 border-[#FFD400]'
                        : 'border-[1.5px] border-slate-300',
                )}
            />
            {label}
        </label>
    );
}
