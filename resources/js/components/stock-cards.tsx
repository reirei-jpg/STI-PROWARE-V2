import { Link, useForm, useHttp } from '@inertiajs/react';
import {
    ArrowRight,
    FileText,
    LoaderCircle,
    Megaphone,
    RotateCw,
    ShoppingCart,
    Star,
    Timer,
    UserRound,
    X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import OrderController from '@/actions/App/Http/Controllers/OrderController';
import PreorderSlipController from '@/actions/App/Http/Controllers/PreorderSlipController';
import ProductAnnouncementController from '@/actions/App/Http/Controllers/ProductAnnouncementController';
import ProductStockController from '@/actions/App/Http/Controllers/ProductStockController';
import SalesReportController from '@/actions/App/Http/Controllers/SalesReportController';
import InputError from '@/components/input-error';
import {
    BOX,
    LINE_BUTTON,
    SearchBar,
    SOLID_BUTTON,
    StatusTag,
    Tabs,
} from '@/components/new-look';
import StaffTag from '@/components/staff-tag';
import {
    Dialog,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { formatDateOrdered, formatDateTime, formatPeso } from '@/lib/format';
import { formatUnits } from '@/lib/units';
import { cn } from '@/lib/utils';
import { useUnsavedChanges } from '@/hooks/use-unsaved-changes';
import { confirmLeave } from '@/lib/back-guard';

export type StockCardsData = {
    low_stock: {
        count: number;
        items: {
            product_id: number;
            product_name: string;
            pieces_left: number;
            out_of_stock: boolean;
            warn_at: number;
            /** The low sizes or colors: "S/M: 1 pc left, A5: none left". */
            low_sizes: string | null;
        }[];
    };
    best_sellers: {
        /** The first day of this month. */
        from: string;
        items: { product_id: number; product_name: string; pieces: number }[];
    };
    top_buyers: {
        /** The first day of the last 3 months. */
        from: string;
        /** Everyone who bought in that time. */
        buyers_count: number;
        items: {
            user_id: number;
            name: string;
            email: string;
            orders: number;
            pieces: number;
            spent_centavos: number;
            last_bought_at: string | null;
        }[];
        /** How many of the top buyers can be told: 10, 20 or 50. */
        sizes: number[];
        /** Products in stock to announce, the latest to arrive first. */
        products: {
            product_id: number;
            product_name: string;
            arrived_on: string | null;
            price_from_centavos: number | null;
            price_to_centavos: number | null;
            announced_at: string | null;
        }[];
        last: {
            product_name: string;
            top: number;
            recipients: number;
            note: string | null;
            sent_at: string | null;
            sent_by: string | null;
        } | null;
    };
    /** Preorder slips waiting for their items: unpaid (to verify) and paid. */
    preorder_slips: {
        to_verify: number;
        paid: number;
        all: number;
    };
};

/** The window that is open: the Reorder now card's, or a Highlights row's. */
export type StockWindowKey =
    | 'low_stock'
    | 'best_sellers'
    | 'top_buyers'
    | 'preorder_slips';

const WINDOW_BUTTON = 'h-9.5 px-4 text-sm';

const LIST_BUTTON = cn(LINE_BUTTON, 'h-8.5 shrink-0 px-3 text-[13.5px]');

const FIELD =
    'h-11 w-full rounded-[9px] border border-slate-300 bg-white px-3.5 text-[15px] font-medium text-slate-950 transition outline-none placeholder:font-normal placeholder:text-slate-400 hover:border-slate-400 focus:border-[#16397f] focus:ring-4 focus:ring-blue-100';

const EMPTY = 'px-6 py-12 text-center text-sm text-slate-500';

/** The place of a best seller or a top buyer. */
const PLACE =
    'flex size-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-sm font-semibold';

/**
 * The Highlights on the Specialist's dashboard (the new look from the
 * approved picture, 11 Dec 2026): Best seller this month, Top buyer and
 * Preorders as rows, each with View all, which opens its window
 * (StockWindow). Reorder now is a card above.
 */
export default function Highlights({
    data,
    onOpen,
}: {
    data: StockCardsData;
    onOpen: (window: StockWindowKey) => void;
}) {
    const top = data.best_sellers.items[0];
    const topBuyer = data.top_buyers.items[0];
    const waiting = data.preorder_slips.all;

    return (
        <section
            data-test="highlights"
            className={cn(BOX, 'flex min-w-0 flex-col px-5.5 pt-3.25 pb-1.5')}
        >
            <h2 className="text-base leading-5.5 font-semibold">Highlights</h2>
            <Row
                icon={Star}
                title="Best seller this month"
                value={top ? top.product_name : 'None'}
                empty={!top}
                detail={
                    top
                        ? `${formatUnits(top.pieces, 'Piece')} sold`
                        : 'no sales this month'
                }
                testId="open-best-sellers"
                onOpen={() => onOpen('best_sellers')}
            />
            <Row
                icon={UserRound}
                title="Top buyer, last 3 months"
                value={topBuyer ? topBuyer.name : 'None'}
                empty={!topBuyer}
                detail={
                    topBuyer
                        ? `${formatPeso(topBuyer.spent_centavos)} spent`
                        : 'no sales yet'
                }
                testId="open-top-buyers"
                onOpen={() => onOpen('top_buyers')}
            />
            <Row
                icon={Timer}
                title="Preorders"
                value={`${waiting.toLocaleString('en-PH')} pending`}
                empty={waiting === 0}
                detail={
                    waiting === 0
                        ? 'no preorders awaiting stock'
                        : 'awaiting stock'
                }
                testId="open-preorders"
                onOpen={() => onOpen('preorder_slips')}
            />
        </section>
    );
}

/**
 * The window of the Reorder now card or of a Highlights row: on Top Buyers
 * the Specialist can tell the top buyers about a product in stock, and on
 * Preorders check which preorder slips are paid.
 */
export function StockWindow({
    open,
    data,
    onClose,
}: {
    open: StockWindowKey | null;
    data: StockCardsData;
    onClose: () => void;
}) {
    return (
        <Dialog
            open={open !== null}
            onOpenChange={(isOpen) => !isOpen && confirmLeave(onClose)}
        >
            <DialogContent className="flex max-h-[85vh] flex-col gap-0 overflow-hidden rounded-[22px] border-slate-200 p-0 sm:max-w-2xl [&>button:last-child]:hidden">
                {open === 'low_stock' && <LowStockList data={data} />}
                {open === 'best_sellers' && <BestSellerList data={data} />}
                {open === 'preorder_slips' && (
                    <PreorderSlipsList counts={data.preorder_slips} />
                )}
                {open === 'top_buyers' && (
                    <TopBuyersList data={data} onSent={onClose} />
                )}
            </DialogContent>
        </Dialog>
    );
}

/** One Highlights row: icon, small label, bold value, one line and View all. */
function Row({
    icon: Icon,
    title,
    value,
    empty,
    detail,
    testId,
    onOpen,
}: {
    icon: LucideIcon;
    title: string;
    value: string;
    /** Nothing to show yet: the value is grey. */
    empty: boolean;
    detail: string;
    testId: string;
    onOpen: () => void;
}) {
    return (
        <div className="flex flex-1 items-center gap-3 border-t border-slate-100 py-2.5 first-of-type:border-t-0">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-slate-100">
                <Icon size={18} />
            </span>
            <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] leading-4.25 text-slate-500">
                    {title}
                </p>
                <p
                    className={cn(
                        'truncate text-[15.5px] leading-5.25 font-semibold',
                        empty && 'text-slate-400',
                    )}
                    title={value}
                >
                    {value}
                </p>
                <p
                    className="truncate text-[13px] leading-4.25 text-slate-500"
                    title={detail}
                >
                    {detail}
                </p>
            </div>
            <button
                type="button"
                onClick={onOpen}
                aria-label={`View all: ${title}`}
                data-test={testId}
                className={cn(LINE_BUTTON, 'h-8 shrink-0 px-3 text-[13.5px]')}
            >
                View all
                <ArrowRight size={14} />
            </button>
        </div>
    );
}

function ListHeader({
    icon: Icon,
    title,
    description,
}: {
    icon: LucideIcon;
    title: string;
    description: string;
}) {
    return (
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4.5">
            <div className="flex items-start gap-3">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-slate-100">
                    <Icon size={21} />
                </span>
                <div>
                    <DialogTitle className="text-lg font-semibold">
                        {title}
                    </DialogTitle>
                    <DialogDescription className="text-sm text-slate-500">
                        {description}
                    </DialogDescription>
                </div>
            </div>
            <DialogClose className="flex size-10 shrink-0 items-center justify-center rounded-xl text-slate-400 transition hover:bg-slate-100 hover:text-slate-700">
                <X size={20} />
                <span className="sr-only">Close</span>
            </DialogClose>
        </div>
    );
}

function ListFooter({ children }: { children: ReactNode }) {
    return (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-6 py-3.5">
            {children}
            <DialogClose className={cn(LINE_BUTTON, WINDOW_BUTTON)}>
                Close
            </DialogClose>
        </div>
    );
}

function LowStockList({ data }: { data: StockCardsData }) {
    const { count, items } = data.low_stock;

    return (
        <>
            <ListHeader
                icon={ShoppingCart}
                title="Reorder Now"
                description={`${count} ${count === 1 ? 'item' : 'items'} at or below the Reorder Point, the emptiest first. Order more in the eStore; See stock shows how many to order.`}
            />
            <div className="min-h-0 flex-1 overflow-y-auto">
                {items.length === 0 ? (
                    <p className={EMPTY}>Nothing needs reordering.</p>
                ) : (
                    <ul className="divide-y divide-slate-100">
                        {items.map((item) => (
                            <li
                                key={item.product_id}
                                className="flex items-center justify-between gap-3 px-6 py-3.5"
                            >
                                <div className="min-w-0">
                                    <p className="truncate font-semibold">
                                        {item.product_name}
                                    </p>
                                    <p
                                        className={cn(
                                            'text-sm',
                                            item.out_of_stock
                                                ? 'font-medium text-red-700'
                                                : 'text-amber-700',
                                        )}
                                    >
                                        {item.out_of_stock
                                            ? 'Out of stock'
                                            : (item.low_sizes ??
                                              `${formatUnits(item.pieces_left, 'Piece')} left · Reorder Point ${formatUnits(item.warn_at, 'Piece')}`)}
                                    </p>
                                </div>
                                <Link
                                    href={ProductStockController.choose({
                                        query: { product: item.product_id },
                                    })}
                                    className={LIST_BUTTON}
                                >
                                    See stock
                                </Link>
                            </li>
                        ))}
                    </ul>
                )}
            </div>
            <ListFooter>
                <span className="text-sm text-slate-500">
                    {count > items.length
                        ? `Showing ${items.length} of ${count}.`
                        : ''}
                </span>
            </ListFooter>
        </>
    );
}

function BestSellerList({ data }: { data: StockCardsData }) {
    const { items, from } = data.best_sellers;

    return (
        <>
            <ListHeader
                icon={Star}
                title="Best Sellers This Month"
                description={`By pieces released since ${formatDateOrdered(from)}.`}
            />
            <div className="min-h-0 flex-1 overflow-y-auto">
                {items.length === 0 ? (
                    <p className={EMPTY}>
                        Nothing has been released this month yet.
                    </p>
                ) : (
                    <ol className="divide-y divide-slate-100">
                        {items.map((item, index) => (
                            <li
                                key={item.product_id}
                                className="flex items-center gap-4 px-6 py-3.5"
                            >
                                <span className={PLACE}>{index + 1}</span>
                                <span className="min-w-0 flex-1 truncate font-semibold">
                                    {item.product_name}
                                </span>
                                <span className="shrink-0 text-sm text-slate-500 tabular-nums">
                                    {formatUnits(item.pieces, 'Piece')}
                                </span>
                            </li>
                        ))}
                    </ol>
                )}
            </div>
            <ListFooter>
                <Link
                    href={SalesReportController.index({
                        query: { tab: 'sold' },
                    })}
                    className={cn(SOLID_BUTTON, WINDOW_BUTTON)}
                >
                    See Sales Report
                    <ArrowRight size={15} />
                </Link>
            </ListFooter>
        </>
    );
}

function priceText(from: number | null, to: number | null): string {
    if (from === null) {
        return '';
    }

    return from === to ? formatPeso(from) : `from ${formatPeso(from)}`;
}

/**
 * The buyers who spent the most on released orders in the last 3 months,
 * and Tell top buyers: a product in stock, how many of the top buyers, and
 * a short note; they get a notice and a phone notification.
 */
function TopBuyersList({
    data,
    onSent,
}: {
    data: StockCardsData;
    onSent: () => void;
}) {
    const { items, from, buyers_count, sizes, products, last } =
        data.top_buyers;
    const [telling, setTelling] = useState(false);
    const form = useForm<{ product_id: string; top: number; note: string }>({
        product_id: '',
        top: sizes[0] ?? 10,
        note: '',
    });
    const chosen = products.find(
        (product) => String(product.product_id) === form.data.product_id,
    );
    const recipients = Math.min(form.data.top, buyers_count);
    // Closing with a product or note chosen asks first.
    const unsaved = useUnsavedChanges(
        telling && form.isDirty && !form.processing,
    );
    const price = chosen
        ? priceText(chosen.price_from_centavos, chosen.price_to_centavos)
        : '';

    const send = () =>
        form.post(ProductAnnouncementController.store().url, {
            preserveScroll: true,
            preserveState: true,
            onSuccess: () => {
                form.reset();
                setTelling(false);
                onSent();
            },
        });

    if (telling) {
        return (
            <>
                {unsaved.prompt}
                <ListHeader
                    icon={Megaphone}
                    title="Tell top buyers about a product"
                    description="They get a notice in PROWARE and a notification on their phone. A product can be announced once a day."
                />
                <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5">
                    <label className="grid gap-1.5">
                        <span className="text-sm font-medium">
                            Product in stock
                        </span>
                        <select
                            value={form.data.product_id}
                            onChange={(event) => {
                                form.setData('product_id', event.target.value);
                                form.clearErrors('product_id');
                            }}
                            className={FIELD}
                        >
                            <option value="">Choose a product…</option>
                            {products.map((product) => (
                                <option
                                    key={product.product_id}
                                    value={product.product_id}
                                >
                                    {product.product_name}
                                    {product.arrived_on
                                        ? ` · arrived ${formatDateOrdered(product.arrived_on)}`
                                        : ''}
                                    {product.announced_at
                                        ? ` · announced ${formatDateOrdered(product.announced_at.slice(0, 10))}`
                                        : ''}
                                </option>
                            ))}
                        </select>
                        <span className="text-xs text-slate-500">
                            The latest to arrive are at the top.
                        </span>
                        <InputError message={form.errors.product_id} />
                    </label>

                    <div className="grid justify-items-start gap-1.5">
                        <span className="text-sm font-medium">Tell</span>
                        <Tabs
                            label="How many of the top buyers"
                            options={sizes.map((size) => ({
                                value: String(size),
                                label: `Top ${size} buyers`,
                            }))}
                            value={String(form.data.top)}
                            testId="tell-top"
                            onChange={(size) =>
                                form.setData('top', Number(size))
                            }
                        />
                        <span className="text-xs text-slate-500">
                            {buyers_count < form.data.top
                                ? `Only ${buyers_count} ${buyers_count === 1 ? 'buyer has' : 'buyers have'} bought in the last 3 months, so ${buyers_count === 1 ? 'that one gets' : 'they all get'} it.`
                                : `The ${form.data.top} buyers who spent the most in the last 3 months.`}
                        </span>
                        <InputError message={form.errors.top} />
                    </div>

                    <label className="grid gap-1.5">
                        <span className="text-sm font-medium">
                            Note (optional)
                        </span>
                        <input
                            type="text"
                            maxLength={120}
                            value={form.data.note}
                            onChange={(event) =>
                                form.setData('note', event.target.value)
                            }
                            placeholder="e.g. Limited stock."
                            className={FIELD}
                        />
                        <InputError message={form.errors.note} />
                    </label>

                    <div className="rounded-[14px] border border-slate-200 bg-slate-50 p-4">
                        <p className="text-[13px] text-slate-500">
                            What they will see
                        </p>
                        <p className="mt-1 font-semibold">
                            New in the store:{' '}
                            {chosen ? chosen.product_name : '…'}
                        </p>
                        <p className="text-sm text-slate-600">
                            It is in stock now{price ? ` at ${price}` : ''}.
                            {form.data.note.trim() &&
                                ` ${form.data.note.trim()}`}
                        </p>
                    </div>
                </div>
                <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 px-6 py-3.5">
                    <button
                        type="button"
                        onClick={() => setTelling(false)}
                        disabled={form.processing}
                        className={cn(
                            LINE_BUTTON,
                            WINDOW_BUTTON,
                            'disabled:opacity-60',
                        )}
                    >
                        Back
                    </button>
                    <button
                        type="button"
                        onClick={send}
                        disabled={form.processing}
                        data-test="send-to-buyers"
                        className={cn(
                            SOLID_BUTTON,
                            WINDOW_BUTTON,
                            'disabled:opacity-60',
                        )}
                    >
                        {form.processing ? (
                            <LoaderCircle size={15} className="animate-spin" />
                        ) : (
                            <Megaphone size={15} />
                        )}
                        Send to {recipients}{' '}
                        {recipients === 1 ? 'buyer' : 'buyers'}
                    </button>
                </div>
            </>
        );
    }

    return (
        <>
            <ListHeader
                icon={UserRound}
                title="Top Buyers"
                description={`Who spent the most on released orders since ${formatDateOrdered(from)} (${buyers_count} ${buyers_count === 1 ? 'buyer' : 'buyers'} in all).`}
            />
            <div className="min-h-0 flex-1 overflow-y-auto">
                {items.length === 0 ? (
                    <p className={EMPTY}>
                        No orders were released in the last 3 months.
                    </p>
                ) : (
                    <ol className="divide-y divide-slate-100">
                        {items.map((buyer, index) => (
                            <li
                                key={buyer.user_id}
                                className="flex items-center gap-4 px-6 py-3.5"
                            >
                                <span className={PLACE}>{index + 1}</span>
                                <div className="min-w-0 flex-1">
                                    <p className="truncate font-semibold">
                                        {buyer.name}
                                    </p>
                                    <p className="truncate text-xs text-slate-500">
                                        {buyer.email}
                                    </p>
                                </div>
                                <div className="shrink-0 text-right">
                                    <p className="font-semibold tabular-nums">
                                        {formatPeso(buyer.spent_centavos)}
                                    </p>
                                    <p className="text-xs text-slate-500">
                                        {buyer.orders}{' '}
                                        {buyer.orders === 1
                                            ? 'order'
                                            : 'orders'}{' '}
                                        · {formatUnits(buyer.pieces, 'Piece')}
                                    </p>
                                </div>
                            </li>
                        ))}
                    </ol>
                )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-6 py-3.5">
                <span className="min-w-50 flex-1 text-xs text-slate-500">
                    {items.length > 0 && products.length === 0
                        ? 'No product is in stock, so there is nothing to tell them about.'
                        : last
                          ? `Last sent: ${last.product_name} to ${last.recipients} ${last.recipients === 1 ? 'buyer' : 'buyers'}, ${formatDateTime(last.sent_at)}${last.sent_by ? ` by ${last.sent_by}` : ''}.`
                          : 'Nothing announced yet.'}
                </span>
                <div className="flex gap-2">
                    <DialogClose className={cn(LINE_BUTTON, WINDOW_BUTTON)}>
                        Close
                    </DialogClose>
                    <button
                        type="button"
                        disabled={items.length === 0 || products.length === 0}
                        onClick={() => setTelling(true)}
                        data-test="tell-top-buyers"
                        className={cn(
                            SOLID_BUTTON,
                            WINDOW_BUTTON,
                            'disabled:pointer-events-none disabled:opacity-40',
                        )}
                    >
                        <Megaphone size={15} />
                        Tell top buyers
                    </button>
                </div>
            </div>
        </>
    );
}

type SlipTab = 'to_verify' | 'paid' | 'all';

type PreorderSlipRow = {
    slip_id: number;
    number: string | null;
    buyer_name: string;
    buyer_id_number: string | null;
    is_staff: boolean;
    product_name: string;
    /** "L × 2, XL × 1" or "3 pcs". */
    items: string;
    pieces: number;
    amount_centavos: number;
    paid: boolean;
    paid_on: string | null;
    /** The OR# the cashier typed (none before 25 Nov 2026). */
    or_number: string | null;
    pay_from: string | null;
    pay_until: string | null;
};

/** One buyer with their slips: a buyer has one slip per press of Preorder. */
type PreorderBuyerRow = {
    buyer_id: number;
    buyer_name: string;
    buyer_id_number: string | null;
    is_staff: boolean;
    unpaid_slips: number;
    unpaid_centavos: number;
    slips: PreorderSlipRow[];
};

type PreorderSlipPage = {
    data: PreorderBuyerRow[];
    current_page: number;
    last_page: number;
    total: number;
    counts: StockCardsData['preorder_slips'];
};

const slipTabs: { key: SlipTab; label: string }[] = [
    { key: 'to_verify', label: 'Pending payment' },
    { key: 'paid', label: 'Paid' },
    { key: 'all', label: 'All' },
];

/**
 * The Preorders card: a shortcut to the preorder slips still waiting for
 * their items, unpaid first. The cashier records the payments; View slip
 * opens the slip (as when it is scanned), with Release once its items are
 * here.
 */
function PreorderSlipsList({
    counts: initialCounts,
}: {
    counts: StockCardsData['preorder_slips'];
}) {
    const http = useHttp<Record<string, never>, PreorderSlipPage>({});
    const [tab, setTab] = useState<SlipTab>('to_verify');
    const [search, setSearch] = useState('');
    const [page, setPage] = useState(1);
    const [result, setResult] = useState<PreorderSlipPage | null>(null);
    const [failed, setFailed] = useState(false);
    const [attempt, setAttempt] = useState(0);
    const latest = useRef(0);
    const counts = result?.counts ?? initialCounts;

    // Load the page as the Specialist switches tabs, pages or types.
    useEffect(() => {
        const requestNumber = ++latest.current;
        const timer = window.setTimeout(
            () =>
                void http
                    .get(
                        PreorderSlipController.index({
                            query: { tab, search: search.trim(), page },
                        }).url,
                        {
                            onSuccess: (response) => {
                                if (requestNumber === latest.current) {
                                    setResult(response);
                                    setFailed(false);
                                }
                            },
                        },
                    )
                    .catch(() => setFailed(true)),
            search === '' ? 0 : 300,
        );

        return () => window.clearTimeout(timer);
        // `http` changes on every render; only these should reload.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [tab, search, page, attempt]);

    const buyers = result?.data ?? [];

    return (
        <>
            <ListHeader
                icon={Timer}
                title="Preorders"
                description="Preorders waiting for their items, by buyer, unpaid first. The cashier records the payments; View slip opens the slip."
            />
            <div className="space-y-3 border-b border-slate-100 px-6 py-4">
                <Tabs
                    label="Preorder slips"
                    options={slipTabs.map((item) => ({
                        value: item.key,
                        label: item.label,
                        count: counts[item.key],
                    }))}
                    value={tab}
                    testId="slips"
                    onChange={(key) => {
                        setTab(key);
                        setPage(1);
                    }}
                />
                <SearchBar
                    value={search}
                    onChange={(value) => {
                        setSearch(value);
                        setPage(1);
                    }}
                    loading={search !== '' && http.processing}
                    found={failed || result === null ? null : result.total}
                    placeholder="Search slip number, OR# or buyer name"
                    label="Search slip number, OR# or buyer name"
                />
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
                {failed ? (
                    <div
                        role="alert"
                        className="flex flex-col items-center gap-3 px-6 py-12 text-center text-sm font-medium text-red-700"
                    >
                        The slips could not be loaded. Check the connection,
                        then try again.
                        <button
                            type="button"
                            onClick={() => {
                                setFailed(false);
                                setAttempt(attempt + 1);
                            }}
                            className={LIST_BUTTON}
                        >
                            <RotateCw size={14} />
                            Try again
                        </button>
                    </div>
                ) : result === null ? (
                    <div className="space-y-3 px-6 py-5">
                        {[0, 1, 2].map((key) => (
                            <div
                                key={key}
                                className="h-16 animate-pulse rounded-[14px] bg-slate-100"
                            />
                        ))}
                    </div>
                ) : buyers.length === 0 ? (
                    <p className={EMPTY}>
                        {search.trim() !== ''
                            ? `No slip, OR# or buyer in ${slipTabs.find((item) => item.key === tab)?.label} matches "${search.trim()}".`
                            : tab === 'to_verify'
                              ? 'Every preorder slip waiting for its items is paid.'
                              : tab === 'paid'
                                ? 'No paid preorder slip is waiting for its items.'
                                : 'No preorder slip is waiting for its items.'}
                    </p>
                ) : (
                    <ul
                        className={cn(
                            'space-y-3 px-6 py-4',
                            http.processing && 'opacity-60',
                        )}
                    >
                        {buyers.map((buyer) => (
                            <li
                                key={buyer.buyer_id}
                                className="overflow-hidden rounded-[14px] border border-slate-200"
                            >
                                <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 px-4 py-3">
                                    <p className="flex flex-wrap items-center gap-1.5 font-semibold">
                                        {buyer.buyer_name}
                                        {buyer.is_staff && <StaffTag />}
                                        {buyer.buyer_id_number && (
                                            <span className="text-sm font-normal text-slate-500">
                                                {buyer.buyer_id_number}
                                            </span>
                                        )}
                                    </p>
                                    <StatusTag
                                        tone={
                                            buyer.unpaid_slips > 0
                                                ? 'amber'
                                                : 'green'
                                        }
                                    >
                                        {buyer.unpaid_slips > 0
                                            ? `Not paid: ${formatPeso(buyer.unpaid_centavos)}`
                                            : 'All paid'}
                                    </StatusTag>
                                </div>
                                <ul className="divide-y divide-slate-100">
                                    {buyer.slips.map((row) => (
                                        <li
                                            key={row.slip_id}
                                            className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                                        >
                                            <div className="min-w-0 space-y-0.5">
                                                <p className="text-sm font-medium">
                                                    {row.product_name}:{' '}
                                                    {row.items}
                                                </p>
                                                <p className="text-sm text-slate-500">
                                                    {row.number} ·{' '}
                                                    <span className="font-semibold text-slate-950">
                                                        {formatPeso(
                                                            row.amount_centavos,
                                                        )}
                                                    </span>{' '}
                                                    ·{' '}
                                                    {row.paid ? (
                                                        <>
                                                            <span className="font-medium text-green-700">
                                                                Paid{' '}
                                                                {formatDateOrdered(
                                                                    row.paid_on,
                                                                )}
                                                            </span>
                                                            {row.or_number && (
                                                                <span className="font-medium text-slate-950">
                                                                    {' '}
                                                                    · OR#{' '}
                                                                    {
                                                                        row.or_number
                                                                    }
                                                                </span>
                                                            )}
                                                        </>
                                                    ) : (
                                                        <span className="font-medium text-amber-700">
                                                            {row.pay_until ===
                                                            null
                                                                ? 'Pending payment'
                                                                : `Pending payment · pay ${formatDateOrdered(row.pay_from)} to ${formatDateOrdered(row.pay_until)}`}
                                                        </span>
                                                    )}
                                                </p>
                                            </div>
                                            <Link
                                                href={
                                                    OrderController.slip({
                                                        query: {
                                                            code:
                                                                row.number ??
                                                                '',
                                                        },
                                                    }).url
                                                }
                                                className={cn(
                                                    LIST_BUTTON,
                                                    'self-start sm:self-auto',
                                                )}
                                            >
                                                <FileText size={14} />
                                                View slip
                                            </Link>
                                        </li>
                                    ))}
                                </ul>
                            </li>
                        ))}
                    </ul>
                )}
            </div>
            <ListFooter>
                {result !== null && result.last_page > 1 ? (
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            disabled={page <= 1 || http.processing}
                            onClick={() => setPage(page - 1)}
                            className={cn(LIST_BUTTON, 'disabled:opacity-40')}
                        >
                            Previous
                        </button>
                        <span className="text-sm text-slate-500">
                            Page {result.current_page} of {result.last_page}
                        </span>
                        <button
                            type="button"
                            disabled={
                                page >= result.last_page || http.processing
                            }
                            onClick={() => setPage(page + 1)}
                            className={cn(LIST_BUTTON, 'disabled:opacity-40')}
                        >
                            Next
                        </button>
                    </div>
                ) : (
                    <span className="text-sm text-slate-500">
                        {result !== null && result.total > 0
                            ? `${result.total.toLocaleString('en-PH')} ${result.total === 1 ? 'buyer' : 'buyers'}`
                            : ''}
                    </span>
                )}
            </ListFooter>
        </>
    );
}
