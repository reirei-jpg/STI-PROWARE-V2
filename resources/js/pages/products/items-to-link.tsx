import { Head, Link, router, usePage } from '@inertiajs/react';
import { ArrowLeft, CircleCheck, Link2, SearchX } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import ItemLinkController from '@/actions/App/Http/Controllers/ItemLinkController';
import ProductController from '@/actions/App/Http/Controllers/ProductController';
import InputError from '@/components/input-error';
import LinkItemDialog, {
    CreateProductLink,
} from '@/components/link-item-dialog';
import {
    BOX,
    LINE_BUTTON,
    NothingHere,
    PageTop,
    SearchBar,
    SOLID_BUTTON,
} from '@/components/new-look';
import Pagination from '@/components/pagination';
import { TableScroll } from '@/components/panel';
import { HelpTip } from '@/components/product-form-parts';
import { formatDateOrdered, formatPeso } from '@/lib/format';
import { counted } from '@/lib/units';
import { cn, isSameSearch } from '@/lib/utils';
import type { ItemsToLinkFilters, ItemToLink, Paginated } from '@/types';

const SEARCH_LABEL = 'Search by Item Code or description';

/**
 * Unlinked Items (the new look, 11 Dec 2026, from the approved pictures):
 * eStore items from scanned orders that are not linked to a product yet, the
 * ones already received first. Linking an item (or creating a product from
 * it) is done once; after that its deliveries go into stock by themselves.
 */
export default function ItemsToLink({
    items,
    filters,
}: {
    items: Paginated<ItemToLink>;
    filters: ItemsToLinkFilters;
}) {
    const { errors } = usePage<{ errors: Record<string, string> }>().props;
    const [search, setSearch] = useState(filters.search ?? '');
    const [loading, setLoading] = useState(false);
    const [linking, setLinking] = useState<ItemToLink | null>(null);
    const firstRender = useRef(true);

    const show = (typed: string) =>
        router.get(
            ItemLinkController.index().url,
            typed.trim() === '' ? {} : { search: typed.trim() },
            {
                preserveState: true,
                preserveScroll: true,
                replace: true,
                onStart: () => setLoading(true),
                onFinish: () => setLoading(false),
            },
        );

    // Search as the Specialist types, after a short pause.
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
        // Only the typed text should trigger a search.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [search]);

    return (
        <>
            <Head title="Unlinked Items" />

            <div className="space-y-3.5">
                <PageTop title="Unlinked Items">
                    <Link
                        href={ProductController.index()}
                        className={cn(LINE_BUTTON, 'h-9 px-3.75 text-sm')}
                    >
                        <ArrowLeft size={16} />
                        Back to All Products
                    </Link>
                </PageTop>

                <section className={BOX}>
                    <div className="px-4.5 py-3.75">
                        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
                            <SearchBar
                                value={search}
                                onChange={setSearch}
                                loading={loading}
                                found={
                                    isSameSearch(search, filters.search)
                                        ? items.total
                                        : null
                                }
                                maxLength={120}
                                placeholder={SEARCH_LABEL}
                                label={SEARCH_LABEL}
                            />
                            <p className="text-sm text-slate-500">
                                Link each item once. After that, its deliveries
                                go into stock by themselves.
                            </p>
                        </div>
                        <InputError className="mt-2" message={errors.search} />
                    </div>

                    <div
                        aria-busy={loading}
                        className={cn(
                            'overflow-hidden rounded-b-[21px] border-t border-slate-200 transition-opacity',
                            loading && 'pointer-events-none opacity-50',
                        )}
                    >
                        {items.data.length > 0 ? (
                            <>
                                <TableScroll
                                    stickyActions
                                    className="max-h-none [&_tbody_td:last-child]:shadow-none [&_tbody_tr:hover_td:last-child]:bg-slate-50 [&_thead_th]:shadow-none"
                                >
                                    <table className="w-full min-w-250 text-sm tabular-nums">
                                        <thead>
                                            <tr className="text-left text-[13px] text-slate-500 [&>th]:px-3.5 [&>th]:py-2.25 [&>th]:font-medium [&>th]:whitespace-nowrap [&>th:first-child]:pl-4.5 [&>th:last-child]:pr-4.5">
                                                <th>eStore Item</th>
                                                <th className="text-right">
                                                    Unit Price
                                                </th>
                                                <th>Last Ordered</th>
                                                <th className="text-right">
                                                    <span className="inline-flex items-center gap-1.25">
                                                        QTY Ordered
                                                        <HelpTip about="QTY Ordered">
                                                            As counted on the
                                                            eStore. One can be a
                                                            piece or a whole
                                                            pack; you choose
                                                            which when you link
                                                            the item.
                                                        </HelpTip>
                                                    </span>
                                                </th>
                                                <th className="text-right">
                                                    Received, Not in Stock
                                                </th>
                                                <th>
                                                    <span className="sr-only">
                                                        Actions
                                                    </span>
                                                </th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {items.data.map((item) => (
                                                <ItemLine
                                                    key={item.item_code}
                                                    item={item}
                                                    onLink={() =>
                                                        setLinking(item)
                                                    }
                                                />
                                            ))}
                                        </tbody>
                                    </table>
                                </TableScroll>
                                <Pagination
                                    pagination={items}
                                    itemName="items"
                                />
                            </>
                        ) : filters.search ? (
                            <NothingHere
                                icon={SearchX}
                                title={`No items match "${filters.search}"`}
                                detail="It may be linked already. Check the Item Code or description typed."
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
                                icon={CircleCheck}
                                title="Every eStore item is linked to a product"
                                detail="New items show up here when you scan an eStore order that has them."
                            />
                        )}
                    </div>
                </section>
            </div>

            <LinkItemDialog item={linking} onClose={() => setLinking(null)} />
        </>
    );
}

