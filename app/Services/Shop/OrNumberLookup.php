<?php

namespace App\Services\Shop;

use App\Models\Payment;

/**
 * The Specialist's Find a slip or OR# box (6 Dec 2026): the OR# the cashier
 * typed opens what it paid for, an order or a preorder slip. The OR# is kept
 * in capitals; "or# 0012345" and "#0012345" are read as 0012345. A payment
 * the cashier undid keeps its OR#, so the Specialist is told it was undone.
 */
final class OrNumberLookup
{
    /**
     * The payment with this OR#, with its order or preorder slip; null when
     * no payment has it.
     */
    public static function find(string $code): ?Payment
    {
        $orNumber = self::normalize($code);

        if ($orNumber === null) {
            return null;
        }

        return Payment::query()
            ->with(['order', 'preorderSlip'])
            ->where('or_number', $orNumber)
            ->latest('id')
            ->first();
    }

    /**
     * The OR# as the cashier's form keeps it, or null when it cannot be one.
     */
    public static function normalize(string $code): ?string
    {
        $orNumber = mb_strtoupper(trim($code));
        $orNumber = trim((string) preg_replace('/^OR\s*#\s*|^OR\s+|^#\s*/', '', $orNumber));

        return preg_match('/^[A-Z0-9]+(-[A-Z0-9]+)*$/', $orNumber) === 1 && mb_strlen($orNumber) <= 20 ? $orNumber : null;
    }
}
