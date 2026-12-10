import type { IssuanceSlipData, PreorderSlipData } from '@/types';

/**
 * A preorder slip laid out like the issuance slip (STI's paper form):
 * stamped RELEASED once every piece was given.
 */
export function preorderAsIssuanceSlip(
    slip: PreorderSlipData,
): IssuanceSlipData {
    return {
        ...slip,
        order_id: slip.slip_id,
        status: slip.status === 'released' ? 'picked_up' : 'placed',
        pick_up_by: null,
        released_on: null,
        issued_by: null,
    };
}
