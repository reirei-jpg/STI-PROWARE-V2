import { Link, useForm, useHttp } from '@inertiajs/react';
import {
    Boxes,
    CircleAlert,
    Link2,
    LoaderCircle,
    PackagePlus,
    RotateCw,
    Search,
    SearchX,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import ItemLinkController from '@/actions/App/Http/Controllers/ItemLinkController';
import ProductController from '@/actions/App/Http/Controllers/ProductController';
import ConfirmDialog from '@/components/confirm-dialog';
import { LINE_BUTTON, SOLID_BUTTON, StatusTag } from '@/components/new-look';
import type { StatusTone } from '@/components/new-look';
import { WINDOW, WindowTop } from '@/components/new-look-window';
import {
    Field,
    InputBox,
    Note,
    Problem,
    SmallButton,
} from '@/components/product-form-parts';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/dialog';
import { useUnsavedChanges } from '@/hooks/use-unsaved-changes';
import { confirmLeave } from '@/lib/back-guard';
import { formatPeso } from '@/lib/format';
import { wholeNumberInput } from '@/lib/number-input';
import { counted, formatConversion } from '@/lib/units';
import { cn } from '@/lib/utils';
import type { ItemToLink, LinkableProduct } from '@/types';

/** As many packs as a product can have (the server checks it again). */
const MAX_PACKS = 5;

type SentBy = 'piece' | 'pack' | 'new_pack';

type LinkForm = {
    item_code: string;
    /** The one variant the item is (the server takes a list). */
    product_variant_ids: number[];
    sent_by: SentBy;
    pack_id: string;
    new_pack_name: string;
    new_pack_pieces: string;
};

const statusTones: Record<string, StatusTone> = {
    Draft: 'grey',
    Preorder: 'amber',
    Available: 'green',
    'On Sale': 'red',
};

/** The variants without an Item Code yet: only these can be linked. */
const notLinked = (product: LinkableProduct) =>
    product.variants.filter((variant) => variant.estore_item_code === null);

/**
 * The window where the Specialist links an eStore item to one of her
 * products (the new look, 11 Dec 2026, from the approved pictures): she finds
 * the product by name, chooses the one variant the item is, and says whether
 * Head Office sends it by the piece or by a pack. A link cannot be undone, so
 * it is always asked about first.
 */
export default function LinkItemDialog({
    item,
    onClose,
}: {
    item: ItemToLink | null;
    onClose: () => void;
}) {
    return (
        <Dialog
            open={item !== null}
            onOpenChange={(open) => !open && confirmLeave(onClose)}
        >
            <DialogContent className={cn(WINDOW, 'sm:max-w-165')}>
                {item && <LinkItemForm item={item} onClose={onClose} />}
            </DialogContent>
        </Dialog>
    );
}

function LinkItemForm({
    item,
    onClose,
}: {
    item: ItemToLink;
    onClose: () => void;
}) {
    const form = useForm<LinkForm>({
        item_code: item.item_code,
        product_variant_ids: [],
        sent_by: 'piece',
        pack_id: '',
        new_pack_name: 'Pack',
        new_pack_pieces: '',
    });
    const { data, setData, processing, errors } = form;

    const [product, setProduct] = useState<LinkableProduct | null>(null);
    const [confirming, setConfirming] = useState(false);
    // The pack's messages show once its box was left, or Link Item was
    // pointed at.
    const [showPackProblems, setShowPackProblems] = useState(false);
    // Closing after choosing a product asks first.
    const unsaved = useUnsavedChanges(product !== null && !processing, {
        newLook: true,
    });

    const startWith = (chosen: LinkableProduct | null) => {
        const free = chosen ? notLinked(chosen) : [];

        setProduct(chosen);
        setShowPackProblems(false);
        form.clearErrors();
        setData({
            item_code: item.item_code,
            // Already chosen when only one variant is left to link.
            product_variant_ids: free.length === 1 ? [free[0].id] : [],
            sent_by: 'piece',
            pack_id: '',
            new_pack_name: 'Pack',
            new_pack_pieces: '',
        });
    };

    const chooseSentBy = (sentBy: SentBy, packId = '') => {
        setShowPackProblems(false);
        form.clearErrors();
        setData({ ...data, sent_by: sentBy, pack_id: packId });
    };

    const variant = product?.variants.find((option) =>
        data.product_variant_ids.includes(option.id),
    );
    const hasOptions = (product?.variants.length ?? 0) > 1;
    const pack = product?.packs.find(
        (option) => String(option.id) === data.pack_id,
    );
    const packName = data.new_pack_name.trim();
    const typedPieces = Number(data.new_pack_pieces);

    // A new pack is checked here as it is typed, with the server's own words.
    const nameProblem =
        data.sent_by !== 'new_pack'
            ? undefined
            : packName === ''
              ? 'Name the pack, e.g. Pack or Box.'
              : ['piece', 'pieces', 'pc', 'pcs'].includes(
                      packName.toLowerCase(),
                  )
                ? 'Stock is already counted by the piece. Name the pack something else, e.g. Pack or Box.'
                : product?.packs.some(
                        (existing) =>
                            existing.name.toLowerCase() ===
                            packName.toLowerCase(),
                    )
                  ? 'This product already has a pack with that name. Choose it instead.'
                  : undefined;
    const piecesProblem =
        data.sent_by !== 'new_pack'
            ? undefined
            : data.new_pack_pieces === ''
              ? 'Enter how many pieces are in one pack.'
              : typedPieces < 2
                ? 'A pack has at least 2 pieces.'
                : undefined;

    const unitName =
        data.sent_by === 'pack'
            ? (pack?.name ?? 'Pack')
            : data.sent_by === 'new_pack'
              ? packName || 'Pack'
              : 'Piece';
    /** Null while a new pack's pieces are not typed yet. */
    const piecesPerUnit =
        data.sent_by === 'pack'
            ? (pack?.pieces ?? null)
            : data.sent_by === 'new_pack'
              ? piecesProblem
                  ? null
                  : typedPieces
              : 1;

    // Why Link Item cannot be pressed yet, or null when it can.
    const missing =
        product === null
            ? 'Choose the product first.'
            : variant === undefined
              ? 'Choose the variant.'
              : (nameProblem ?? piecesProblem)
                ? 'Complete the pack.'
                : null;

    const arrived =
        item.waiting_for_stock > 0 && piecesPerUnit !== null
            ? formatConversion(item.waiting_for_stock, unitName, piecesPerUnit)
            : null;

    const submit = () =>
        form.post(ItemLinkController.store().url, {
            preserveScroll: true,
            onSuccess: onClose,
            onFinish: () => setConfirming(false),
        });

    const received = item.waiting_for_stock.toLocaleString('en-PH');

    return (
        <form
            onSubmit={(event) => {
                event.preventDefault();

                if (missing === null) {
                    setConfirming(true);
                }
            }}
            className="flex min-h-0 flex-col"
        >
            {unsaved.prompt}
            {product && (
                <ConfirmDialog
                    newLook
                    open={confirming}
                    title="Link this item?"
                    description={
                        arrived
                            ? 'Buyers waiting for it are served first and notified. A link cannot be undone.'
                            : 'From now on, its deliveries go into stock by themselves. A link cannot be undone.'
                    }
                    cancelLabel="Check again"
                    confirmLabel="Link Item"
                    busy={processing}
                    onConfirm={submit}
                    onClose={() => setConfirming(false)}
                >
                    <dl
                        data-test="link-summary"
                        className="mt-3.5 divide-y divide-slate-100 rounded-[14px] border border-slate-200 text-sm"
                    >
                        <SummaryRow label="eStore item">
                            {item.item_code}
                        </SummaryRow>
                        <SummaryRow label="Goes to">
                            {product.name}
                            {hasOptions && variant && ` (${variant.label})`}
                        </SummaryRow>
                        <SummaryRow label="Sent by Head Office">
                            {data.sent_by === 'piece'
                                ? 'By the piece'
                                : `By the ${unitName} (${piecesPerUnit?.toLocaleString('en-PH')} pcs)`}
                        </SummaryRow>
                        {arrived && (
                            <SummaryRow label="Added to stock now">
                                <span className="text-green-700">
                                    {arrived}
                                </span>
                            </SummaryRow>
                        )}
                    </dl>
                </ConfirmDialog>
            )}

            <WindowTop
                icon={Link2}
                title={`Link ${item.description}`}
                detail={[
                    item.item_code,
                    item.latest_order_number &&
                        `Order #${item.latest_order_number}`,
                ]
                    .filter(Boolean)
                    .join(' · ')}
            />

            <dl className="grid grid-cols-3 divide-x divide-slate-200 border-b border-slate-200">
                <Fact label="eStore Unit Price">
                    {formatPeso(item.unit_price_centavos)}
                </Fact>
                <Fact label="QTY Ordered">
                    {item.quantity_ordered.toLocaleString('en-PH')}
                </Fact>
                <Fact label="Received, Not in Stock">
                    {item.waiting_for_stock > 0 ? (
                        <span className="text-amber-700">{received}</span>
                    ) : (
                        <span className="font-medium text-slate-500">
                            Not received yet
                        </span>
                    )}
                </Fact>
            </dl>

            <div className="min-h-0 flex-1 space-y-4.5 overflow-y-auto px-6 py-4">
                <section>
                    <Question>1. Which product is it?</Question>
                    {product ? (
                        <div
                            data-test="product-chosen"
                            className="flex items-center justify-between gap-3 rounded-xl border border-slate-900 py-2.25 pr-3 pl-3.75"
                        >
                            <span className="min-w-0 text-[15px] font-semibold break-words">
                                {product.name}
                            </span>
                            <SmallButton
                                data-test="change-product"
                                onClick={() => startWith(null)}
                                className="h-8 shrink-0"
                            >
                                Change
                            </SmallButton>
                        </div>
                    ) : (
                        <FindProduct item={item} onChoose={startWith} />
                    )}
                    <Problem message={errors.item_code} />
                </section>

                {product && hasOptions && (
                    <section>
                        <Question note="Its deliveries go only into this variant.">
                            2. Which variant is it?
                        </Question>
                        <div className="flex flex-wrap gap-2">
                            {product.variants.map((option) => (
                                <Choice
                                    key={option.id}
                                    name="link-variant"
                                    checked={option.id === variant?.id}
                                    disabled={option.estore_item_code !== null}
                                    note={
                                        option.estore_item_code &&
                                        `Linked to ${option.estore_item_code}`
                                    }
                                    onChange={() => {
                                        form.clearErrors();
                                        setData('product_variant_ids', [
                                            option.id,
                                        ]);
                                    }}
                                >
                                    {option.label}
                                </Choice>
                            ))}
                        </div>
                        <Problem message={errors.product_variant_ids} />
                    </section>
                )}

                {product && (
                    <section>
                        <Question
                            note={`Head Office charges ${formatPeso(item.unit_price_centavos)} for each one. If that is the price of a whole pack, choose the pack.`}
                        >
                            {hasOptions ? 3 : 2}. How does Head Office send it?
                        </Question>
                        <div className="flex flex-wrap gap-2">
                            <Choice
                                name="sent-by"
                                checked={data.sent_by === 'piece'}
                                onChange={() => chooseSentBy('piece')}
                            >
                                By the piece
                            </Choice>
                            {product.packs.map((option) => (
                                <Choice
                                    key={option.id}
                                    name="sent-by"
                                    checked={
                                        data.sent_by === 'pack' &&
                                        data.pack_id === String(option.id)
                                    }
                                    onChange={() =>
                                        chooseSentBy('pack', String(option.id))
                                    }
                                >
                                    By the {option.name} (
                                    {option.pieces.toLocaleString('en-PH')} pcs)
                                </Choice>
                            ))}
                            <Choice
                                name="sent-by"
                                checked={data.sent_by === 'new_pack'}
                                disabled={product.packs.length >= MAX_PACKS}
                                note={
                                    product.packs.length >= MAX_PACKS &&
                                    `This product already has ${MAX_PACKS} packs`
                                }
                                onChange={() => chooseSentBy('new_pack')}
                            >
                                By a new pack
                            </Choice>
                        </div>

                        {data.sent_by === 'new_pack' && (
                            <div className="mt-2.5 grid gap-3.5 rounded-xl bg-slate-50 px-3.75 py-3.25 sm:grid-cols-2">
                                <Field
                                    id="new-pack-name"
                                    label="Pack name"
                                    required={packName === ''}
                                    error={errors.new_pack_name ?? nameProblem}
                                >
                                    <InputBox
                                        id="new-pack-name"
                                        value={data.new_pack_name}
                                        onChange={(event) => {
                                            form.clearErrors('new_pack_name');
                                            setData(
                                                'new_pack_name',
                                                event.target.value,
                                            );
                                        }}
                                        list="link-pack-names"
                                        maxLength={30}
                                        invalid={Boolean(
                                            errors.new_pack_name ?? nameProblem,
                                        )}
                                    />
                                </Field>
                                <Field
                                    id="new-pack-pieces"
                                    label="Pieces in one pack"
                                    required={piecesProblem !== undefined}
                                    error={
                                        errors.new_pack_pieces ??
                                        (showPackProblems
                                            ? piecesProblem
                                            : undefined)
                                    }
                                >
                                    <InputBox
                                        id="new-pack-pieces"
                                        value={data.new_pack_pieces}
                                        onChange={(event) => {
                                            form.clearErrors('new_pack_pieces');
                                            setData(
                                                'new_pack_pieces',
                                                wholeNumberInput(
                                                    event.target.value,
                                                    100000,
                                                ),
                                            );
                                        }}
                                        onBlur={() => setShowPackProblems(true)}
                                        inputMode="numeric"
                                        placeholder="e.g. 50"
                                        after="pcs"
                                        invalid={Boolean(
                                            errors.new_pack_pieces ??
                                            (showPackProblems && piecesProblem),
                                        )}
                                    />
                                </Field>
                                <datalist id="link-pack-names">
                                    <option value="Pack" />
                                    <option value="Box" />
                                    <option value="Bundle" />
                                    <option value="Dozen" />
                                    <option value="Set" />
                                </datalist>
                            </div>
                        )}
                        <Problem message={errors.sent_by ?? errors.pack_id} />
                    </section>
                )}

                {product && arrived && (
                    <p
                        data-test="goes-into-stock"
                        className="flex gap-2.25 rounded-xl border border-green-200 bg-green-50 px-3.5 py-2.75 text-sm leading-5 text-green-800"
                    >
                        <Boxes size={17} className="mt-0.5 shrink-0" />
                        <span>
                            The {received} already received{' '}
                            {item.waiting_for_stock === 1 ? 'goes' : 'go'} into
                            stock now:{' '}
                            <b className="font-semibold">{arrived}</b>.
                        </span>
                    </p>
                )}
            </div>

            <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 px-6 py-3.25">
                {missing && (
                    <p
                        data-test="link-missing"
                        className="mr-auto text-[13px] text-slate-500"
                    >
                        {missing}
                    </p>
                )}
                <DialogClose
                    className={cn(LINE_BUTTON, 'h-9.5 px-3.75 text-sm')}
                >
                    Cancel
                </DialogClose>
                {/* Pointing at the greyed-out button shows what is missing. */}
                <span
                    className={cn(
                        'inline-flex',
                        missing && 'cursor-not-allowed',
                    )}
                    onMouseEnter={() => missing && setShowPackProblems(true)}
                >
                    <button
                        type="submit"
                        data-test="link-item"
                        disabled={processing || missing !== null}
                        className={cn(
                            SOLID_BUTTON,
                            'h-9.5 px-3.75 text-sm disabled:pointer-events-none disabled:opacity-45',
                        )}
                    >
                        {processing ? (
                            <LoaderCircle size={16} className="animate-spin" />
                        ) : (
                            <Link2 size={16} />
                        )}
                        Link Item
                    </button>
                </span>
            </footer>
        </form>
    );
}

/**
 * Finding the product by its name. It starts with the eStore name, so the
 * product it matches is listed at once.
 */
function FindProduct({
    item,
    onChoose,
}: {
    item: ItemToLink;
    onChoose: (product: LinkableProduct) => void;
}) {
    const http = useHttp<
        Record<string, never>,
        { products: LinkableProduct[] }
    >({});
    const [search, setSearch] = useState(item.description);
    const [results, setResults] = useState<LinkableProduct[] | null>(null);
    const [searching, setSearching] = useState(true);
    const [failed, setFailed] = useState(false);
    const latestSearch = useRef(0);

    const find = (typed: string) => {
        const searchNumber = ++latestSearch.current;
        const isLatest = () => searchNumber === latestSearch.current;
        const failedToLoad = () => {
            if (isLatest()) {
                setFailed(true);
                setSearching(false);
            }

            return false;
        };

        setSearching(true);
        setFailed(false);

        void http
            .get(
                ItemLinkController.products({
                    query: { search: typed.trim() },
                }).url,
                {
                    onSuccess: (response) => {
                        if (isLatest()) {
                            // The ones that can be chosen come first.
                            setResults(
                                response.products.toSorted(
                                    (a, b) =>
                                        Number(notLinked(b).length > 0) -
                                        Number(notLinked(a).length > 0),
                                ),
                            );
                            setSearching(false);
                        }
                    },
                    onHttpException: failedToLoad,
                    onNetworkError: failedToLoad,
                },
            )
            .catch(failedToLoad);
    };

    // Find products as the Specialist types, after a short pause.
    useEffect(() => {
        const timer = window.setTimeout(
            () => find(search),
            results === null ? 0 : 300,
        );

        return () => window.clearTimeout(timer);
        // Only the typed text should trigger a search; `http` changes on
        // every render.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [search]);

    return (
        <>
            <label className="flex h-10.5 cursor-text items-center gap-2.5 rounded-[10px] border border-slate-300 bg-white px-3.25 text-slate-500 transition focus-within:border-blue-400 focus-within:ring-4 focus-within:ring-blue-100">
                {searching ? (
                    <LoaderCircle size={17} className="shrink-0 animate-spin" />
                ) : (
                    <Search size={17} className="shrink-0" />
                )}
                <input
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    // Enter searches at once; it does not send the form.
                    onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                            event.preventDefault();
                            find(search);
                        }
                    }}
                    maxLength={120}
                    placeholder="Type the product name"
                    aria-label="Find the product"
                    data-test="find-product"
                    autoFocus
                    className="w-full min-w-0 bg-transparent text-sm font-medium text-slate-950 outline-none placeholder:font-normal placeholder:text-slate-400"
                />
            </label>

            <div
                aria-busy={searching}
                className="mt-2.5 max-h-64 overflow-y-auto rounded-[14px] border border-slate-200"
            >
                {failed ? (
                    <FindMessage
                        icon={
                            <CircleAlert size={28} className="text-red-500" />
                        }
                        title="The products could not be loaded"
                        detail="Check the connection, then try again."
                    >
                        <SmallButton
                            data-test="try-again"
                            onClick={() => find(search)}
                        >
                            <RotateCw size={15} />
                            Try again
                        </SmallButton>
                    </FindMessage>
                ) : results === null ? (
                    <p
                        role="status"
                        className="px-3.5 py-8 text-center text-sm text-slate-500"
                    >
                        Finding products...
                    </p>
                ) : results.length === 0 ? (
                    <FindMessage
                        icon={<SearchX size={28} className="text-slate-400" />}
                        title="No product found"
                        detail="Try another name, or add it as a new product."
                    >
                        <CreateProductLink item={item} />
                    </FindMessage>
                ) : (
                    <ul
                        className={cn(
                            'divide-y divide-slate-100 transition-opacity',
                            searching && 'opacity-50',
                        )}
                    >
                        {results.map((product) => (
                            <FoundProduct
                                key={product.id}
                                product={product}
                                onChoose={() => onChoose(product)}
                            />
                        ))}
                    </ul>
                )}
            </div>
        </>
    );
}

