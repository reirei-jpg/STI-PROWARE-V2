import { Head, Link, router, useForm } from '@inertiajs/react';
import {
    ArrowLeft,
    ArrowRight,
    CircleAlert,
    History,
    ImagePlus,
    Link2,
    LoaderCircle,
    Package,
    Plus,
    Save,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import ProductController from '@/actions/App/Http/Controllers/ProductController';
import ConfirmDialog from '@/components/confirm-dialog';
import DraftRestoredNotice from '@/components/draft-restored-notice';
import EndSaleButton from '@/components/end-sale-button';
import {
    BOX,
    LINE_BUTTON,
    PageTop,
    SOLID_BUTTON,
    StatusTag,
    TAB_ROW,
    tabClassName,
} from '@/components/new-look';
import type { StatusTone } from '@/components/new-look';
import {
    Field,
    FormCard,
    HelpTip,
    InputBox,
    Note,
    OptionChoices,
    PesoBox,
    Problem,
    SelectBox,
    SmallButton,
    TickBox,
} from '@/components/product-form-parts';
import RequiredLabel from '@/components/required-label';
import StockHistoryDialog from '@/components/stock-history-dialog';
import { useFormDraft } from '@/hooks/use-form-draft';
import { useUnsavedChanges } from '@/hooks/use-unsaved-changes';
import { formatDateTime, formatPeso } from '@/lib/format';
import { nextProductCode, variantCodes } from '@/lib/item-codes';
import { wholeNumberInput } from '@/lib/number-input';
import { optionPresets } from '@/lib/product-option-presets';
import { variantCombinations } from '@/lib/product-variants';
import { tidyProductName } from '@/lib/product-name';
import { formatUnits } from '@/lib/units';
import { cn } from '@/lib/utils';
import type {
    EditableProduct,
    ProductFromItem,
    ProductOptionInput,
    ProductPackInput,
    ProductStatus,
    VariantStatus,
} from '@/types';

const MAX_PHOTOS = 6;
/** The largest photo the server takes (SaveProductRequest::MAX_PHOTO_KB). */
const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_OPTIONS = 3;
const MAX_PACKS = 5;

/** The highest Most per buyer (ProductBuyerLimit::MAX). */
const MOST_PER_BUYER_MAX = 10000;

/** The expected arrival filled in from the close date: 2 to 3 weeks after it. */
const ARRIVAL_STARTS_AFTER_DAYS = 14;
const ARRIVAL_ENDS_AFTER_DAYS = 21;

/** "2026-10-30" plus 14 days = "2026-11-13". */
function addDays(date: string, days: number): string {
    const day = new Date(`${date}T00:00:00Z`);
    day.setUTCDate(day.getUTCDate() + days);

    return day.toISOString().slice(0, 10);
}

/** "2026-11-13" as "Nov 13, 2026". */
function formatDay(date: string): string {
    return new Date(`${date}T00:00:00`).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
    });
}

type PhotoInput = {
    id: number | null;
    url: string;
    file: File | null;
    label: string;
};

/**
 * A variant's own Selling Price per piece (optional), its status, and its
 * Item Code: made from the product's code until it is typed by hand.
 */
type VariantInput = {
    price: string;
    status: VariantStatus;
    code: string;
    code_typed: boolean;
    /** Set by the Specialist (1 Dec 2026); empty: a new variant starts at the safety stock. */
    reorder_point: string;
};

type ProductFormData = {
    name: string;
    /** The eStore's category; required. */
    category: string;
    /** The type buyers browse by in the store; required. */
    store_type: string;
    /** The product's own Item Code (BP-01); made from the name until typed by hand. */
    item_code: string;
    item_code_typed: boolean;
    sold_by_piece: boolean;
    price: string;
    status: ProductStatus;
    preorders_close_on: string;
    expected_arrival_from: string;
    expected_arrival_to: string;
    early_bird_price: string;
    early_bird_pieces: string;
    low_stock_alert_at: string;
    most_per_buyer: string;
    photos: PhotoInput[];
    packs: ProductPackInput[];
    options: ProductOptionInput[];
    variant_inputs: Record<string, VariantInput>;
    /** How Head Office sends the item: by the piece (empty) or in a pack. */
    shared_pack_key: string;
    /** Options added to a product that had none: the variant its stock already is. */
    existing_stock_combination: string;
};

/** A new variant starts as a Draft with a code made from the product's. */
const emptyVariantInput: VariantInput = {
    price: '',
    status: 'draft',
    code: '',
    code_typed: false,
    reorder_point: '',
};

/** Keeps only digits, so "50 pcs" becomes "50", up to 100,000 (as the server allows). */
const digitsOnly = (value: string) => wholeNumberInput(value, 100000);

const statuses: { value: VariantStatus; label: string; description: string }[] =
    [
        {
            value: 'draft',
            label: 'Draft',
            description: 'Not shown to students yet.',
        },
        {
            value: 'preorder',
            label: 'Preorder',
            description:
                'Shown under Preorder. Students can preorder it before it is ordered from the eStore.',
        },
        {
            value: 'available',
            label: 'Available',
            description:
                'Shown in All Merchandise. Students can add it to their cart.',
        },
    ];

const statusTones: Record<ProductStatus, StatusTone> = {
    draft: 'grey',
    preorder: 'blue',
    available: 'green',
    on_sale: 'red',
};

/** Why a status cannot be given to every variant at once. */
const notForEveryVariant: Record<VariantStatus, string> = {
    draft: 'Draft cannot be chosen while there is stock in the store.',
    preorder: 'Preorder cannot be chosen while there is stock.',
    available: 'Available can be chosen once there is stock.',
};

/** The form's sections, top to bottom, to jump to a box with a problem. */
const SECTIONS = [
    'product-details',
    'product-packs',
    'product-photos',
    'product-limits',
    'product-options',
    'product-variants',
    'product-status',
] as const;

type Section = (typeof SECTIONS)[number];

/**
 * Whether a server message (e.g. "packs.0.pieces") is about a part of the
 * form, so it can go away once that part is changed.
 */
function errorBelongsTo(key: string, field: keyof ProductFormData): boolean {
    const [top, , part] = key.split('.');

    switch (field) {
        case 'variant_inputs':
            return (
                top === 'variants' &&
                [
                    'price',
                    'status',
                    'estore_item_code',
                    'reorder_point',
                ].includes(part)
            );
        case 'item_code_typed':
            return top === 'item_code';
        case 'shared_pack_key':
            return top === 'variants' && part === 'estore_pack_key';
        case 'options':
            return top === 'options' || top === 'variants';
        case 'sold_by_piece':
            return ['sold_by_piece', 'price', 'packs'].includes(top);
        case 'packs':
            return top === 'packs' || top === 'sold_by_piece';
        case 'status':
            return [
                'status',
                'photos',
                'preorders_close_on',
                'expected_arrival_from',
                'expected_arrival_to',
                'early_bird_price',
                'early_bird_pieces',
            ].includes(top);
        default:
            return top === field;
    }
}

