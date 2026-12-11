import type { StatusTone } from '@/components/new-look';
import { formatPeso } from '@/lib/format';
import { formatUnits } from '@/lib/units';
import { cn } from '@/lib/utils';
import type { OrderRow, OrderStatus } from '@/types';

/**
 * V1's status colors, which the user chose for the whole system: amber is
 * waiting for payment, blue is paid and waiting for release (in progress),
 * green is released, red is cancelled.
 */
const statusClasses: Record<OrderStatus, string> = {
    placed: 'bg-amber-100 text-amber-700',
    paid: 'bg-blue-100 text-blue-700',
    picked_up: 'bg-emerald-100 text-emerald-700',
    cancelled: 'bg-red-100 text-red-700',
};

/**
 * The Specialist's Orders page names each status like its card (6 Dec 2026);
 * the buyer's screens keep the order's own label.
 */
export const orderCardLabels: Record<OrderStatus, string> = {
    placed: 'Pending Payment',
    paid: 'Ready to Release',
    picked_up: 'Released',
    cancelled: 'Cancelled',
};

/** The same colours as dots, for the status tags of the new look. */
export const orderTones: Record<OrderStatus, StatusTone> = {
    placed: 'amber',
    paid: 'blue',
    picked_up: 'green',
    cancelled: 'red',
};

export function OrderStatusBadge({
    order,
    label,
}: {
    order: OrderRow;
    /** Instead of the order's own label, e.g. its card's name. */
    label?: string;
}) {
    return (
        <span
            className={cn(
                'inline-flex shrink-0 rounded-full px-3 py-1 text-xs font-black whitespace-nowrap',
                statusClasses[order.status],
            )}
        >
            {label ?? order.status_label}
        </span>
    );
}

/**
 * An order's items, each with its unit and the price when it was ordered
 * ("2 Packs of 50 (100 pcs) × ₱900.00"), the uniform set it was bought in,
 * how many were short when it was released (sold to buyers who paid first),
 * and the total.
 */
export default function OrderItems({ order }: { order: OrderRow }) {
    return (
        <div className="px-5 py-3">
            <ul className="divide-y divide-slate-100 text-sm">
                {order.items.map((item) => (
                    <li
                        key={item.id}
                        className="flex items-start justify-between gap-4 py-2"
                    >
                        <div>
                            <p className="font-bold text-slate-900">
                                {item.product_name}
                                {item.variant_label && (
                                    <span className="font-normal text-slate-500">
                                        {' '}
                                        · {item.variant_label}
                                    </span>
                                )}
                            </p>
                            {item.set_name && (
                                <p className="text-xs font-bold text-blue-700">
                                    Part of {item.set_name}
                                </p>
                            )}
                            <p className="text-xs text-slate-500">
                                {item.pieces_per_unit > 1
                                    ? `${formatUnits(item.quantity, item.unit_name)} of ${item.pieces_per_unit} (${formatUnits(item.quantity * item.pieces_per_unit, 'Piece')})`
                                    : formatUnits(item.quantity, 'Piece')}{' '}
                                × {formatPeso(item.unit_price_centavos)}
                            </p>
                            {item.quantity_short > 0 && (
                                <p className="text-xs font-bold text-red-600">
                                    {formatUnits(
                                        item.quantity_short,
                                        item.unit_name,
                                    )}{' '}
                                    short: sold to buyers who paid first
                                </p>
                            )}
                        </div>
                        <p className="shrink-0 font-black text-slate-900">
                            {formatPeso(item.line_total_centavos)}
                        </p>
                    </li>
                ))}
            </ul>
            <p className="mt-2 flex justify-between border-t border-slate-200 pt-2 text-sm">
                <span className="font-bold text-slate-600">Total</span>
                <span className="text-base font-black text-slate-900">
                    {formatPeso(order.total_centavos)}
                </span>
            </p>
        </div>
    );
}