/** One product found, with Choose while a variant is left to link. */
function FoundProduct({
    product,
    onChoose,
}: {
    product: LinkableProduct;
    onChoose: () => void;
}) {
    const free = notLinked(product).length;
    const hasOptions = product.variants.length > 1;

    return (
        <li
            data-test="found-product"
            className="flex items-center justify-between gap-3 px-3.5 py-2.5"
        >
            <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold">
                    {product.name}
                    <StatusTag tone={statusTones[product.status_label]}>
                        {product.status_label}
                    </StatusTag>
                </p>
                <p className="mt-0.5 text-[13px] leading-4.5 text-slate-500">
                    {counted(product.variants.length, 'variant', 'variants')}
                    {hasOptions && free > 0 && ` · ${free} not linked yet`}
                </p>
            </div>
            {free > 0 ? (
                <button
                    type="button"
                    data-test="choose-product"
                    aria-label={`Choose ${product.name}`}
                    onClick={onChoose}
                    className={cn(SOLID_BUTTON, 'h-8 shrink-0 px-3.5 text-sm')}
                >
                    Choose
                </button>
            ) : (
                <span className="shrink-0 text-[13px] text-slate-500">
                    {hasOptions ? 'All variants are linked' : 'Already linked'}
                </span>
            )}
        </li>
    );
}