ItemsToLink.layout = { newLook: true };

/** One eStore item: what was ordered, what already came, and its buttons. */
function ItemLine({ item, onLink }: { item: ItemToLink; onLink: () => void }) {
    return (
        <tr
            data-test="item-row"
            className="border-t border-slate-200 transition hover:bg-slate-50 [&>td]:px-3.5 [&>td]:py-2.25 [&>td:first-child]:pl-4.5 [&>td:last-child]:pr-4.5"
        >
            <td>
                <span className="block font-semibold">{item.description}</span>
                <span className="block text-[13px] text-slate-500">
                    {[item.item_code, item.category]
                        .filter(Boolean)
                        .join(' · ')}
                </span>
            </td>
            <td className="text-right whitespace-nowrap">
                {formatPeso(item.unit_price_centavos)}
            </td>
            <td className="whitespace-nowrap">
                {item.latest_order_number && (
                    <span className="block">#{item.latest_order_number}</span>
                )}
                <span className="block text-[13px] text-slate-500">
                    {formatDateOrdered(item.latest_date_ordered)}
                </span>
            </td>
            <td className="text-right whitespace-nowrap">
                <span className="block font-semibold">
                    {item.quantity_ordered.toLocaleString('en-PH')}
                </span>
                <span className="block text-[13px] text-slate-500">
                    {counted(item.orders_count, 'order', 'orders')}
                </span>
            </td>
            <td className="text-right whitespace-nowrap">
                {item.waiting_for_stock > 0 ? (
                    <>
                        <span className="block text-base leading-5 font-semibold text-amber-700">
                            {item.waiting_for_stock.toLocaleString('en-PH')}
                        </span>
                        <span className="block text-[13px] text-slate-500">
                            waiting to be added
                        </span>
                    </>
                ) : (
                    <span className="text-slate-500">Not received yet</span>
                )}
            </td>
            <td>
                <div className="flex justify-end gap-2">
                    <CreateProductLink item={item} inRow />
                    <button
                        type="button"
                        data-test="link-to-product"
                        onClick={onLink}
                        aria-label={`Link ${item.description} to a product`}
                        className={cn(SOLID_BUTTON, 'h-8.5 px-3 text-sm')}
                    >
                        <Link2 size={15} />
                        Link
                        <span className="-ml-1 hidden md:inline">
                            to a Product
                        </span>
                    </button>
                </div>
            </td>
        </tr>
    );
}
