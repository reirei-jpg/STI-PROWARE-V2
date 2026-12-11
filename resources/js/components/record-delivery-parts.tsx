import { unitWord } from '@/lib/units';
import type { WaitingItemGroup } from '@/types';

/** The look of a number or text box in the Record Delivery popup. */
export const deliveryInputClasses =
    'h-9.5 w-full rounded-[9px] border border-slate-200 bg-white px-3 text-sm text-slate-950 shadow-[0_1px_2px_rgba(15,23,42,0.05)] outline-none transition placeholder:text-slate-400 hover:border-slate-300 focus:border-[#16397f] focus:ring-4 focus:ring-blue-100 aria-invalid:border-red-400 aria-invalid:focus:ring-red-100';

/**
 * A number with its unit beside it, e.g. "10 Packs" or "5 pcs". For an
 * item not linked to a product the unit is not known, so only the number
 * is shown (the note above the table says it is as ordered on the eStore).
 */
export function Quantity({
    value,
    target,
}: {
    value: number;
    target: WaitingItemGroup['stock_target'];
}) {
    return (
        <span className="inline-flex items-baseline justify-end gap-1">
            {value.toLocaleString('en-PH')}
            {target && (
                <span className="text-[13px] font-normal text-slate-500">
                    {unitWord(value, target.unit_name)}
                </span>
            )}
        </span>
    );
}