/** What is shown in place of the products found. */
function FindMessage({
    icon,
    title,
    detail,
    children,
}: {
    icon: ReactNode;
    title: string;
    detail: string;
    children: ReactNode;
}) {
    return (
        <div
            role="status"
            data-test="find-message"
            className="flex flex-col items-center px-5 py-7 text-center"
        >
            {icon}
            <p className="mt-1.5 text-[15px] font-semibold">{title}</p>
            <p className="mt-0.5 mb-3.5 text-sm text-slate-500">{detail}</p>
            {children}
        </div>
    );
}

/** Opens Add Product with the eStore item's name, code and category. */
export function CreateProductLink({
    item,
    inRow = false,
}: {
    item: ItemToLink;
    /** In the list: only its icon on a small screen. */
    inRow?: boolean;
}) {
    return (
        <Link
            href={ProductController.create({
                query: { item_code: item.item_code },
            })}
            data-test="create-product"
            aria-label={`Create a product from ${item.description}`}
            title="Create Product"
            className={cn(LINE_BUTTON, 'h-8.5 px-3 text-sm')}
        >
            <PackagePlus size={15} />
            <span className={cn(inRow && 'hidden md:inline')}>
                Create Product
            </span>
        </Link>
    );
}

function Question({ note, children }: { note?: string; children: ReactNode }) {
    return (
        <div className="mb-2">
            <h3 className="text-sm font-semibold">{children}</h3>
            {note && <Note>{note}</Note>}
        </div>
    );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div className="min-w-0 px-4.5 py-2.5 first:pl-6">
            <dt className="text-[13px] text-slate-500">{label}</dt>
            <dd className="text-base leading-6 font-semibold tabular-nums">
                {children}
            </dd>
        </div>
    );
}

