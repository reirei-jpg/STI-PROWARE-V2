import type { ReactNode } from 'react';
import SlipCard, { SlipNote } from '@/components/slip-card';
import { formatDateOrdered } from '@/lib/format';
import type { PaymentReceipt } from '@/types';

/**
 * The buyer's Payment Receipt, short: the OR# the cashier typed from the
 * official receipt, the items, the total and the day it was paid.
 */
export default function ShortReceipt({
    receipt,
    actions = null,
}: {
    receipt: PaymentReceipt;
    actions?: ReactNode;
}) {
    const { row } = receipt;

    return (
        <SlipCard
            heading="PAYMENT RECEIPT"
            number={row.or_number ? `OR# ${row.or_number}` : 'OR# not recorded'}
            status={row.void ? 'Void' : 'Paid'}
            tone={row.void ? 'red' : 'green'}
            items={receipt.lines.map((line) => ({
                quantity: line.quantity,
                item: line.item,
                unit_price_centavos: line.unit_price_centavos,
                amount_centavos: line.amount_centavos,
            }))}
            totalCentavos={row.amount_centavos}
            note={
                row.void ? (
                    <SlipNote tone="red">
                        This payment was undone by the cashier
                        {row.voided_at
                            ? ` on ${formatDateOrdered(row.voided_at)}`
                            : ''}
                        .
                    </SlipNote>
                ) : (
                    <SlipNote tone="green">
                        ✓ Paid on {formatDateOrdered(row.paid_at)}
                    </SlipNote>
                )
            }
            actions={actions}
        />
    );
}