export default function ProductForm({
    product,
    fromItem,
    costs,
    today,
    usedProductCodes,
    categories,
    storeTypes,
}: {
    product: EditableProduct | null;
    fromItem: ProductFromItem | null;
    /** What PROWARE paid per eStore unit on the latest order, by item code. */
    costs: Record<string, number>;
    /** Today in the school's time zone, "YYYY-MM-DD". */
    today: string;
    /** Other products' own Item Codes, for the next free number (BP-02). */
    usedProductCodes: string[];
    /** The eStore's categories, to choose from. */
    categories: { value: string; label: string }[];
    /** The store's types, to choose from. */
    storeTypes: { value: string; label: string }[];
}) {
    // Head Office sends every variant the same way (by the piece or a pack).
    const savedVariants = product?.variants ?? [];
    const savedCodedVariant =
        savedVariants.find((variant) => variant.estore_item_code !== '') ??
        null;

    const form = useForm<ProductFormData>({
        name: product?.name ?? fromItem?.description.slice(0, 120) ?? '',
        category: product?.category || fromItem?.category || '',
        store_type:
            product?.store_type ||
            (fromItem?.category?.endsWith('_uniform') ? 'uniforms' : ''),
        // A saved code (or the eStore item's) is kept as it is.
        item_code: product?.item_code || fromItem?.item_code || '',
        item_code_typed: Boolean(product?.item_code || fromItem),
        sold_by_piece: product?.sold_by_piece ?? true,
        price: product?.price ?? '',
        status: product?.status ?? 'draft',
        preorders_close_on: product?.preorders_close_on ?? '',
        // A Preorder product saved before expected arrivals existed gets
        // the usual range from its close date.
        expected_arrival_from:
            product?.expected_arrival_from ||
            (product?.preorders_close_on
                ? addDays(product.preorders_close_on, ARRIVAL_STARTS_AFTER_DAYS)
                : ''),
        expected_arrival_to:
            product?.expected_arrival_to ||
            (product?.preorders_close_on
                ? addDays(product.preorders_close_on, ARRIVAL_ENDS_AFTER_DAYS)
                : ''),
        early_bird_price: product?.early_bird_price ?? '',
        early_bird_pieces: product?.early_bird_pieces ?? '',
        low_stock_alert_at: product?.low_stock_alert_at ?? '5',
        most_per_buyer: product?.most_per_buyer ?? '',
        photos:
            product?.photos.map((photo) => ({
                id: photo.id,
                url: photo.url,
                file: null,
                label: photo.label,
            })) ?? [],
        packs: product?.packs ?? [],
        options: product?.options ?? [],
        // Saved variants keep their status and code; combinations never
        // saved (once "unavailable") start as Drafts.
        variant_inputs: product
            ? Object.fromEntries(
                  product.variants.map((variant) => [
                      variant.combination,
                      {
                          price: variant.price,
                          status: variant.status,
                          code: variant.estore_item_code,
                          code_typed: variant.estore_item_code !== '',
                          reorder_point: variant.reorder_point,
                      },
                  ]),
              )
            : fromItem
              ? {
                    '': {
                        ...emptyVariantInput,
                        code: fromItem.item_code,
                        code_typed: true,
                    },
                }
              : {},
        shared_pack_key: savedCodedVariant?.estore_pack_key ?? '',
        existing_stock_combination: '',
    });

    const { data, setData, processing } = form;

    // What was typed is kept until saved; new photos cannot be kept, so
    // they are added again after a draft is brought back.
    // "-v2": drafts kept before variants had their own status and code are
    // not brought back.
    const draft = useFormDraft(
        product
            ? `product-${product.id}-v2`
            : `new-product-${fromItem?.item_code ?? ''}-v2`,
        { ...data, photos: data.photos.filter((photo) => photo.file === null) },
        (saved) => setData(saved),
    );

    // Leaving with unsaved changes asks first (the draft keeps them, not new photos).
    const unsaved = useUnsavedChanges(form.isDirty && !processing, {
        discardDraft: draft.discard,
        newLook: true,
    });

    // The expected arrival follows the close date until the Specialist
    // changes it herself (a saved product keeps its own days).
    const [arrivalChosen, setArrivalChosen] = useState(
        Boolean(product?.expected_arrival_from),
    );
    const changeCloseDate = (date: string) =>
        setData((current) => ({
            ...current,
            preorders_close_on: date,
            ...(arrivalChosen || date === ''
                ? {}
                : {
                      expected_arrival_from: addDays(
                          date,
                          ARRIVAL_STARTS_AFTER_DAYS,
                      ),
                      expected_arrival_to: addDays(
                          date,
                          ARRIVAL_ENDS_AFTER_DAYS,
                      ),
                  }),
        }));
    // A saved product without options: when options are added, the
    // Specialist says which new variant its stock (and history) is.
    const withoutOptions =
        product !== null &&
        product.variants.length === 1 &&
        product.variants[0].combination === ''
            ? product.variants[0]
            : null;
    const errors = form.errors as Record<string, string | undefined>;
    const combinations = variantCombinations(
        data.options.filter(
            (option) => option.name.trim() !== '' && option.choices.length > 0,
        ),
    );
    const stockByCombination: Record<string, number> = Object.fromEntries(
        (product?.variants ?? []).map((variant) => [
            variant.combination,
            variant.stock_on_hand,
        ]),
    );

    // The stock without options shows on the variant chosen for it.
    if (withoutOptions !== null && data.existing_stock_combination !== '') {
        stockByCombination[data.existing_stock_combination] =
            withoutOptions.stock_on_hand;
    }
    const variantInput = (key: string): VariantInput =>
        data.variant_inputs[key] ?? emptyVariantInput;
    // With variants, the price per piece is the default for those without
    // a price of their own.
    const hasVariants = combinations.length > 1;
    const everyVariantPriced =
        hasVariants &&
        combinations.every(
            (combination) => variantInput(combination.key).price.trim() !== '',
        );

    // The product's code: made from the name (the next free number) until
    // typed by hand. Each variant's code is made from it (BP-01-S-RED)
    // until that one is typed by hand.
    const productCode = data.item_code_typed
        ? data.item_code.trim().toUpperCase()
        : nextProductCode(tidyProductName(data.name), usedProductCodes);
    const autoCodes = variantCodes(productCode, combinations);
    const codeOf = (key: string): string => {
        const input = variantInput(key);

        return input.code_typed
            ? input.code.trim().toUpperCase()
            : (autoCodes[key] ?? '');
    };
    // Codes that differ from the ones made from the product's code (typed
    // by hand, or saved before): only then can they all be made again.
    const someCodesDiffer = combinations.some(
        (combination) =>
            codeOf(combination.key) !== (autoCodes[combination.key] ?? ''),
    );

    // The product's status follows from its variants' (as the server
    // works it out): Available when any is (On Sale stays On Sale), else
    // Preorder when any is, else Draft.
    const variantStatuses = combinations.map(
        (combination) => variantInput(combination.key).status,
    );
    const status: ProductStatus = variantStatuses.includes('available')
        ? data.status === 'on_sale'
            ? 'on_sale'
            : 'available'
        : variantStatuses.includes('preorder')
          ? 'preorder'
          : 'draft';
    const savedStatusOf = (key: string): VariantStatus | null =>
        savedVariants.find((variant) => variant.combination === key)?.status ??
        null;
    /** Available, with no pieces left: it reads as Out of stock. */
    const isOutOfStockRow = (key: string): boolean =>
        variantInput(key).status === 'available' &&
        (stockByCombination[key] ?? 0) === 0;

    /**
     * Whether a variant can be set to this status, and why not: with no
     * stock it cannot be Available (unless it already is, sold out); with
     * stock it cannot be a Preorder, nor go back to Draft once in the store.
     */
    const statusBlockedBecause = (
        key: string,
        target: VariantStatus,
    ): string | null => {
        const stock = stockByCombination[key] ?? 0;
        const saved = savedStatusOf(key);

        if (target === 'available' && stock === 0 && saved !== 'available') {
            return 'no stock yet';
        }

        if (target === 'preorder' && stock > 0) {
            return 'has stock';
        }

        if (
            target === 'draft' &&
            stock > 0 &&
            saved !== null &&
            saved !== 'draft'
        ) {
            return 'in the store with stock';
        }

        return null;
    };

    // The Cost per piece (what PROWARE paid on the eStore order for a
    // variant's code, per piece of the pack it comes in), shown beside the
    // Selling Price.
    // A code never ordered yet uses the product's own (the old shared) code.
    const unitPrice =
        combinations
            .map((combination) => costs[codeOf(combination.key)])
            .find((price) => price !== undefined) ?? costs[productCode];
    const costPerPiece =
        unitPrice === undefined
            ? null
            : Math.round(
                  unitPrice /
                      (Number(
                          data.packs.find(
                              (pack) => pack.key === data.shared_pack_key,
                          )?.pieces,
                      ) || 1),
              );
    const pesosToCentavos = (value: string) =>
        value.trim() === '' ? null : Math.round(Number(value) * 100);

    // A new close date cannot be before today; a date already saved that
    // has passed (preorders closed) may stay as it is.
    const closeDateInPast =
        status === 'preorder' &&
        data.preorders_close_on !== '' &&
        data.preorders_close_on < today &&
        data.preorders_close_on !== (product?.preorders_close_on ?? '');

    // The expected arrival is after the close date, first day first.
    const arrivalProblem =
        status !== 'preorder'
            ? undefined
            : data.expected_arrival_from !== '' &&
                data.preorders_close_on !== '' &&
                data.expected_arrival_from <= data.preorders_close_on
              ? `The expected arrival must be after the close date (${formatDay(data.preorders_close_on)}).`
              : undefined;
    const arrivalEndProblem =
        status === 'preorder' &&
        data.expected_arrival_from !== '' &&
        data.expected_arrival_to !== '' &&
        data.expected_arrival_to < data.expected_arrival_from
            ? 'The last day cannot be before the first day.'
            : undefined;

    // New packs get a key of their own until they are saved.
    const nextPackNumber = useRef(1);

    // Free the previews of newly chosen photos when leaving the page.
    const previews = useRef<string[]>([]);
    useEffect(
        () => () => previews.current.forEach((url) => URL.revokeObjectURL(url)),
        [],
    );

    // The status and codes shown on the page are the ones saved.
    const submit = () => {
        form.transform((current) => ({
            name: current.name,
            category: current.category,
            store_type: current.store_type,
            item_code: productCode,
            sold_by_piece: current.sold_by_piece,
            price: current.sold_by_piece ? current.price : '',
            status,
            preorders_close_on:
                status === 'preorder' ? current.preorders_close_on : '',
            expected_arrival_from:
                status === 'preorder' ? current.expected_arrival_from : '',
            expected_arrival_to:
                status === 'preorder' ? current.expected_arrival_to : '',
            early_bird_price:
                status === 'preorder' ? current.early_bird_price : '',
            early_bird_pieces:
                status === 'preorder' ? current.early_bird_pieces : '',
            low_stock_alert_at: current.low_stock_alert_at,
            most_per_buyer: current.most_per_buyer,
            photos: current.photos.map((photo) => ({
                id: photo.id ?? '',
                file: photo.file ?? '',
                label: photo.label,
            })),
            packs: current.packs.map((pack) => ({
                key: pack.key,
                id: pack.id ?? '',
                name: pack.name,
                pieces: pack.pieces,
                sold_to_students: pack.sold_to_students,
                price: pack.sold_to_students ? pack.price : '',
            })),
            options: current.options,
            existing_stock_combination:
                withoutOptions !== null &&
                combinations.some(
                    (combination) =>
                        combination.key === current.existing_stock_combination,
                )
                    ? current.existing_stock_combination
                    : '',
            variants: combinations.map((combination) => {
                const input =
                    current.variant_inputs[combination.key] ??
                    emptyVariantInput;

                return {
                    combination: combination.key,
                    status: input.status,
                    estore_item_code: codeOf(combination.key),
                    estore_pack_key: current.shared_pack_key,
                    price: current.sold_by_piece ? input.price : '',
                    reorder_point: input.reorder_point,
                };
            }),
            ...(product ? { _method: 'put' } : {}),
        }));

        form.post(
            product
                ? ProductController.update(product.id).url
                : ProductController.store().url,
            {
                forceFormData: true,
                preserveScroll: true,
                onSuccess: (page) => {
                    draft.clear(page);
                    form.setDefaults();
                },
                onError: () => {
                    jumpToFirstProblem.current = true;
                },
            },
        );
    };

    // Why some of the photos just chosen were not added.
    const [photosRefused, setPhotosRefused] = useState<string>();
    const addPhotos = (files: FileList | null) => {
        const room = MAX_PHOTOS - data.photos.length;
        const chosen = Array.from(files ?? []);
        const right = chosen.filter(
            (file) =>
                PHOTO_TYPES.includes(file.type) && file.size <= MAX_PHOTO_BYTES,
        );
        const wrong = chosen.filter((file) => !right.includes(file));
        const reasons = [
            wrong.length > 0 &&
                `${wrong.map((file) => file.name).join(', ')} ${wrong.length === 1 ? 'was' : 'were'} not added. Each photo must be a JPG, PNG or WEBP picture of 10 MB or smaller.`,
            right.length > room &&
                `Only ${MAX_PHOTOS} photos are allowed, so ${right.length - room} ${right.length - room === 1 ? 'was' : 'were'} not added.`,
        ].filter(Boolean);
        setPhotosRefused(reasons.length > 0 ? reasons.join(' ') : undefined);

        const added = right.slice(0, room).map((file) => {
            const url = URL.createObjectURL(file);
            previews.current.push(url);

            return { id: null, url, file, label: '' };
        });

        setData('photos', [...data.photos, ...added]);
    };

    const movePhoto = (index: number, direction: -1 | 1) => {
        const photos = [...data.photos];
        const target = index + direction;
        [photos[index], photos[target]] = [photos[target], photos[index]];
        setData('photos', photos);
    };

    // The options work like tabs: only the one being edited is shown.
    const [activeOption, setActiveOption] = useState<number | null>(
        data.options.length > 0 ? 0 : null,
    );

    /**
     * Switch to the option `matches` finds, adding it as `newName` first
     * when the product does not have it yet (null: never add). Switching
     * only hides the option being left; nothing the Specialist added is
     * ever removed except with its own Remove option button.
     */
    const showOption = (
        matches: (option: ProductOptionInput) => boolean,
        newName: string | null,
    ) => {
        let options = [...data.options];
        let index = options.findIndex(matches);

        if (index === -1) {
            if (newName === null || options.length >= MAX_OPTIONS) {
                return;
            }

            options = [...options, { name: newName, choices: [] }];
            index = options.length - 1;
        }

        setData('options', options);
        setActiveOption(index);
    };

    const isPresetName = (name: string) =>
        Object.hasOwn(optionPresets, name.trim().toLowerCase());

    const removeOption = (index: number) => {
        setData(
            'options',
            data.options.filter((_, i) => i !== index),
        );
        setActiveOption(data.options.length > 1 ? 0 : null);
    };

    const optionHasError = (index: number) =>
        Object.keys(errors).some(
            (key) => key.startsWith(`options.${index}.`) && errors[key],
        );

    const updateOption = (index: number, option: ProductOptionInput) =>
        setData(
            'options',
            data.options.map((current, i) => (i === index ? option : current)),
        );

    const updateVariant = (key: string, changes: Partial<VariantInput>) =>
        setData('variant_inputs', {
            ...data.variant_inputs,
            [key]: { ...variantInput(key), ...changes },
        });

    /** Every variant that can be set to this status gets it. */
    const setEveryStatus = (target: VariantStatus) =>
        setData(
            'variant_inputs',
            Object.fromEntries([
                ...Object.entries(data.variant_inputs),
                ...combinations.map((combination) => [
                    combination.key,
                    statusBlockedBecause(combination.key, target) === null
                        ? { ...variantInput(combination.key), status: target }
                        : variantInput(combination.key),
                ]),
            ]),
        );

    /** Every variant's code is made from the product's code again. */
    const useAutomaticCodes = () =>
        setData(
            'variant_inputs',
            Object.fromEntries([
                ...Object.entries(data.variant_inputs),
                ...combinations.map((combination) => [
                    combination.key,
                    {
                        ...variantInput(combination.key),
                        code: '',
                        code_typed: false,
                    },
                ]),
            ]),
        );

    const addPack = () => {
        const key = `new-${nextPackNumber.current++}`;

        setData('packs', [
            ...data.packs,
            {
                key,
                id: null,
                name: 'Pack',
                pieces: '',
                sold_to_students: false,
                price: '',
            },
        ]);
    };

    const updatePack = (key: string, changes: Partial<ProductPackInput>) =>
        setData(
            'packs',
            data.packs.map((pack) =>
                pack.key === key ? { ...pack, ...changes } : pack,
            ),
        );

    /** The variants whose eStore item Head Office sends in this pack. */
    const variantsUsingPack = (key: string) =>
        data.shared_pack_key === key ? combinations : [];

    const packLabel = (pack: ProductPackInput) =>
        `${pack.name.trim() || 'Pack'} (${pack.pieces || '?'} pcs)`;

    // The eStore item this product is created from, if no variant has its
    // code any more.
    const fromItemCodeMissing =
        fromItem !== null &&
        !combinations.some(
            (combination) => codeOf(combination.key) === fromItem.item_code,
        );

    const sharedPackError = combinations
        .map((_, index) => errors[`variants.${index}.estore_pack_key`])
        .find(Boolean);

    const firstPhotoError = data.photos
        .map((_, index) => errors[`photos.${index}.file`])
        .find(Boolean);

    /** Where on the form a refused box is, in words, e.g. "Pack: pieces in one". */
    const problemPlace = (key: string): { place: string; section: Section } => {
        const [field, index, part] = key.split('.');
        const number = Number(index);

        switch (field) {
            case 'photos':
                return {
                    place:
                        index === undefined ? 'Photos' : `Photo ${number + 1}`,
                    section: 'product-photos',
                };
            case 'name':
                return { place: 'Product Name', section: 'product-details' };
            case 'category':
                return { place: 'Category', section: 'product-details' };
            case 'store_type':
                return { place: 'Type', section: 'product-details' };
            case 'item_code':
                return { place: 'Item Code', section: 'product-details' };
            case 'price':
                return {
                    place: 'Selling Price per piece',
                    section: 'product-packs',
                };
            case 'sold_by_piece':
                return {
                    place: 'Students Can Buy It',
                    section: 'product-packs',
                };
            case 'low_stock_alert_at':
                return {
                    place: 'Safety Stock',
                    section: 'product-limits',
                };
            case 'most_per_buyer':
                return {
                    place: 'Most per Buyer',
                    section: 'product-limits',
                };
            case 'packs': {
                const packName =
                    data.packs[number]?.name.trim() || `Pack ${number + 1}`;
                const box =
                    { name: 'name', pieces: 'pieces in one', price: 'price' }[
                        part
                    ] ?? '';

                return {
                    place:
                        index === undefined ? 'Packs' : `${packName}: ${box}`,
                    section: 'product-packs',
                };
            }
            case 'options':
                return { place: 'Options', section: 'product-options' };
            case 'variants': {
                const variant = combinations[number]?.label ?? 'a variant';

                return {
                    place:
                        part === 'estore_item_code'
                            ? `Item Code of ${variant}`
                            : part === 'estore_pack_key'
                              ? 'Head Office sends it by'
                              : part === 'price'
                                ? `Price for ${variant}`
                                : part === 'status'
                                  ? `Status of ${variant}`
                                  : part === 'reorder_point'
                                    ? `Reorder Point of ${variant}`
                                    : 'Variants',
                    section: 'product-variants',
                };
            }
            case 'existing_stock_combination':
                return {
                    place: 'Stock already on hand',
                    section: 'product-variants',
                };
            case 'preorders_close_on':
                return {
                    place: 'Preorders Close On',
                    section: 'product-status',
                };
            case 'expected_arrival_from':
            case 'expected_arrival_to':
                return {
                    place: 'Expected Arrival',
                    section: 'product-status',
                };
            case 'early_bird_price':
            case 'early_bird_pieces':
                return {
                    place: 'Early-Bird Price',
                    section: 'product-status',
                };
            default:
                return { place: 'Where It Shows', section: 'product-status' };
        }
    };

    // The boxes the server refused, top of the page first, each told once.
    const problems = Object.entries(errors)
        .filter((entry): entry is [string, string] => Boolean(entry[1]))
        .map(([key, message]) => ({ key, message, ...problemPlace(key) }))
        .filter(
            (problem, index, all) =>
                all.findIndex(
                    (other) =>
                        other.place === problem.place &&
                        other.message === problem.message,
                ) === index,
        )
        .sort(
            (a, b) => SECTIONS.indexOf(a.section) - SECTIONS.indexOf(b.section),
        );

    /** Goes to the first red box of the part, or to the part itself. */
    const jumpTo = (section: Section) =>
        window.requestAnimationFrame(() => {
            const part = document.getElementById(section);
            const box = part?.querySelector<HTMLElement>(
                '[aria-invalid="true"]',
            );

            (box ?? part)?.scrollIntoView({
                behavior: 'smooth',
                block: box ? 'center' : 'start',
            });
            box?.focus({ preventScroll: true });
        });

    // When saving is refused, go up to the first box with a problem.
    const jumpToFirstProblem = useRef(false);
    useEffect(() => {
        if (jumpToFirstProblem.current && problems.length > 0) {
            jumpToFirstProblem.current = false;
            jumpTo(problems[0].section);
        }
    });

    // A box's red message goes away once that box is changed.
    const dataBefore = useRef(data);
    useEffect(() => {
        const before = dataBefore.current;
        dataBefore.current = data;
        const changed = (Object.keys(data) as (keyof ProductFormData)[]).filter(
            (field) => data[field] !== before[field],
        );
        const fixed = Object.keys(form.errors).filter((key) =>
            changed.some((field) => errorBelongsTo(key, field)),
        );

        if (fixed.length > 0) {
            form.clearErrors(...(fixed as Parameters<typeof form.clearErrors>));
        }
        // Only a change to the form clears messages, not new ones arriving.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [data]);

    // How many variants have each status, e.g. "2 Preorder, 10 Draft".
    // Available with no pieces left reads as Out of stock.
    const outOfStockRows = combinations.filter((combination) =>
        isOutOfStockRow(combination.key),
    ).length;
    const statusCounts = [
        ...statuses.map(({ value, label }) => ({
            label,
            count:
                variantStatuses.filter((current) => current === value).length -
                (value === 'available' ? outOfStockRows : 0),
        })),
        { label: 'Out of stock', count: outOfStockRows },
    ]
        .filter(({ count }) => count > 0)
        .map(({ label, count }) => `${count} ${label}`)
        .join(', ');
    // In the store with no pieces left at all: it shows as Out of stock.
    const showsOutOfStock =
        (status === 'available' || status === 'on_sale') &&
        product !== null &&
        combinations.every(
            (combination) => (stockByCombination[combination.key] ?? 0) === 0,
        );

    // What pressing Save will save, e.g. "BP-01 Bagong Product · 12
    // variants" over "2 Preorder, 10 Draft · Open until Nov 30, 2026".
    const summaryName = [
        [productCode, tidyProductName(data.name)].filter(Boolean).join(' '),
        hasVariants && `${combinations.length} variants`,
    ]
        .filter(Boolean)
        .join(' · ');
    const summaryStatus = [
        // One without options says only its status, not "1 Draft".
        hasVariants
            ? statusCounts
            : status !== 'on_sale' && statusCounts.replace('1 ', ''),
        {
            draft: 'Not visible to students',
            preorder: `Open until ${formatDay(data.preorders_close_on)}, expected ${formatDay(data.expected_arrival_from)} to ${formatDay(data.expected_arrival_to)}`,
            available: 'Visible to students',
            on_sale: 'On Sale: visible to students',
        }[status],
    ]
        .filter(Boolean)
        .join(' · ');

    // Save Product can be pressed only when everything needed is filled in
    // and nothing typed is wrong; these are what is still missing, each with
    // the message shown under its box.
    const missing = [
        data.name.trim() === '' && {
            key: 'name',
            label: 'Product name',
            message: 'Enter the product name.',
            section: 'product-details',
        },
        data.category === '' && {
            key: 'category',
            label: 'Category',
            message: 'Choose the category, as on the eStore order.',
            section: 'product-details',
        },
        !data.store_type && {
            key: 'store_type',
            label: 'Type',
            message: 'Choose the product type.',
            section: 'product-details',
        },
        status !== 'draft' &&
            data.photos.length === 0 && {
                key: 'photos',
                label: 'Photos',
                message:
                    'Add at least one photo. Only a Draft can be saved without a photo.',
                section: 'product-photos',
            },
        data.sold_by_piece &&
            data.price.trim() === '' && {
                key: 'price',
                label: 'Selling Price per piece',
                message:
                    'Enter the Selling Price per piece (set by Head Office).',
                section: 'product-packs',
            },
        !data.sold_by_piece &&
            !data.packs.some((pack) => pack.sold_to_students) && {
                key: 'sold_by_piece',
                label: 'How students buy it',
                message:
                    'Choose how students buy it: by the piece, by a pack, or both.',
                section: 'product-packs',
            },
        data.packs.some(
            (pack) =>
                pack.name.trim() === '' ||
                pack.pieces.trim() === '' ||
                (pack.sold_to_students && pack.price.trim() === ''),
        ) && {
            key: 'packs',
            label: 'Pack name, pieces and price',
            message:
                'Give every pack a name and its pieces, and a price when students can buy it.',
            section: 'product-packs',
        },
        data.low_stock_alert_at.trim() === '' && {
            key: 'low_stock_alert_at',
            label: 'Safety stock',
            message: 'Enter the safety stock, the pieces always kept, e.g. 5.',
            section: 'product-limits',
        },
        data.most_per_buyer.trim() !== '' &&
            (Number(data.most_per_buyer) < 1 ||
                Number(data.most_per_buyer) > MOST_PER_BUYER_MAX) && {
                key: 'most_per_buyer',
                label: 'Most per buyer',
                message:
                    Number(data.most_per_buyer) < 1
                        ? 'The most per buyer must be at least 1, or leave it empty for no limit.'
                        : `The most per buyer cannot be more than ${MOST_PER_BUYER_MAX.toLocaleString('en-PH')}.`,
                section: 'product-limits',
                wrong: true,
            },
        data.options.some(
            (option) => option.choices.length > 0 && option.name.trim() === '',
        ) && {
            key: 'options',
            label: 'Option name',
            message: 'Give every option a name, e.g. Size or Color.',
            section: 'product-options',
        },
        withoutOptions !== null &&
            withoutOptions.stock_on_hand > 0 &&
            combinations[0]?.key !== '' &&
            data.existing_stock_combination === '' && {
                key: 'existing_stock_combination',
                label: 'Which variant the stock on hand is',
                message:
                    'Choose which variant the pieces already in stock are.',
                section: 'product-variants',
            },
        status === 'preorder' &&
            data.preorders_close_on === '' && {
                key: 'preorders_close_on',
                label: 'Preorders close on',
                message: 'Choose the last day students can preorder.',
                section: 'product-status',
            },
        status === 'preorder' &&
            (data.expected_arrival_from === '' ||
                data.expected_arrival_to === '') && {
                key: 'expected_arrival',
                label: 'Expected arrival',
                message:
                    'Choose the first and last day it is expected to arrive.',
                section: 'product-status',
            },
        status === 'preorder' &&
            (data.early_bird_price.trim() === '') !==
                (data.early_bird_pieces.trim() === '') && {
                key: 'early_bird',
                label: 'Early-bird price and pieces',
                message:
                    'Enter both the early-bird price and its pieces, or leave both empty.',
                section: 'product-status',
            },
        (closeDateInPast ||
            arrivalProblem !== undefined ||
            arrivalEndProblem !== undefined) && {
            key: 'preorder_dates',
            label: 'Preorder dates',
            message: 'Correct the preorder dates shown in red.',
            section: 'product-status',
            wrong: true,
        },
    ].filter(
        (
            item,
        ): item is {
            key: string;
            label: string;
            message: string;
            section: Section;
            /** Filled in, but not right. */
            wrong?: boolean;
        } => typeof item === 'object' && item !== null,
    );
    const empty = missing.filter((item) => !item.wrong).length;

    /** The red star shows while the box is empty or wrong, and goes once it is right. */
    const stillNeeded = (...keys: string[]) =>
        missing.some((item) => keys.includes(item.key));

    // A required box shows its message once it was left empty, or for every
    // box once the Specialist reaches for the greyed-out Save Product.
    const [touched, setTouched] = useState<string[]>([]);
    const [showAllMissing, setShowAllMissing] = useState(false);
    const touch = (key: string) =>
        setTouched((current) =>
            current.includes(key) ? current : [...current, key],
        );
    const requiredMessage = (key: string): string | undefined =>
        showAllMissing || touched.includes(key)
            ? missing.find((item) => item.key === key)?.message
            : undefined;
    // Save Product first asks "Save this product?".
    const [confirming, setConfirming] = useState(false);
    // The product's Stock History window (Edit only).
    const [showingHistory, setShowingHistory] = useState(false);
    /** Every message under its box, and the first box still to fill in. */
    const showWhatIsNeeded = () => {
        setShowAllMissing(true);

        if (missing[0]) {
            jumpTo(missing[0].section);
        }
    };
    const askToSave = () => {
        if (missing.length > 0) {
            showWhatIsNeeded();

            return;
        }

        if (!processing) {
            setConfirming(true);
        }
    };

    // Shown under the prices: about the packs, or how students buy it.
    const packsMessage =
        errors.sold_by_piece ??
        errors.packs ??
        requiredMessage('sold_by_piece') ??
        requiredMessage('packs');

    const title = product ? 'Edit Product' : 'Add Product';
    const statusTag = showsOutOfStock ? (
        <StatusTag tone="red" testId="shows-as">
            Out of stock
        </StatusTag>
    ) : (
        <StatusTag tone={statusTones[status]} testId="shows-as">
            {status === 'on_sale'
                ? 'On Sale'
                : statuses.find((choice) => choice.value === status)?.label}
        </StatusTag>
    );
    // Why a status cannot be given to any variant, beside its greyed button.
    const everyVariantBlocked = statuses.filter((choice) =>
        combinations.every(
            (combination) =>
                statusBlockedBecause(combination.key, choice.value) !== null,
        ),
    );

    return (
        <>
            <Head title={title} />

            <form
                onSubmit={(event) => {
                    event.preventDefault();
                    askToSave();
                }}
                // Going from box to box never hides one behind the top bar
                // or the Save bar.
                className={cn(
                    'space-y-4 [&_:is(a,input,select,button,label)]:scroll-mt-20',
                    problems.length > 0
                        ? '[&_:is(a,input,select,button,label)]:scroll-mb-72'
                        : '[&_:is(a,input,select,button,label)]:scroll-mb-28',
                )}
            >
                <PageTop title={title}>
                    <div className="flex flex-wrap gap-2">
                        <Link
                            href={ProductController.index()}
                            className={cn(LINE_BUTTON, 'h-9 px-3.75 text-sm')}
                        >
                            <ArrowLeft size={16} />
                            Back to All Products
                        </Link>
                        {product && (
                            // Opens the Stock History window here, without leaving the form.
                            <button
                                type="button"
                                data-test="stock-history"
                                onClick={() => setShowingHistory(true)}
                                className={cn(
                                    LINE_BUTTON,
                                    'h-9 px-3.75 text-sm',
                                )}
                            >
                                <History size={16} />
                                Stock History
                            </button>
                        )}
                    </div>
                </PageTop>

                {product && (
                    <StockHistoryDialog
                        productId={showingHistory ? product.id : null}
                        onClose={() => setShowingHistory(false)}
                    />
                )}

                {unsaved.prompt}
                {draft.restored && (
                    <DraftRestoredNotice
                        newLook
                        onDiscard={draft.discard}
                        onDismiss={draft.dismiss}
                    />
                )}

                {fromItem && (
                    <p className="flex items-start gap-2.5 rounded-xl bg-blue-50 px-3.5 py-2.5 text-sm leading-5.5 text-[#16397f]">
                        <Link2 size={16} className="mt-1 shrink-0" />
                        <span>
                            <b className="font-semibold">
                                New product from eStore item{' '}
                                {fromItem.item_code} · {fromItem.description}.
                            </b>{' '}
                            Its Item Code is already on the variant below, so
                            its deliveries go into stock when you save. If the
                            item comes in sizes or colors, add the options
                            first, then put {fromItem.item_code} on the right
                            variant.
                        </span>
                    </p>
                )}

                <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px] 2xl:grid-cols-[minmax(0,1fr)_372px]">
                    <div className="min-w-0 space-y-4">
                        <FormCard id="product-details" title="Product Details">
                            <div className="grid gap-x-4.5 gap-y-3.75 px-5 pt-3.25 pb-4.75 md:grid-cols-2">
                                <Field
                                    id="name"
                                    label="Product Name"
                                    required={stillNeeded('name')}
                                    error={
                                        errors.name ?? requiredMessage('name')
                                    }
                                    hint={
                                        data.name.trim() !== '' &&
                                        tidyProductName(data.name) !==
                                            data.name.trim() && (
                                            <>
                                                Will be saved as:{' '}
                                                <b className="font-medium text-slate-950">
                                                    {tidyProductName(data.name)}
                                                </b>
                                            </>
                                        )
                                    }
                                >
                                    <InputBox
                                        id="name"
                                        value={data.name}
                                        onChange={(event) =>
                                            setData('name', event.target.value)
                                        }
                                        onBlur={() => touch('name')}
                                        maxLength={120}
                                        placeholder="e.g. 42nd Anniversary Shirt"
                                        invalid={Boolean(
                                            errors.name ??
                                            requiredMessage('name'),
                                        )}
                                    />
                                </Field>
                                <Field
                                    id="item_code"
                                    label="Item Code"
                                    hint={
                                        data.item_code_typed
                                            ? "Each variant's code starts with it."
                                            : 'Made from the name. It can be changed.'
                                    }
                                    error={errors.item_code}
                                >
                                    <div className="flex gap-2">
                                        <InputBox
                                            id="item_code"
                                            value={productCode}
                                            onChange={(event) =>
                                                setData((current) => ({
                                                    ...current,
                                                    item_code:
                                                        event.target.value.toUpperCase(),
                                                    item_code_typed: true,
                                                }))
                                            }
                                            maxLength={30}
                                            placeholder="Type the product name first"
                                            invalid={Boolean(errors.item_code)}
                                            className="uppercase placeholder:normal-case"
                                        />
                                        {data.item_code_typed &&
                                            !product?.item_code && (
                                                <SmallButton
                                                    onClick={() =>
                                                        setData((current) => ({
                                                            ...current,
                                                            item_code: '',
                                                            item_code_typed: false,
                                                        }))
                                                    }
                                                    className="h-10"
                                                >
                                                    Make It Again
                                                </SmallButton>
                                            )}
                                    </div>
                                </Field>
                                <Field
                                    id="category"
                                    label="Category"
                                    hint="As on Head Office's eStore order."
                                    required={stillNeeded('category')}
                                    error={
                                        errors.category ??
                                        requiredMessage('category')
                                    }
                                >
                                    <SelectBox
                                        id="category"
                                        value={data.category}
                                        chosen={data.category !== ''}
                                        onChange={(event) =>
                                            setData((current) => ({
                                                ...current,
                                                category: event.target.value,
                                                // A uniform's type is known already.
                                                store_type:
                                                    current.store_type ||
                                                    (event.target.value.endsWith(
                                                        '_uniform',
                                                    )
                                                        ? 'uniforms'
                                                        : ''),
                                            }))
                                        }
                                        onBlur={() => touch('category')}
                                        invalid={Boolean(
                                            errors.category ??
                                            requiredMessage('category'),
                                        )}
                                    >
                                        <option value="" disabled>
                                            Choose the category
                                        </option>
                                        {categories.map((category) => (
                                            <option
                                                key={category.value}
                                                value={category.value}
                                            >
                                                {category.label}
                                            </option>
                                        ))}
                                    </SelectBox>
                                </Field>
                                <Field
                                    id="store_type"
                                    label="Type"
                                    hint="Where buyers find it in All Merchandise."
                                    required={stillNeeded('store_type')}
                                    error={
                                        errors.store_type ??
                                        requiredMessage('store_type')
                                    }
                                >
                                    <SelectBox
                                        id="store_type"
                                        value={data.store_type ?? ''}
                                        chosen={Boolean(data.store_type)}
                                        onChange={(event) =>
                                            setData(
                                                'store_type',
                                                event.target.value,
                                            )
                                        }
                                        onBlur={() => touch('store_type')}
                                        invalid={Boolean(
                                            errors.store_type ??
                                            requiredMessage('store_type'),
                                        )}
                                    >
                                        <option value="" disabled>
                                            Choose the type
                                        </option>
                                        {storeTypes.map((type) => (
                                            <option
                                                key={type.value}
                                                value={type.value}
                                            >
                                                {type.label}
                                            </option>
                                        ))}
                                    </SelectBox>
                                </Field>
                            </div>
                        </FormCard>

                        <FormCard
                            id="product-packs"
                            title="Selling Price"
                            description="Set by Head Office. It cannot be lower than the Cost."
                            right={
                                <SmallButton
                                    data-test="add-pack"
                                    onClick={addPack}
                                    disabled={data.packs.length >= MAX_PACKS}
                                >
                                    <Plus size={16} />
                                    {data.packs.length >= MAX_PACKS
                                        ? `Up to ${MAX_PACKS} packs`
                                        : 'Add a Pack'}
                                </SmallButton>
                            }
                        >
                            <div className="mt-3 overflow-x-auto">
                                <table className="w-full min-w-165 text-sm">
                                    <thead className="bg-slate-50">
                                        <tr className="border-t border-slate-100">
                                            <Heading>Sold As</Heading>
                                            <Heading>Pieces in One</Heading>
                                            <Heading>
                                                Students Can Buy It
                                            </Heading>
                                            <Heading>
                                                <RequiredLabel
                                                    starOnly
                                                    required={stillNeeded(
                                                        'price',
                                                    )}
                                                >
                                                    Selling Price
                                                </RequiredLabel>
                                            </Heading>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        <tr className="border-t border-slate-100 align-top">
                                            <Cell>
                                                <Line className="font-semibold">
                                                    Piece
                                                </Line>
                                            </Cell>
                                            <Cell>
                                                <Line>1 pc</Line>
                                            </Cell>
                                            <Cell>
                                                <TickBox
                                                    checked={data.sold_by_piece}
                                                    onChange={(checked) =>
                                                        setData(
                                                            'sold_by_piece',
                                                            checked,
                                                        )
                                                    }
                                                >
                                                    By the piece
                                                </TickBox>
                                            </Cell>
                                            <Cell className="w-72">
                                                <PesoBox
                                                    value={data.price}
                                                    onChange={(value) =>
                                                        setData('price', value)
                                                    }
                                                    placeholder={
                                                        data.sold_by_piece
                                                            ? 'e.g. 350'
                                                            : 'Not sold by the piece'
                                                    }
                                                    disabled={
                                                        !data.sold_by_piece
                                                    }
                                                    onBlur={() =>
                                                        touch('price')
                                                    }
                                                    invalid={Boolean(
                                                        errors.price ??
                                                        requiredMessage(
                                                            'price',
                                                        ),
                                                    )}
                                                    aria-label={
                                                        hasVariants
                                                            ? 'Default Selling Price per piece'
                                                            : 'Selling Price per piece'
                                                    }
                                                    boxClass="w-45"
                                                />
                                                <Problem
                                                    message={
                                                        errors.price ??
                                                        requiredMessage('price')
                                                    }
                                                />
                                                {costPerPiece !== null && (
                                                    <CostLine
                                                        cost={costPerPiece}
                                                        price={
                                                            data.sold_by_piece &&
                                                            !errors.price
                                                                ? pesosToCentavos(
                                                                      data.price,
                                                                  )
                                                                : null
                                                        }
                                                    />
                                                )}
                                                {hasVariants &&
                                                    data.sold_by_piece && (
                                                        <Note>
                                                            {everyVariantPriced
                                                                ? 'Used only by a variant left without its own price.'
                                                                : 'Used by every variant without its own price.'}
                                                        </Note>
                                                    )}
                                            </Cell>
                                        </tr>

                                        {data.packs.map((pack, index) => {
                                            const usedBy = variantsUsingPack(
                                                pack.key,
                                            );
                                            const packName =
                                                pack.name.trim() || 'pack';
                                            const packError = (part: string) =>
                                                errors[
                                                    `packs.${index}.${part}`
                                                ];

                                            return (
                                                <tr
                                                    key={pack.key}
                                                    className="border-t border-slate-100 align-top"
                                                >
                                                    <Cell>
                                                        <InputBox
                                                            value={pack.name}
                                                            onChange={(event) =>
                                                                updatePack(
                                                                    pack.key,
                                                                    {
                                                                        name: event
                                                                            .target
                                                                            .value,
                                                                    },
                                                                )
                                                            }
                                                            list="pack-names"
                                                            maxLength={30}
                                                            placeholder="e.g. Pack"
                                                            invalid={Boolean(
                                                                packError(
                                                                    'name',
                                                                ) ??
                                                                (pack.name.trim() ===
                                                                    '' &&
                                                                    requiredMessage(
                                                                        'packs',
                                                                    )),
                                                            )}
                                                            aria-label={`Name of pack ${index + 1}`}
                                                            boxClass="w-32"
                                                        />
                                                        <Problem
                                                            message={packError(
                                                                'name',
                                                            )}
                                                        />
                                                    </Cell>
                                                    <Cell>
                                                        <InputBox
                                                            value={pack.pieces}
                                                            onChange={(event) =>
                                                                updatePack(
                                                                    pack.key,
                                                                    {
                                                                        pieces: digitsOnly(
                                                                            event
                                                                                .target
                                                                                .value,
                                                                        ),
                                                                    },
                                                                )
                                                            }
                                                            inputMode="numeric"
                                                            placeholder="50"
                                                            after="pcs"
                                                            invalid={Boolean(
                                                                packError(
                                                                    'pieces',
                                                                ) ??
                                                                (pack.pieces.trim() ===
                                                                    '' &&
                                                                    requiredMessage(
                                                                        'packs',
                                                                    )),
                                                            )}
                                                            aria-label={`Pieces in one ${packName}`}
                                                            boxClass="w-24"
                                                            className="text-right"
                                                        />
                                                        <Problem
                                                            message={packError(
                                                                'pieces',
                                                            )}
                                                        />
                                                    </Cell>
                                                    <Cell>
                                                        <TickBox
                                                            checked={
                                                                pack.sold_to_students
                                                            }
                                                            onChange={(
                                                                checked,
                                                            ) =>
                                                                updatePack(
                                                                    pack.key,
                                                                    {
                                                                        sold_to_students:
                                                                            checked,
                                                                    },
                                                                )
                                                            }
                                                        >
                                                            The whole{' '}
                                                            {packName.toLowerCase()}
                                                        </TickBox>
                                                    </Cell>
                                                    <Cell className="w-72">
                                                        <div className="flex items-center gap-2">
                                                            <PesoBox
                                                                value={
                                                                    pack.price
                                                                }
                                                                onChange={(
                                                                    value,
                                                                ) =>
                                                                    updatePack(
                                                                        pack.key,
                                                                        {
                                                                            price: value,
                                                                        },
                                                                    )
                                                                }
                                                                placeholder={
                                                                    pack.sold_to_students
                                                                        ? 'e.g. 900'
                                                                        : 'Not sold'
                                                                }
                                                                disabled={
                                                                    !pack.sold_to_students
                                                                }
                                                                invalid={Boolean(
                                                                    packError(
                                                                        'price',
                                                                    ) ??
                                                                    (pack.sold_to_students &&
                                                                        pack.price.trim() ===
                                                                            '' &&
                                                                        requiredMessage(
                                                                            'packs',
                                                                        )),
                                                                )}
                                                                aria-label={`Selling Price of one ${packName}`}
                                                                boxClass="w-45 shrink-0"
                                                            />
                                                            <SmallButton
                                                                red
                                                                disabled={
                                                                    usedBy.length >
                                                                    0
                                                                }
                                                                onClick={() =>
                                                                    setData(
                                                                        'packs',
                                                                        data.packs.filter(
                                                                            (
                                                                                current,
                                                                            ) =>
                                                                                current.key !==
                                                                                pack.key,
                                                                        ),
                                                                    )
                                                                }
                                                                className="h-10 px-2.75"
                                                            >
                                                                Remove
                                                            </SmallButton>
                                                        </div>
                                                        <Problem
                                                            message={packError(
                                                                'price',
                                                            )}
                                                        />
                                                        {costPerPiece !==
                                                            null &&
                                                            pack.sold_to_students &&
                                                            Number(
                                                                pack.pieces,
                                                            ) > 0 && (
                                                                <CostLine
                                                                    cost={
                                                                        costPerPiece *
                                                                        Number(
                                                                            pack.pieces,
                                                                        )
                                                                    }
                                                                    price={
                                                                        packError(
                                                                            'price',
                                                                        )
                                                                            ? null
                                                                            : pesosToCentavos(
                                                                                  pack.price,
                                                                              )
                                                                    }
                                                                    unit={packName.toLowerCase()}
                                                                />
                                                            )}
                                                        {usedBy.length > 0 && (
                                                            <Note>
                                                                It cannot be
                                                                removed: Head
                                                                Office sends the
                                                                item in it.
                                                            </Note>
                                                        )}
                                                    </Cell>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                            <datalist id="pack-names">
                                <option value="Pack" />
                                <option value="Box" />
                                <option value="Bundle" />
                                <option value="Dozen" />
                                <option value="Set" />
                            </datalist>
                            {packsMessage && (
                                <div className="border-t border-slate-100 px-5 pt-1.5 pb-3.5">
                                    <Problem message={packsMessage} />
                                </div>
                            )}
                        </FormCard>
                    </div>

                    <div className="min-w-0 space-y-4">
                        <FormCard
                            id="product-photos"
                            title={
                                <RequiredLabel
                                    starOnly
                                    required={stillNeeded('photos')}
                                >
                                    Photos
                                </RequiredLabel>
                            }
                            description="The first photo is the main one in the store."
                        >
                            <div className="grid grid-cols-2 items-start gap-3 px-5 pt-3 sm:grid-cols-3 xl:grid-cols-2">
                                {data.photos.map((photo, index) => (
                                    <Photo
                                        key={photo.url}
                                        photo={photo}
                                        number={index + 1}
                                        last={index === data.photos.length - 1}
                                        error={errors[`photos.${index}.file`]}
                                        onLabel={(label) =>
                                            setData(
                                                'photos',
                                                data.photos.map((current, i) =>
                                                    i === index
                                                        ? { ...current, label }
                                                        : current,
                                                ),
                                            )
                                        }
                                        onMove={(direction) =>
                                            movePhoto(index, direction)
                                        }
                                        onRemove={() =>
                                            setData(
                                                'photos',
                                                data.photos.filter(
                                                    (_, i) => i !== index,
                                                ),
                                            )
                                        }
                                    />
                                ))}

                                {data.photos.length < MAX_PHOTOS && (
                                    <label
                                        className={cn(
                                            'flex cursor-pointer flex-col items-center justify-center gap-1 rounded-[13px] border-2 border-dashed bg-slate-50 text-center transition focus-within:border-[#16397f] focus-within:ring-4 focus-within:ring-blue-100 hover:border-slate-400 hover:bg-slate-100 active:scale-[0.99]',
                                            data.photos.length === 0
                                                ? 'col-span-full h-43'
                                                : data.photos.length % 2 === 0
                                                  ? 'h-23 max-sm:col-span-full xl:col-span-full'
                                                  : 'aspect-square',
                                            requiredMessage('photos') ||
                                                errors.photos
                                                ? 'border-red-300'
                                                : 'border-slate-300',
                                        )}
                                    >
                                        <ImagePlus
                                            size={26}
                                            className="text-[#0b1f4d]"
                                        />
                                        <span className="text-sm font-semibold">
                                            Add Photos
                                        </span>
                                        <span className="text-[13px] text-slate-500">
                                            {data.photos.length === 0
                                                ? `Up to ${MAX_PHOTOS} photos`
                                                : `${MAX_PHOTOS - data.photos.length} more allowed`}
                                        </span>
                                        <input
                                            type="file"
                                            accept="image/jpeg,image/png,image/webp"
                                            multiple
                                            className="sr-only"
                                            onChange={(event) => {
                                                addPhotos(event.target.files);
                                                event.target.value = '';
                                            }}
                                        />
                                    </label>
                                )}
                            </div>
                            <datalist id="photo-labels">
                                <option value="Front" />
                                <option value="Back" />
                                <option value="Side" />
                                <option value="Detail" />
                            </datalist>
                            <div className="px-5 pt-2.5 pb-4 text-[13px] leading-4.5 text-slate-500">
                                JPG, PNG or WEBP, up to 10 MB each.
                                <Problem
                                    message={
                                        photosRefused ??
                                        errors.photos ??
                                        firstPhotoError ??
                                        requiredMessage('photos')
                                    }
                                />
                            </div>
                        </FormCard>

                        <FormCard id="product-limits" title="Stock Limits">
                            <div className="grid grid-cols-2 gap-3 px-5 pt-3 pb-4.25">
                                <Field
                                    id="low_stock_alert_at"
                                    label="Safety Stock"
                                    required={stillNeeded('low_stock_alert_at')}
                                    hint="Always kept on the shelf, for each variant."
                                    error={
                                        errors.low_stock_alert_at ??
                                        requiredMessage('low_stock_alert_at')
                                    }
                                >
                                    <InputBox
                                        id="low_stock_alert_at"
                                        value={data.low_stock_alert_at}
                                        onBlur={() =>
                                            touch('low_stock_alert_at')
                                        }
                                        onChange={(event) =>
                                            setData(
                                                'low_stock_alert_at',
                                                digitsOnly(event.target.value),
                                            )
                                        }
                                        inputMode="numeric"
                                        placeholder="5"
                                        after="pcs"
                                        invalid={Boolean(
                                            errors.low_stock_alert_at ??
                                            requiredMessage(
                                                'low_stock_alert_at',
                                            ),
                                        )}
                                    />
                                </Field>
                                <Field
                                    id="most_per_buyer"
                                    label="Most per Buyer"
                                    help={
                                        <HelpTip about="Most per Buyer">
                                            All sizes and colors together,
                                            counting the buyer&apos;s cart,
                                            orders and preorders. Use it when
                                            stock is few, e.g. 2, so more buyers
                                            get one. Uniform sets are not
                                            counted.
                                        </HelpTip>
                                    }
                                    hint="Optional. The most one buyer can get."
                                    error={
                                        errors.most_per_buyer ??
                                        requiredMessage('most_per_buyer')
                                    }
                                >
                                    <InputBox
                                        id="most_per_buyer"
                                        value={data.most_per_buyer}
                                        onBlur={() => touch('most_per_buyer')}
                                        onChange={(event) => {
                                            setData(
                                                'most_per_buyer',
                                                digitsOnly(event.target.value),
                                            );
                                            touch('most_per_buyer');
                                        }}
                                        inputMode="numeric"
                                        placeholder="No limit"
                                        after="pcs"
                                        data-test="most-per-buyer"
                                        invalid={Boolean(
                                            errors.most_per_buyer ??
                                            requiredMessage('most_per_buyer'),
                                        )}
                                    />
                                </Field>
                            </div>
                        </FormCard>
                    </div>
                </div>

                <FormCard
                    id="product-options"
                    title="Options"
                    description={`Optional, up to ${MAX_OPTIONS}. Choose the sizes, colors or programs this product comes in.`}
                    right={
                        <div
                            role="group"
                            aria-label="Options"
                            className={TAB_ROW}
                        >
                            {Object.keys(optionPresets).map((key) => {
                                const name =
                                    key.charAt(0).toUpperCase() + key.slice(1);
                                const index = data.options.findIndex(
                                    (option) =>
                                        option.name.trim().toLowerCase() ===
                                        key,
                                );

                                return (
                                    <OptionTab
                                        key={key}
                                        label={name}
                                        count={
                                            index === -1
                                                ? null
                                                : data.options[index].choices
                                                      .length
                                        }
                                        active={
                                            index !== -1 &&
                                            index === activeOption
                                        }
                                        hasError={
                                            index !== -1 &&
                                            optionHasError(index)
                                        }
                                        disabled={
                                            index === -1 &&
                                            data.options.length >= MAX_OPTIONS
                                        }
                                        onClick={() =>
                                            showOption(
                                                (option) =>
                                                    option.name
                                                        .trim()
                                                        .toLowerCase() === key,
                                                name,
                                            )
                                        }
                                    />
                                );
                            })}

                            {data.options.map((option, index) =>
                                isPresetName(option.name) ? null : (
                                    <OptionTab
                                        key={`other-${index}`}
                                        label={
                                            option.name.trim() || 'New Option'
                                        }
                                        count={option.choices.length}
                                        active={index === activeOption}
                                        hasError={optionHasError(index)}
                                        onClick={() =>
                                            showOption(
                                                (candidate) =>
                                                    candidate === option,
                                                null,
                                            )
                                        }
                                    />
                                ),
                            )}

                            <OptionTab
                                label="Other Option"
                                count={null}
                                active={false}
                                hasError={false}
                                disabled={data.options.length >= MAX_OPTIONS}
                                onClick={() => showOption(() => false, '')}
                            />
                        </div>
                    }
                >
                    <div className="px-5 pt-3.5 pb-4.5">
                        {activeOption === null ||
                        data.options[activeOption] === undefined ? (
                            <p className="text-sm text-slate-500">
                                {data.options.length === 0
                                    ? 'No options. Students buy this product as it is.'
                                    : 'Click an option above to see its choices.'}
                            </p>
                        ) : (
                            <OptionChoices
                                key={activeOption}
                                option={data.options[activeOption]}
                                nameError={
                                    errors[`options.${activeOption}.name`] ??
                                    (data.options[activeOption].name.trim() ===
                                    ''
                                        ? requiredMessage('options')
                                        : undefined)
                                }
                                choicesError={
                                    errors[`options.${activeOption}.choices`] ??
                                    data.options[activeOption].choices
                                        .map(
                                            (_, choice) =>
                                                errors[
                                                    `options.${activeOption}.choices.${choice}`
                                                ],
                                        )
                                        .find(Boolean)
                                }
                                onChange={(next) =>
                                    updateOption(activeOption, next)
                                }
                                onRemove={() => removeOption(activeOption)}
                            />
                        )}

                        <Problem message={errors.options} />
                    </div>
                    <datalist id="option-names">
                        <option value="Size" />
                        <option value="Program" />
                        <option value="Color" />
                        <option value="Capacity" />
                    </datalist>
                </FormCard>

                <FormCard
                    id="product-variants"
                    title="Variants"
                    description={[
                        data.sold_by_piece
                            ? `Own Price is optional: leave it empty to use ${data.price.trim() === '' ? 'the Selling Price' : `₱${data.price.trim()}`}.`
                            : 'It is not sold by the piece, so there is no price per piece.',
                        'A Draft is hidden from students.',
                        product
                            ? null
                            : 'Reorder Point starts at the safety stock.',
                    ]
                        .filter(Boolean)
                        .join(' ')}
                    right={
                        <div>
                            <label className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-sm font-medium text-slate-700">
                                Head Office sends it by
                                <SelectBox
                                    value={data.shared_pack_key}
                                    onChange={(event) =>
                                        setData(
                                            'shared_pack_key',
                                            event.target.value,
                                        )
                                    }
                                    invalid={Boolean(sharedPackError)}
                                    aria-label="Head Office sends it by"
                                    boxClass="w-40"
                                >
                                    <option value="">Piece</option>
                                    {data.packs.map((pack) => (
                                        <option key={pack.key} value={pack.key}>
                                            {packLabel(pack)}
                                        </option>
                                    ))}
                                </SelectBox>
                            </label>
                            <Problem message={sharedPackError} />
                        </div>
                    }
                >
                    <div className="space-y-3 px-5 pt-3 empty:hidden">
                        {fromItemCodeMissing && fromItem && (
                            <p className="rounded-xl bg-amber-50 px-3.5 py-2 text-sm leading-5.5 text-amber-800">
                                This product was started from eStore item{' '}
                                <b className="font-semibold">
                                    {fromItem.item_code}
                                </b>
                                , but no variant below has that Item Code.
                            </p>
                        )}
                        {withoutOptions !== null &&
                            combinations[0]?.key !== '' && (
                                <div className="rounded-xl bg-amber-50 px-3.5 py-3">
                                    <Field
                                        id="existing_stock_combination"
                                        label={`The ${formatUnits(withoutOptions.stock_on_hand, 'Piece')} already in stock: which variant are they?`}
                                        required={stillNeeded(
                                            'existing_stock_combination',
                                        )}
                                        hint="They keep their stock history and preorders. The other variants start at 0 pcs. If the pieces are mixed, correct each variant's stock after saving."
                                        error={
                                            errors.existing_stock_combination ??
                                            requiredMessage(
                                                'existing_stock_combination',
                                            )
                                        }
                                    >
                                        <SelectBox
                                            id="existing_stock_combination"
                                            value={
                                                data.existing_stock_combination
                                            }
                                            onChange={(event) =>
                                                setData(
                                                    'existing_stock_combination',
                                                    event.target.value,
                                                )
                                            }
                                            onBlur={() =>
                                                touch(
                                                    'existing_stock_combination',
                                                )
                                            }
                                            invalid={Boolean(
                                                errors.existing_stock_combination ??
                                                requiredMessage(
                                                    'existing_stock_combination',
                                                ),
                                            )}
                                            chosen={
                                                data.existing_stock_combination !==
                                                ''
                                            }
                                            boxClass="max-w-100"
                                        >
                                            <option value="">
                                                Choose the variant
                                            </option>
                                            {combinations.map((combination) => (
                                                <option
                                                    key={combination.key}
                                                    value={combination.key}
                                                >
                                                    {combination.label}
                                                </option>
                                            ))}
                                        </SelectBox>
                                    </Field>
                                </div>
                            )}
                        {hasVariants && status !== 'on_sale' && (
                            <div className="flex flex-wrap items-center gap-2 text-sm font-medium text-slate-700">
                                Set every variant to
                                {statuses.map((choice) => (
                                    <SmallButton
                                        key={choice.value}
                                        data-test={`set-every-${choice.value}`}
                                        disabled={everyVariantBlocked.includes(
                                            choice,
                                        )}
                                        onClick={() =>
                                            setEveryStatus(choice.value)
                                        }
                                        className="h-8.5"
                                    >
                                        {choice.label}
                                    </SmallButton>
                                ))}
                                {everyVariantBlocked.length > 0 && (
                                    <span className="text-[13px] font-normal text-slate-500">
                                        {everyVariantBlocked
                                            .map(
                                                (choice) =>
                                                    notForEveryVariant[
                                                        choice.value
                                                    ],
                                            )
                                            .join(' ')}
                                    </span>
                                )}
                            </div>
                        )}
                        {someCodesDiffer && productCode !== '' && (
                            <div className="flex flex-wrap items-center gap-2 text-[13px] text-slate-500">
                                Some Item Codes below are not made from{' '}
                                {productCode}.
                                <SmallButton
                                    data-test="remake-codes"
                                    onClick={useAutomaticCodes}
                                    className="h-8.5"
                                >
                                    Remake All Codes from {productCode}
                                </SmallButton>
                            </div>
                        )}
                    </div>
                    <div className="mt-3.25 overflow-x-auto">
                        <table className="w-full min-w-225 text-sm">
                            <thead className="bg-slate-50">
                                <tr className="border-t border-slate-100">
                                    <Heading>Variant</Heading>
                                    <Heading>Item Code</Heading>
                                    <Heading>Status</Heading>
                                    <Heading>Own Price</Heading>
                                    <Heading>
                                        <span className="inline-flex items-center gap-1.5">
                                            Reorder Point
                                            <HelpTip about="Reorder Point">
                                                When the pieces free to sell
                                                fall to this number, you are
                                                notified once with a suggested
                                                order. PROWARE never changes it
                                                on its own. Suggested = pieces
                                                used per day in the last 30 days
                                                × the days Head Office takes to
                                                deliver (Maintenance) + the
                                                safety stock. Only Available and
                                                On Sale products are watched.
                                            </HelpTip>
                                        </span>
                                    </Heading>
                                    {product && (
                                        <Heading right>Stock on Hand</Heading>
                                    )}
                                </tr>
                            </thead>
                            <tbody>
                                {combinations.map((combination, index) => {
                                    const input = variantInput(combination.key);
                                    const variantError = (part: string) =>
                                        errors[`variants.${index}.${part}`];
                                    const saved = savedVariants.find(
                                        (variant) =>
                                            variant.combination ===
                                            combination.key,
                                    );

                                    return (
                                        <tr
                                            key={combination.key}
                                            data-test="variant-row"
                                            className="border-t border-slate-100 align-top"
                                        >
                                            <Cell>
                                                <Line className="min-w-25 font-semibold">
                                                    {combination.label}
                                                </Line>
                                            </Cell>
                                            <Cell>
                                                <InputBox
                                                    value={codeOf(
                                                        combination.key,
                                                    )}
                                                    onChange={(event) =>
                                                        updateVariant(
                                                            combination.key,
                                                            {
                                                                code: event.target.value.toUpperCase(),
                                                                code_typed: true,
                                                            },
                                                        )
                                                    }
                                                    maxLength={40}
                                                    placeholder="Item Code"
                                                    aria-label={`Item Code of ${combination.label}`}
                                                    invalid={Boolean(
                                                        variantError(
                                                            'estore_item_code',
                                                        ),
                                                    )}
                                                    boxClass="w-50"
                                                    className="uppercase placeholder:normal-case"
                                                />
                                                <Problem
                                                    message={variantError(
                                                        'estore_item_code',
                                                    )}
                                                />
                                            </Cell>
                                            <Cell>
                                                <SelectBox
                                                    value={input.status}
                                                    onChange={(event) =>
                                                        updateVariant(
                                                            combination.key,
                                                            {
                                                                status: event
                                                                    .target
                                                                    .value as VariantStatus,
                                                            },
                                                        )
                                                    }
                                                    aria-label={`Status of ${combination.label}`}
                                                    invalid={Boolean(
                                                        variantError('status'),
                                                    )}
                                                    boxClass="w-42"
                                                >
                                                    {statuses.map((choice) => {
                                                        const blocked =
                                                            statusBlockedBecause(
                                                                combination.key,
                                                                choice.value,
                                                            );

                                                        return (
                                                            <option
                                                                key={
                                                                    choice.value
                                                                }
                                                                value={
                                                                    choice.value
                                                                }
                                                                disabled={
                                                                    blocked !==
                                                                        null &&
                                                                    input.status !==
                                                                        choice.value
                                                                }
                                                            >
                                                                {choice.value ===
                                                                    'available' &&
                                                                (stockByCombination[
                                                                    combination
                                                                        .key
                                                                ] ?? 0) === 0 &&
                                                                blocked === null
                                                                    ? 'Out of stock'
                                                                    : choice.label}
                                                                {blocked !==
                                                                    null &&
                                                                    ` (${blocked})`}
                                                            </option>
                                                        );
                                                    })}
                                                </SelectBox>
                                                <Problem
                                                    message={variantError(
                                                        'status',
                                                    )}
                                                />
                                            </Cell>
                                            <Cell>
                                                <PesoBox
                                                    value={input.price}
                                                    onChange={(value) =>
                                                        updateVariant(
                                                            combination.key,
                                                            { price: value },
                                                        )
                                                    }
                                                    placeholder={
                                                        data.sold_by_piece
                                                            ? data.price ||
                                                              'Price'
                                                            : 'Not sold'
                                                    }
                                                    disabled={
                                                        !data.sold_by_piece
                                                    }
                                                    invalid={Boolean(
                                                        variantError('price'),
                                                    )}
                                                    aria-label={`Price for ${combination.label}`}
                                                    boxClass="w-32"
                                                />
                                                <Problem
                                                    message={variantError(
                                                        'price',
                                                    )}
                                                />
                                            </Cell>
                                            <Cell>
                                                <InputBox
                                                    value={input.reorder_point}
                                                    onChange={(event) =>
                                                        updateVariant(
                                                            combination.key,
                                                            {
                                                                reorder_point:
                                                                    digitsOnly(
                                                                        event
                                                                            .target
                                                                            .value,
                                                                    ),
                                                            },
                                                        )
                                                    }
                                                    inputMode="numeric"
                                                    placeholder={
                                                        data.low_stock_alert_at ||
                                                        '5'
                                                    }
                                                    after="pcs"
                                                    aria-label={`Reorder Point of ${combination.label}`}
                                                    invalid={Boolean(
                                                        variantError(
                                                            'reorder_point',
                                                        ),
                                                    )}
                                                    boxClass="w-26"
                                                    className="text-right"
                                                />
                                                <Problem
                                                    message={variantError(
                                                        'reorder_point',
                                                    )}
                                                />
                                                {product && (
                                                    <Note>
                                                        {saved
                                                            ? `Suggested: ${saved.suggested_reorder_point.toLocaleString('en-PH')}`
                                                            : 'New'}
                                                    </Note>
                                                )}
                                            </Cell>
                                            {product && (
                                                <Cell right>
                                                    <Line
                                                        className={cn(
                                                            'justify-end font-semibold whitespace-nowrap tabular-nums',
                                                            isOutOfStockRow(
                                                                combination.key,
                                                            ) && 'text-red-700',
                                                        )}
                                                    >
                                                        {formatUnits(
                                                            stockByCombination[
                                                                combination.key
                                                            ] ?? 0,
                                                            'Piece',
                                                        )}
                                                    </Line>
                                                </Cell>
                                            )}
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                </FormCard>

                <FormCard
                    id="product-status"
                    title={
                        <>
                            Where It Shows
                            {statusTag}
                        </>
                    }
                    description={
                        status === 'on_sale'
                            ? `${product?.sale_ends_at ? `Until ${formatDateTime(product.sale_ends_at)}, then it` : 'When the sale ends, it'} goes back to Available by itself. Use Change Sale in All Products to change the price or the days.`
                            : [
                                  showsOutOfStock
                                      ? 'Shown in All Merchandise as out of stock until pieces arrive.'
                                      : statuses.find(
                                            (choice) => choice.value === status,
                                        )?.description,
                                  !hasVariants
                                      ? 'Change it with the Status in the Variants table above.'
                                      : // Only said when they are not all the same.
                                        statusCounts.includes(',') &&
                                        `${combinations.length} variants: ${statusCounts}.`,
                              ]
                                  .filter(Boolean)
                                  .join(' ')
                    }
                    right={
                        status === 'on_sale' &&
                        product && (
                            <EndSaleButton
                                newLook
                                productId={product.id}
                                productName={product.name}
                                onEnded={() => setData('status', 'available')}
                            />
                        )
                    }
                >
                    {status === 'preorder' && (
                        <div className="grid gap-x-5 gap-y-3.75 px-5 pt-3.5 lg:grid-cols-[210px_minmax(0,380px)_auto]">
                            <Field
                                id="preorders_close_on"
                                label="Preorders Close On"
                                required={
                                    stillNeeded('preorders_close_on') ||
                                    closeDateInPast
                                }
                                hint="The last day students can preorder. It can be moved later on the Preorders page."
                                error={
                                    closeDateInPast
                                        ? 'The close date cannot be in the past.'
                                        : (errors.preorders_close_on ??
                                          requiredMessage('preorders_close_on'))
                                }
                            >
                                <InputBox
                                    id="preorders_close_on"
                                    type="date"
                                    value={data.preorders_close_on}
                                    min={today}
                                    onChange={(event) =>
                                        changeCloseDate(event.target.value)
                                    }
                                    onBlur={() => touch('preorders_close_on')}
                                    invalid={
                                        closeDateInPast ||
                                        Boolean(
                                            errors.preorders_close_on ??
                                            requiredMessage(
                                                'preorders_close_on',
                                            ),
                                        )
                                    }
                                />
                            </Field>
                            <Field
                                id="expected_arrival_from"
                                label="Expected Arrival"
                                required={
                                    stillNeeded('expected_arrival') ||
                                    arrivalProblem !== undefined ||
                                    arrivalEndProblem !== undefined
                                }
                                hint="Filled in as 2 to 3 weeks after the close date. It can be changed; students who preordered are notified."
                                error={
                                    arrivalProblem ??
                                    arrivalEndProblem ??
                                    errors.expected_arrival_from ??
                                    errors.expected_arrival_to ??
                                    requiredMessage('expected_arrival')
                                }
                            >
                                <div className="flex items-center gap-2">
                                    <InputBox
                                        id="expected_arrival_from"
                                        type="date"
                                        value={data.expected_arrival_from}
                                        min={data.preorders_close_on || today}
                                        onChange={(event) => {
                                            setArrivalChosen(true);
                                            setData(
                                                'expected_arrival_from',
                                                event.target.value,
                                            );
                                        }}
                                        onBlur={() => touch('expected_arrival')}
                                        aria-label="Expected arrival, first day"
                                        invalid={Boolean(
                                            arrivalProblem ??
                                            errors.expected_arrival_from ??
                                            (data.expected_arrival_from === ''
                                                ? requiredMessage(
                                                      'expected_arrival',
                                                  )
                                                : undefined),
                                        )}
                                    />
                                    <span className="text-sm text-slate-500">
                                        to
                                    </span>
                                    <InputBox
                                        type="date"
                                        value={data.expected_arrival_to}
                                        min={
                                            data.expected_arrival_from || today
                                        }
                                        onChange={(event) => {
                                            setArrivalChosen(true);
                                            setData(
                                                'expected_arrival_to',
                                                event.target.value,
                                            );
                                        }}
                                        onBlur={() => touch('expected_arrival')}
                                        aria-label="Expected arrival, last day"
                                        invalid={Boolean(
                                            arrivalEndProblem ??
                                            errors.expected_arrival_to ??
                                            (data.expected_arrival_to === ''
                                                ? requiredMessage(
                                                      'expected_arrival',
                                                  )
                                                : undefined),
                                        )}
                                    />
                                </div>
                            </Field>
                            <Field
                                id="early_bird_price"
                                label="Early-Bird Price"
                                hint="Optional. A lower price per piece, first come, first served."
                                error={
                                    errors.early_bird_price ??
                                    errors.early_bird_pieces ??
                                    requiredMessage('early_bird')
                                }
                            >
                                <div className="flex flex-wrap items-center gap-2 text-sm text-slate-500">
                                    <PesoBox
                                        id="early_bird_price"
                                        value={data.early_bird_price}
                                        onChange={(value) =>
                                            setData('early_bird_price', value)
                                        }
                                        onBlur={() =>
                                            data.early_bird_pieces !== '' &&
                                            touch('early_bird')
                                        }
                                        placeholder="300"
                                        aria-label="Early-bird price per piece"
                                        invalid={Boolean(
                                            errors.early_bird_price ??
                                            (data.early_bird_price.trim() === ''
                                                ? requiredMessage('early_bird')
                                                : undefined),
                                        )}
                                        boxClass="w-28"
                                    />
                                    for the first
                                    <InputBox
                                        value={data.early_bird_pieces}
                                        onChange={(event) =>
                                            setData(
                                                'early_bird_pieces',
                                                digitsOnly(event.target.value),
                                            )
                                        }
                                        onBlur={() => touch('early_bird')}
                                        inputMode="numeric"
                                        placeholder="20"
                                        after="pcs"
                                        aria-label="Pieces at the early-bird price"
                                        invalid={Boolean(
                                            errors.early_bird_pieces ??
                                            (data.early_bird_pieces.trim() ===
                                            ''
                                                ? requiredMessage('early_bird')
                                                : undefined),
                                        )}
                                        boxClass="w-25"
                                    />
                                </div>
                            </Field>
                        </div>
                    )}
                    <div className="px-5 pb-4">
                        <Problem message={errors.status} />
                    </div>
                </FormCard>

                {/* Stays at the bottom of the screen while the page scrolls. */}
                <div className="sticky bottom-3 z-10 space-y-2.5 [&_button]:scroll-m-0!">
                    {problems.length > 0 && (
                        <section
                            role="alert"
                            data-test="form-problems"
                            className="rounded-[22px] border border-red-200 bg-red-50 py-3 pr-4 pl-5 text-sm shadow-[0_-4px_24px_-8px_rgba(15,23,42,0.18)]"
                        >
                            <p className="flex items-center gap-2 font-semibold text-red-800">
                                <CircleAlert size={17} className="shrink-0" />
                                {problems.length === 1
                                    ? 'Correct the following field before saving:'
                                    : `Correct the following ${problems.length} fields before saving:`}
                            </p>
                            <ul className="mt-2 max-h-32 space-y-2 overflow-y-auto">
                                {problems.map((problem) => (
                                    <li
                                        key={problem.key}
                                        className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5"
                                    >
                                        <span className="min-w-0 flex-1 basis-60 leading-5">
                                            <b className="font-semibold">
                                                {problem.place}.
                                            </b>{' '}
                                            {problem.message}
                                        </span>
                                        <SmallButton
                                            onClick={() =>
                                                jumpTo(problem.section)
                                            }
                                            className="h-8"
                                        >
                                            Go to Field
                                        </SmallButton>
                                    </li>
                                ))}
                            </ul>
                        </section>
                    )}

                    <div
                        className={cn(
                            BOX,
                            'flex flex-wrap items-center justify-between gap-x-4.5 gap-y-2.5 px-5 py-3 shadow-[0_-4px_24px_-8px_rgba(15,23,42,0.18)]',
                        )}
                    >
                        {/* No list of what is missing: each box shows its own
                            red star and message (user's decision, 20 Nov). */}
                        {missing.length > 0 ? (
                            <p
                                className="text-sm font-medium text-amber-700"
                                data-test="save-product-missing"
                            >
                                {[
                                    empty > 0 &&
                                        `${empty} ${empty === 1 ? 'field' : 'fields'} left to fill in`,
                                    missing.length > empty &&
                                        `${missing.length - empty} ${missing.length - empty === 1 ? 'field' : 'fields'} to correct`,
                                ]
                                    .filter(Boolean)
                                    .join(' · ')}
                            </p>
                        ) : (
                            <p
                                className="min-w-0 grow basis-60 text-sm leading-5 text-slate-500"
                                data-test="save-summary"
                            >
                                <b className="block font-semibold text-slate-950">
                                    {summaryName}
                                </b>
                                {summaryStatus}
                            </p>
                        )}
                        <div className="ml-auto flex gap-2">
                            {/* Cancel throws what was typed away (asks first);
                                Back to All Products keeps it as a draft. */}
                            <button
                                type="button"
                                onClick={() =>
                                    unsaved.confirmDiscard(() => {
                                        draft.discard();
                                        router.visit(
                                            ProductController.index().url,
                                        );
                                    })
                                }
                                className={cn(
                                    LINE_BUTTON,
                                    'h-10 px-4.5 text-sm',
                                )}
                            >
                                Cancel
                            </button>
                            {/* Reaching for the greyed-out button shows every
                                message under the boxes still to fill in. */}
                            <span
                                className={cn(
                                    'inline-flex',
                                    missing.length > 0 && 'cursor-not-allowed',
                                )}
                                onMouseEnter={() =>
                                    missing.length > 0 &&
                                    setShowAllMissing(true)
                                }
                                // Clicking it goes to the first box still to fill in.
                                onClick={() =>
                                    missing.length > 0 && showWhatIsNeeded()
                                }
                            >
                                <button
                                    type="submit"
                                    disabled={processing || missing.length > 0}
                                    className={cn(
                                        SOLID_BUTTON,
                                        'h-10 px-4.5 text-sm disabled:pointer-events-none disabled:opacity-45',
                                    )}
                                    data-test="save-product-button"
                                >
                                    {processing ? (
                                        <LoaderCircle
                                            size={16}
                                            className="animate-spin"
                                        />
                                    ) : (
                                        <Save size={16} />
                                    )}
                                    {processing ? 'Saving...' : 'Save Product'}
                                </button>
                            </span>
                        </div>
                    </div>
                </div>
            </form>
            <ConfirmDialog
                newLook
                open={confirming}
                title="Save this product?"
                description={
                    <>
                        {hasVariants && `${statusCounts}. `}
                        {status === 'preorder' &&
                            `Open until ${formatDay(data.preorders_close_on)}, expected ${formatDay(data.expected_arrival_from)} to ${formatDay(data.expected_arrival_to)}. `}
                        {status === 'draft'
                            ? 'It stays hidden from students.'
                            : 'Students and STI staff will see it in the store.'}
                    </>
                }
                confirmLabel="Save Product"
                cancelLabel="Go Back"
                busy={processing}
                onConfirm={() => {
                    setConfirming(false);
                    submit();
                }}
                onClose={() => setConfirming(false)}
            >
                <div className="mt-3 flex items-center gap-3.25 rounded-[14px] border border-slate-200 px-3.5 py-3">
                    {data.photos[0] ? (
                        <img
                            src={data.photos[0].url}
                            alt=""
                            className="size-13 shrink-0 rounded-[10px] object-cover"
                        />
                    ) : (
                        <span className="flex size-13 shrink-0 items-center justify-center rounded-[10px] bg-slate-100 text-slate-500">
                            <Package size={22} />
                        </span>
                    )}
                    <div className="min-w-0 flex-1">
                        <p className="text-[15px] leading-5.25 font-semibold break-words">
                            {tidyProductName(data.name)}
                        </p>
                        <p className="text-[13.5px] leading-4.75 text-slate-500">
                            {[
                                productCode,
                                hasVariants &&
                                    `${combinations.length} variants`,
                            ]
                                .filter(Boolean)
                                .join(' · ')}
                        </p>
                    </div>
                    {statusTag}
                </div>
            </ConfirmDialog>
        </>
    );
}

ProductForm.layout = ({ product }: { product: EditableProduct | null }) => ({
    newLook: true,
    // The top bar says Edit Product instead of All Products, its menu item.
    pageName: product ? 'Edit Product' : undefined,
});

/** A column's name in the form's tables. */
function Heading({
    right = false,
    children,
}: {
    right?: boolean;
    children: ReactNode;
}) {
    return (
        <th
            className={cn(
                'px-3.5 py-2.25 text-[13px] font-medium whitespace-nowrap text-slate-500 first:pl-5 last:pr-5',
                right ? 'text-right' : 'text-left',
            )}
        >
            {children}
        </th>
    );
}

function Cell({
    right = false,
    className,
    children,
}: {
    right?: boolean;
    className?: string;
    children: ReactNode;
}) {
    return (
        <td
            className={cn(
                'px-3.5 py-2.75 first:pl-5 last:pr-5',
                right && 'text-right',
                className,
            )}
        >
            {children}
        </td>
    );
}

/** Words in a table, as high as the boxes beside them. */
function Line({
    className,
    children,
}: {
    className?: string;
    children: ReactNode;
}) {
    return (
        <span className={cn('flex min-h-10 items-center', className)}>
            {children}
        </span>
    );
}

/**
 * The Cost (what PROWARE paid on the eStore order) under a Selling Price,
 * in red when the price is below it (saving is refused then).
 */
function CostLine({
    cost,
    price,
    unit,
}: {
    cost: number;
    price: number | null;
    /** The pack it is the Cost of; a piece when not given. */
    unit?: string;
}) {
    const below = price !== null && price < cost;

    return (
        <Note red={below}>
            Cost: {formatPeso(cost)}
            {unit && ` for each ${unit}`}
            {below && '. The Selling Price cannot be lower.'}
        </Note>
    );
}

/** One photo with its label, to move it, or to take it away. */
function Photo({
    photo,
    number,
    last,
    error,
    onLabel,
    onMove,
    onRemove,
}: {
    photo: PhotoInput;
    /** 1 is the main photo. */
    number: number;
    last: boolean;
    error?: string;
    onLabel: (label: string) => void;
    onMove: (direction: -1 | 1) => void;
    onRemove: () => void;
}) {
    return (
        <div className="min-w-0">
            <div
                className={cn(
                    'relative aspect-square overflow-hidden rounded-[13px] border bg-slate-100',
                    error ? 'border-red-400' : 'border-slate-200',
                )}
            >
                <img
                    src={photo.url}
                    alt={photo.label || `Photo ${number}`}
                    className="h-full w-full object-cover"
                />
                {number === 1 && (
                    <span className="absolute top-2 left-2 rounded-[7px] bg-[#0b1f4d] px-2 py-0.5 text-xs leading-4.5 font-medium text-white">
                        Main Photo
                    </span>
                )}
            </div>
            <div className="mt-2">
                <InputBox
                    value={photo.label}
                    onChange={(event) => onLabel(event.target.value)}
                    list="photo-labels"
                    maxLength={40}
                    placeholder="Label, e.g. Front"
                    aria-label={`Label for photo ${number}`}
                    boxClass="h-9.5"
                />
            </div>
            <div className="mt-1.75 flex flex-wrap justify-between gap-1.5">
                <span className="flex gap-1.5">
                    <SmallButton
                        title="Move earlier"
                        aria-label="Move earlier"
                        disabled={number === 1}
                        onClick={() => onMove(-1)}
                        className="size-8.5 px-0"
                    >
                        <ArrowLeft size={15} />
                    </SmallButton>
                    <SmallButton
                        title="Move later"
                        aria-label="Move later"
                        disabled={last}
                        onClick={() => onMove(1)}
                        className="size-8.5 px-0"
                    >
                        <ArrowRight size={15} />
                    </SmallButton>
                </span>
                <SmallButton
                    red
                    onClick={onRemove}
                    aria-label={`Remove photo ${number}`}
                    className="h-8.5 px-2.5"
                >
                    Remove
                </SmallButton>
            </div>
            <Problem message={error} />
        </div>
    );
}

/**
 * One option in the grey row, with how many choices it has. An option the
 * product does not have yet shows a "+".
 */
function OptionTab({
    label,
    count,
    active,
    hasError,
    disabled,
    onClick,
}: {
    label: string;
    count: number | null;
    active: boolean;
    hasError: boolean;
    disabled?: boolean;
    onClick: () => void;
}) {
    return (
        <button
            type="button"
            aria-pressed={active}
            disabled={disabled}
            onClick={onClick}
            data-test={`option-${label.toLowerCase().replaceAll(' ', '-')}`}
            className={cn(
                tabClassName(active),
                'disabled:cursor-not-allowed disabled:opacity-40',
                hasError && 'text-red-700 hover:text-red-700',
            )}
        >
            {count === null && <Plus size={14} />}
            {label}
            {count !== null && (
                <b className="font-semibold tabular-nums">{count}</b>
            )}
        </button>
    );
}