function SummaryRow({
    label,
    children,
}: {
    label: string;
    children: ReactNode;
}) {
    return (
        <div className="flex justify-between gap-4 px-3.75 py-2.5">
            <dt className="shrink-0 text-slate-500">{label}</dt>
            <dd className="min-w-0 text-right font-semibold break-words">
                {children}
            </dd>
        </div>
    );
}

/** One of a few choices, outlined in dark once chosen. */
function Choice({
    name,
    checked,
    disabled = false,
    note,
    onChange,
    children,
}: {
    name: string;
    checked: boolean;
    disabled?: boolean;
    /** Under it: why it cannot be chosen. */
    note?: ReactNode;
    onChange: () => void;
    children: ReactNode;
}) {
    return (
        <label
            className={cn(
                'inline-flex min-h-9.5 items-center gap-2.25 rounded-[10px] border px-3.5 py-1.5 text-sm font-medium transition',
                disabled
                    ? 'cursor-not-allowed border-slate-200 bg-slate-50 text-slate-400'
                    : cn(
                          'cursor-pointer bg-white focus-within:ring-2 focus-within:ring-slate-400 focus-within:ring-offset-1 active:scale-[0.98]',
                          checked
                              ? 'border-slate-900'
                              : 'border-slate-200 hover:border-slate-300 hover:bg-slate-100',
                      ),
            )}
        >
            <input
                type="radio"
                name={name}
                checked={checked}
                disabled={disabled}
                onChange={onChange}
                className="size-4 shrink-0 accent-slate-900 outline-none"
            />
            <span>
                {children}
                {note && (
                    <span className="block text-xs font-normal">{note}</span>
                )}
            </span>
        </label>
    );
}
