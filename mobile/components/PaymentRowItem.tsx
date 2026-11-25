import { Banknote, Smartphone, Undo2 } from 'lucide-react-native';
import { Text, View } from 'react-native';

import { formatDateTime, formatPeso, paymentReference } from '@/lib/format';
import type { PaymentRow } from '@/lib/types';

/**
 * One payment in the cashier's lists (Dashboard, Payment History): the OR#
 * (or the old receipt number), slip, buyer, method, time and amount; a void
 * one crossed out with its reason. No system receipt opens since 25 Nov 2026:
 * the buyer gets the official receipt.
 */
export default function PaymentRowItem({
    row,
    first = false,
    detail,
}: {
    row: PaymentRow;
    first?: boolean;
    /** An extra line, e.g. the change given or the GCash reference. */
    detail?: string;
}) {
    const Icon = row.void ? Undo2 : row.method === 'cash' ? Banknote : Smartphone;

    return (
        <View
            accessibilityLabel={paymentReference(row)}
            className={`flex-row items-center gap-3 px-4 py-3 ${first ? '' : 'border-t border-slate-100'} ${row.void ? 'bg-red-50/50' : ''}`}
        >
            <View className={`h-9 w-9 items-center justify-center rounded-xl ${row.void ? 'bg-red-50' : 'bg-blue-50'}`}>
                <Icon size={17} color={row.void ? '#b91c1c' : '#1d4ed8'} />
            </View>
            <View className="flex-1">
                <Text className="font-sans-bold text-sm text-slate-900">
                    {paymentReference(row)}
                    {row.void ? <Text className="text-red-700"> · Voided</Text> : null}
                </Text>
                <Text className="font-sans text-xs text-slate-500">
                    {row.number} · {row.buyer_name} · {row.method_label}
                </Text>
                <Text className="font-sans text-xs text-slate-400">{formatDateTime(row.paid_at)}</Text>
                {row.void && row.void_reason ? <Text className="font-sans text-xs text-red-700">{row.void_reason}</Text> : null}
                {detail && !row.void ? <Text className="font-sans text-xs text-slate-500">{detail}</Text> : null}
            </View>
            <Text className={`font-sans-bold text-sm ${row.void ? 'text-slate-400 line-through' : 'text-slate-900'}`}>
                {formatPeso(row.amount_centavos)}
            </Text>
        </View>
    );
}
