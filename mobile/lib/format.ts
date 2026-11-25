/*
 * Money, dates and quantities written the same way as on the PROWARE
 * website. PROWARE stores money in centavos (₱350.00 = 35000).
 */

/** 35000 -> "₱350.00", written by hand so it works on every phone. */
export function formatPeso(centavos: number | null): string {
    if (centavos === null) {
        return '—';
    }

    const [whole, cents] = (centavos / 100).toFixed(2).split('.');

    return `₱${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${cents}`;
}

const MONTHS = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
];

/** "2026-10-06" (or a longer value starting with it) -> "Oct 6, 2026". */
export function formatDate(value: string | null): string {
    if (!value) {
        return '—';
    }

    const [year, month, day] = value.slice(0, 10).split('-').map(Number);

    return `${MONTHS[month - 1]} ${day}, ${year}`;
}

/** An ISO moment -> "Oct 6, 2026, 2:05 PM" in the phone's time. */
export function formatDateTime(value: string | null): string {
    if (!value) {
        return '—';
    }

    const date = new Date(value);
    const hours = date.getHours() % 12 || 12;
    const minutes = String(date.getMinutes()).padStart(2, '0');

    return `${MONTHS[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}, ${hours}:${minutes} ${date.getHours() < 12 ? 'AM' : 'PM'}`;
}

/**
 * How close a due date ("2026-10-07") is, by calendar day on this phone,
 * for the date colors used across PROWARE: red overdue, amber today, blue
 * later.
 */
export function dueDateTier(value: string): 'overdue' | 'today' | 'later' {
    const [year, month, day] = value.slice(0, 10).split('-').map(Number);
    const due = new Date(year, month - 1, day).getTime();
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();

    return due < today ? 'overdue' : due === today ? 'today' : 'later';
}

/** "Pack" -> "Packs", "Box" -> "Boxes". */
function plural(name: string): string {
    return /(s|x|z|ch|sh)$/i.test(name) ? `${name}es` : `${name}s`;
}

/** The unit word alone: "pc", "pcs", "Pack", "Packs". */
export function unitWord(quantity: number, unitName: string): string {
    if (unitName === 'Piece') {
        return quantity === 1 ? 'pc' : 'pcs';
    }

    return quantity === 1 ? unitName : plural(unitName);
}

/** "1 pc", "450 pcs", "2 Packs". */
export function formatUnits(quantity: number, unitName: string): string {
    return `${quantity.toLocaleString('en-PH')} ${unitWord(quantity, unitName)}`;
}

/** "2 Boxes × 12 = 24 pcs", or "24 pcs" when sent by the piece (as on the website). */
export function formatConversion(units: number, unitName: string, piecesPerUnit: number): string {
    const pieces = formatUnits(units * piecesPerUnit, 'Piece');

    return piecesPerUnit === 1
        ? pieces
        : `${formatUnits(units, unitName)} × ${piecesPerUnit.toLocaleString('en-PH')} = ${pieces}`;
}

/** "2026-10-04" for a day on this phone. */
export function isoDate(date: Date): string {
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');

    return `${date.getFullYear()}-${month}-${day}`;
}

/** A number of payments in words: "1 payment", "3 payments". */
export function receiptCount(count: number): string {
    return `${count} ${count === 1 ? 'payment' : 'payments'}`;
}

/**
 * How the cashier names a payment: its OR# ("OR# 0012345"), or the old
 * receipt number for one recorded before OR#s were typed (25 Nov 2026).
 */
export function paymentReference(row: { or_number?: string | null; receipt_number: string | null }): string {
    return row.or_number ? `OR# ${row.or_number}` : (row.receipt_number ?? '—');
}
