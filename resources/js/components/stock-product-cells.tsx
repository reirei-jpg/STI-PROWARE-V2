/** A size's stock status colours (V1's): red out, amber reorder, blue on order, green fine. */
export const stockPillStyles = {
    out_of_stock: 'bg-red-100 text-red-700',
    reorder: 'bg-amber-100 text-amber-800',
    on_order: 'bg-blue-100 text-blue-700',
    ok: 'bg-emerald-100 text-emerald-700',
} as const;
