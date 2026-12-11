import { useForm, useHttp } from '@inertiajs/react';
import { CircleAlert, Flame, LoaderCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import ProductSaleController from '@/actions/App/Http/Controllers/ProductSaleController';
import EndSaleButton from '@/components/end-sale-button';
import { LINE_BUTTON, SOLID_BUTTON } from '@/components/new-look';
import {
    WINDOW,
    WindowFailed,
    WindowLoading,
    WindowTop,
} from '@/components/new-look-window';
import RequiredLabel from '@/components/required-label';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/dialog';
import { useUnsavedChanges } from '@/hooks/use-unsaved-changes';
import { confirmLeave } from '@/lib/back-guard';
import { formatDateOrdered, formatDateTime, formatPeso } from '@/lib/format';
import { priceInput, wholeNumberInput } from '@/lib/number-input';
import { formatUnits } from '@/lib/units';
import { cn } from '@/lib/utils';
import type { ProductListItem, ProductSaleDetails } from '@/types';

const inputClassName =
    'h-10.5 rounded-[9px] border border-slate-200 bg-white text-[15px] font-medium text-slate-950 tabular-nums transition outline-none hover:border-slate-300 focus:border-blue-400 focus:ring-4 focus:ring-blue-100 aria-invalid:border-red-300 aria-invalid:focus:border-red-400 aria-invalid:focus:ring-red-100';

type SaleForm = {
    sale_price: string;
    /** Sale price by normal price, when the variants' prices differ. */
    group_sale_prices: Record<string, string>;
    pack_sale_prices: Record<string, string>;
    days: string;
};

type SoldVariants = ProductSaleDetails['price_groups'][number]['variants'];

/** "280" or "279.50" → 27950; anything else → null. */
function toCentavos(pesos: string): number | null {
    const trimmed = pesos.trim();

    return /^\d+(\.\d{1,2})?$/.test(trimmed)
        ? Math.round(Number(trimmed) * 100)
        : null;
}

/** Pesos as typed in the form: 28000 → "280", 27950 → "279.50". */
function toPesos(centavos: number | null): string {
    if (centavos === null) {
        return '';
    }

    return centavos % 100 === 0
        ? String(centavos / 100)
        : (centavos / 100).toFixed(2);
}

/**
 * The window where the Specialist puts a product On Sale, or changes or ends
 * its sale (the new look, 11 Dec 2026, from the approved pictures): a sale
 * price per piece (one for all variants with the same price, e.g. every
 * color; one per price when sizes are priced differently), optional sale
 * prices for packs, and how many days it lasts. A price that is not lower
 * than the normal one, or is below the Cost, is refused here with the
 * reason; the server checks it again.
 */
export default function PutOnSaleDialog({
    product,
    onClose,
}: {
    /** The product to sell; null when closed. */
    product: Pick<ProductListItem, 'id' | 'name' | 'status'> | null;
    onClose: () => void;
}) {
    const http = useHttp<Record<string, never>, ProductSaleDetails>({});
    const [details, setDetails] = useState<ProductSaleDetails | null>(null);
    const [failed, setFailed] = useState(false);
    const productId = product?.id ?? null;

    const load = (id: number) => {
        const failedToLoad = () => {
            setFailed(true);

            return false;
        };

        setDetails(null);
        setFailed(false);

        void http
            .get(ProductSaleController.show(id).url, {
                onSuccess: (response) => setDetails(response),
                onHttpException: failedToLoad,
                onNetworkError: failedToLoad,
            })
            .catch(failedToLoad);
    };

    useEffect(() => {
        if (productId !== null) {
            load(productId);
        }
        // Load once per opened product; `http` changes on every render.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [productId]);

    return (
        <Dialog
            open={product !== null}
            onOpenChange={(open) => !open && confirmLeave(onClose)}
        >
            <DialogContent className={cn(WINDOW, 'sm:max-w-140')}>
                {details === null ? (
                    <>
                        <WindowTop
                            icon={Flame}
                            title={
                                product?.status === 'on_sale'
                                    ? 'Change Sale'
                                    : 'Put on Sale'
                            }
                            detail={product?.name ?? ''}
                        />
                        {failed ? (
                            <WindowFailed
                                title="The prices could not be loaded"
                                onRetry={() =>
                                    productId !== null && load(productId)
                                }
                            />
                        ) : (
                            <WindowLoading text="Loading the prices..." />
                        )}
                    </>
                ) : (
                    <SaleFormBody
                        key={details.id}
                        details={details}
                        onClose={onClose}
                    />
                )}
            </DialogContent>
        </Dialog>
    );
}

function SaleFormBody({
    details,
    onClose,
}: {
    details: ProductSaleDetails;
    onClose: () => void;
}) {
    const runningDays = details.sale?.ends_at
        ? Math.max(
              1,
              Math.round(
                  (new Date(details.sale.ends_at).setHours(0, 0, 0, 0) -
                      new Date().setHours(0, 0, 0, 0)) /
                      86_400_000,
              ),
          )
        : 7;

    // Variants with different normal prices get a sale price per price.
    const byPrice = details.sold_by_piece && details.price_groups.length > 1;
    const onePrice =
        details.sold_by_piece && !byPrice ? details.piece_price_centavos : null;

    const form = useForm<SaleForm>({
        sale_price: toPesos(
            details.sale?.sale_price_centavos ??
                details.price_groups[0]?.sale_price_centavos ??
                null,
        ),
        group_sale_prices: Object.fromEntries(
            details.price_groups.map((group) => [
                String(group.price_centavos),
                toPesos(group.sale_price_centavos),
            ]),
        ),
        pack_sale_prices: Object.fromEntries(
            details.packs.map((pack) => [
                String(pack.id),
                toPesos(pack.sale_price_centavos),
            ]),
        ),
        days: String(runningDays),
    });
    const { data, setData, processing } = form;
    const errors = form.errors as Record<string, string | undefined>;
    // Closing with a changed price or days asks first.
    const unsaved = useUnsavedChanges(form.isDirty && !processing, {
        newLook: true,
    });

    const days = Number(data.days);
    const daysFit =
        Number.isInteger(days) && days >= 1 && days <= details.max_days;
    const endsAt = daysFit ? lastMoment(days) : null;

    const cost = details.cost_per_piece_centavos;
    const pieceSale = toCentavos(data.sale_price);

    // Every price that can be typed, with what is wrong with it.
    const pieceProblem =
        onePrice === null
            ? null
            : priceProblem(data.sale_price, onePrice, cost, 'piece');
    const groups = (byPrice ? details.price_groups : []).map((group) => {
        const typed =
            data.group_sale_prices[String(group.price_centavos)] ?? '';

        return {
            ...group,
            key: String(group.price_centavos),
            typed,
            problem: priceProblem(typed, group.price_centavos, cost, 'piece'),
        };
    });
    const packs = details.packs.map((pack) => {
        const typed = data.pack_sale_prices[String(pack.id)] ?? '';
        const packCost = cost === null ? null : cost * pack.pieces;

        return {
            ...pack,
            key: String(pack.id),
            typed,
            cost: packCost,
            problem: priceProblem(
                typed,
                pack.price_centavos,
                packCost,
                pack.name,
            ),
        };
    });

    const typedPrices = [
        ...(onePrice === null ? [] : [data.sale_price]),
        ...groups.map((group) => group.typed),
        ...packs.map((pack) => pack.typed),
    ];
    // A product sold only by one pack: that price is needed.
    const onlyPrice = typedPrices.length === 1;
    const noPrice = typedPrices.every((typed) => typed.trim() === '');
    const hasProblem =
        pieceProblem !== null ||
        groups.some((group) => group.problem !== null) ||
        packs.some((pack) => pack.problem !== null);
    // Why the button is off, as one short line; null once it can be saved.
    const missing = hasProblem
        ? 'Fix the price marked in red first.'
        : noPrice
          ? 'Enter the sale price.'
          : !daysFit
            ? 'Enter how many days the sale lasts.'
            : null;

    return (
        <form
            onSubmit={(event) => {
                event.preventDefault();

                if (missing !== null) {
                    return;
                }

                form.transform((current) => ({
                    sale_price: onePrice === null ? '' : current.sale_price,
                    group_sale_prices: byPrice ? current.group_sale_prices : {},
                    pack_sale_prices: current.pack_sale_prices,
                    days: current.days,
                }));
                form.post(ProductSaleController.store(details.id).url, {
                    preserveScroll: true,
                    onSuccess: onClose,
                });
            }}
            className="flex min-h-0 flex-1 flex-col"
        >
            {unsaved.prompt}
            <WindowTop
                icon={Flame}
                title={details.sale ? 'Change Sale' : 'Put on Sale'}
                detail={`${details.name} · ${formatUnits(details.stock_on_hand, 'Piece')} in stock${details.sale?.ends_at ? ` · on sale until ${formatDateOrdered(details.sale.ends_at)}` : ''}`}
            />

            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-4.5">
                {details.sold_by_piece && (
                    <Facts
                        normal={details.price_groups.map(
                            (group) => group.price_centavos,
                        )}
                        cost={cost}
                        // The new price, once it is one that students can pay.
                        sale={
                            onePrice !== null &&
                            pieceSale !== null &&
                            pieceSale > 0 &&
                            pieceSale < onePrice
                                ? pieceSale
                                : null
                        }
                        showsSale={onePrice !== null}
                    />
                )}

                {onePrice !== null && (
                    <PriceField
                        label="Sale price per piece"
                        // A pack may be put on sale by itself.
                        required={packs.length === 0}
                        value={data.sale_price}
                        testId="sale-price"
                        problem={pieceProblem ?? errors.sale_price}
                        onChange={(value) => {
                            setData('sale_price', value);
                            form.clearErrors();
                        }}
                    >
                        {variantsLine(
                            details.price_groups[0]?.variants ?? [],
                            'all',
                        )}
                    </PriceField>
                )}

                {byPrice && (
                    <section className="space-y-3">
                        <div>
                            <h3 className="text-sm font-medium">
                                <RequiredLabel
                                    starOnly
                                    required={packs.length === 0 && noPrice}
                                >
                                    Sale price per piece
                                </RequiredLabel>
                            </h3>
                            <p className="text-[13px] text-slate-500">
                                These variants have different prices, so each
                                price gets its own sale price. Leave one empty
                                to keep those variants at their normal price.
                            </p>
                        </div>
                        {groups.map((group) => (
                            <div
                                key={group.key}
                                className="rounded-[14px] border border-slate-200 px-4 py-3.5"
                            >
                                <PriceField
                                    label={`Normally ${formatPeso(group.price_centavos)} / pc`}
                                    value={group.typed}
                                    testId={`group-price-${group.key}`}
                                    problem={
                                        group.problem ??
                                        errors[`group_sale_prices.${group.key}`]
                                    }
                                    onChange={(value) => {
                                        setData('group_sale_prices', {
                                            ...data.group_sale_prices,
                                            [group.key]: value,
                                        });
                                        form.clearErrors();
                                    }}
                                >
                                    {variantsLine(group.variants, 'these')}
                                </PriceField>
                            </div>
                        ))}
                        <Problem message={errors.sale_price} />
                    </section>
                )}

                {packs.map((pack) => (
                    <PriceField
                        key={pack.key}
                        label={`Sale price per ${pack.name} of ${pack.pieces}${onlyPrice ? '' : ' (optional)'}`}
                        required={onlyPrice}
                        value={pack.typed}
                        testId={`pack-price-${pack.key}`}
                        problem={
                            pack.problem ??
                            errors[`pack_sale_prices.${pack.key}`]
                        }
                        onChange={(value) => {
                            setData('pack_sale_prices', {
                                ...data.pack_sale_prices,
                                [pack.key]: value,
                            });
                            form.clearErrors();
                        }}
                    >
                        Normal price {formatPeso(pack.price_centavos)}
                        {pack.cost !== null &&
                            ` · Cost ${formatPeso(pack.cost)}`}
                        {onlyPrice
                            ? ''
                            : '. Leave it empty to keep the normal price.'}
                    </PriceField>
                ))}

                <label className="block text-sm font-medium">
                    <RequiredLabel starOnly required={data.days.trim() === ''}>
                        How many days?
                    </RequiredLabel>
                    <span className="mt-1.5 flex items-center gap-2.5">
                        <input
                            value={data.days}
                            onChange={(event) => {
                                setData(
                                    'days',
                                    wholeNumberInput(
                                        event.target.value,
                                        details.max_days,
                                    ),
                                );
                                form.clearErrors();
                            }}
                            inputMode="numeric"
                            data-test="sale-days"
                            aria-invalid={errors.days ? true : undefined}
                            className={cn(inputClassName, 'w-24 px-3.5')}
                        />
                        <span className="font-normal text-slate-500">
                            days (1–{details.max_days})
                        </span>
                    </span>
                    {endsAt && (
                        <span
                            data-test="sale-ends"
                            className="mt-1.5 block text-[13px] font-normal text-slate-500"
                        >
                            Ends{' '}
                            <span className="font-semibold text-slate-950">
                                {formatDateTime(endsAt.toISOString())}
                            </span>
                            , then it goes back to its normal price by itself.
                        </span>
                    )}
                    <Problem message={errors.days} />
                </label>
            </div>

            <footer className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-t border-slate-200 px-6 py-3.5">
                <div>
                    {details.sale && (
                        <EndSaleButton
                            newLook
                            productId={details.id}
                            productName={details.name}
                            onEnded={onClose}
                        />
                    )}
                </div>
                <div className="flex flex-wrap items-center justify-end gap-2">
                    {missing !== null && (
                        <span
                            role="status"
                            data-test="sale-missing"
                            className="mr-1 text-[13px] text-slate-500"
                        >
                            {missing}
                        </span>
                    )}
                    <DialogClose
                        className={cn(LINE_BUTTON, 'h-9.5 px-4 text-sm')}
                    >
                        Cancel
                    </DialogClose>
                    <button
                        type="submit"
                        data-test="save-sale"
                        disabled={processing || missing !== null}
                        className={cn(
                            SOLID_BUTTON,
                            'h-9.5 px-4 text-sm disabled:pointer-events-none disabled:opacity-40',
                        )}
                    >
                        {processing ? (
                            <LoaderCircle size={16} className="animate-spin" />
                        ) : (
                            <Flame size={16} />
                        )}
                        {details.sale ? 'Save Changes' : 'Put on Sale'}
                    </button>
                </div>
            </footer>
        </form>
    );
}

/** A sale runs until the end of its last day. */
function lastMoment(days: number): Date {
    const end = new Date();
    end.setDate(end.getDate() + days);
    end.setHours(23, 59, 0, 0);

    return end;
}

/** Why a typed sale price is refused; null when it is fine or still empty. */
function priceProblem(
    typed: string,
    normal: number,
    cost: number | null,
    unit: string,
): string | null {
    if (typed.trim() === '') {
        return null;
    }

    const sale = toCentavos(typed);

    if (sale === null) {
        return 'Enter the sale price in pesos, e.g. 280 or 279.50.';
    }

    if (sale <= 0) {
        return 'The sale price must be more than ₱0.';
    }

    if (sale >= normal) {
        return `The sale price must be lower than the normal price, ${formatPeso(normal)}.`;
    }

    return cost !== null && sale < cost
        ? `This price is below the Cost of ${formatPeso(cost)}: PROWARE would lose ${formatPeso(cost - sale)} on each ${unit}. A sale price cannot be lower than the Cost.`
        : null;
}

/** "Applies to all 3 variants: S 3 pcs · M 3 pcs · L 4 pcs."; nothing for one. */
function variantsLine(
    variants: SoldVariants,
    which: 'all' | 'these',
): string | null {
    const names = variants
        .map(
            (variant) =>
                `${variant.label} ${formatUnits(variant.stock_on_hand, 'Piece')}`,
        )
        .join(' · ');

    if (which === 'these') {
        return `Applies to ${names}.`;
    }

    return variants.length > 1
        ? `Applies to all ${variants.length} variants: ${names}.`
        : null;
}

/** The normal price, what PROWARE paid, and what students will see. */
function Facts({
    normal,
    cost,
    sale,
    showsSale,
}: {
    /** Every normal price, the lowest first. */
    normal: number[];
    cost: number | null;
    sale: number | null;
    /** Only when one sale price applies to the whole product. */
    showsSale: boolean;
}) {
    const lowest = normal[0] ?? null;
    const highest = normal.at(-1) ?? null;

    return (
        <dl
            data-test="sale-facts"
            className="grid divide-y divide-slate-200 rounded-[14px] border border-slate-200 tabular-nums sm:auto-cols-fr sm:grid-flow-col sm:divide-x sm:divide-y-0"
        >
            <Fact label="Normal Price">
                {lowest === highest
                    ? formatPeso(lowest)
                    : `${formatPeso(lowest)} to ${formatPeso(highest)}`}
            </Fact>
            {cost !== null && (
                <Fact
                    label="Cost"
                    title="What PROWARE paid on the eStore order, per piece"
                >
                    {formatPeso(cost)}
                </Fact>
            )}
            {showsSale && (
                <Fact label="Students See">
                    {sale !== null && (
                        <span className="mr-1.5 text-[15px] font-medium text-slate-400 line-through">
                            {formatPeso(lowest)}
                        </span>
                    )}
                    {formatPeso(sale ?? lowest)}
                </Fact>
            )}
        </dl>
    );
}

function Fact({
    label,
    title,
    children,
}: {
    label: string;
    title?: string;
    children: ReactNode;
}) {
    return (
        <div className="px-4.5 py-2.75" title={title}>
            <dt className="text-[13px] text-slate-500">{label}</dt>
            <dd className="text-[17px] font-semibold whitespace-nowrap">
                {children}
            </dd>
        </div>
    );
}

/** One sale price, with what is wrong with it or a line about it. */
function PriceField({
    label,
    required = false,
    value,
    testId,
    problem,
    onChange,
    children,
}: {
    label: string;
    required?: boolean;
    value: string;
    testId: string;
    problem?: string;
    onChange: (value: string) => void;
    /** A line about the price, shown while nothing is wrong. */
    children?: ReactNode;
}) {
    return (
        <label className="block text-sm font-medium">
            <RequiredLabel starOnly required={required && value.trim() === ''}>
                {label}
            </RequiredLabel>
            <span className="relative mt-1.5 block">
                <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[15px] font-normal text-slate-500">
                    ₱
                </span>
                <input
                    value={value}
                    onChange={(event) =>
                        onChange(priceInput(event.target.value))
                    }
                    inputMode="decimal"
                    data-test={testId}
                    aria-invalid={problem ? true : undefined}
                    className={cn(inputClassName, 'w-full pr-3.5 pl-8')}
                />
            </span>
            {problem ? (
                <Problem message={problem} />
            ) : (
                children && (
                    <span className="mt-1.5 block text-[13px] font-normal text-slate-500">
                        {children}
                    </span>
                )
            )}
        </label>
    );
}

function Problem({ message }: { message?: string }) {
    return message ? (
        <span
            role="alert"
            data-test="sale-problem"
            className="mt-1.5 flex items-start gap-2 text-[13px] leading-5 font-normal text-red-700"
        >
            <CircleAlert size={16} className="mt-0.5 shrink-0" />
            {message}
        </span>
    ) : null;
}
