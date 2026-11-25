<?php

namespace App\Services\Stock;

use App\Enums\StockCorrectionReason;
use App\Enums\StockMovementType;
use App\Models\StockMovement;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Pagination\LengthAwarePaginator;

/**
 * Products > Corrections (25 Nov 2026): every stock correction of every
 * product, newest first, found by product, item code or typed reason, or by
 * its kind (Damaged, Lost, Recount, Returned to Head Office, Other).
 *
 * @phpstan-type CorrectionRow array{id: int, created_at: string|null, product_id: int, product_name: string, variant_label: string|null, item_code: string|null, reason: string|null, reason_label: string|null, removes_pieces: bool, quantity: int, balance_before: int, balance_after: int, cost_centavos: int|null, note: string|null, recorded_by: string|null, edited_by: string|null, edited_at: string|null, can_edit: bool}
 */
final class StockCorrections
{
    public const PER_PAGE = 20;

    /**
     * @return LengthAwarePaginator<int, CorrectionRow>
     */
    public static function page(?string $search, ?StockCorrectionReason $reason): LengthAwarePaginator
    {
        return StockMovement::query()
            ->where('type', StockMovementType::Correction)
            ->when($reason, fn (Builder $query, StockCorrectionReason $kind) => $query->where('reason', $kind))
            ->when($search, fn (Builder $query, string $text) => $query->where(fn (Builder $matches) => $matches
                ->whereLike('note', "%{$text}%")
                ->orWhereHas('variant', fn (Builder $variants) => $variants
                    ->whereLike('estore_item_code', "%{$text}%")
                    ->orWhereHas('product', fn (Builder $products) => $products->whereLike('name', "%{$text}%")))))
            ->with(['variant.product', 'recorder', 'editor'])
            ->latest('id')
            ->paginate(self::PER_PAGE)
            ->withQueryString()
            ->through(self::row(...));
    }

    /**
     * @return CorrectionRow
     */
    public static function row(StockMovement $correction): array
    {
        $variant = $correction->variant;

        return [
            'id' => $correction->id,
            'created_at' => $correction->created_at?->toIso8601String(),
            'product_id' => $variant->product_id,
            'product_name' => $variant->product->name,
            'variant_label' => $variant->choices === [] ? null : $variant->label(),
            'item_code' => $variant->estore_item_code,
            'reason' => $correction->reason?->value,
            'reason_label' => $correction->reason?->label(),
            'removes_pieces' => $correction->quantity < 0,
            'quantity' => $correction->quantity,
            'balance_before' => $correction->balance_after - $correction->quantity,
            'balance_after' => $correction->balance_after,
            'cost_centavos' => $correction->cost_centavos,
            'note' => $correction->note,
            'recorded_by' => $correction->recorder?->name,
            'edited_by' => $correction->editor?->name,
            'edited_at' => $correction->edited_at?->toIso8601String(),
            // Old free-uniform corrections are kept as they were.
            'can_edit' => $correction->reason !== StockCorrectionReason::GivenFree,
        ];
    }

    /**
     * The kinds a correction can be changed to: one that added pieces can
     * only be a Recount or Other (Damaged, Lost and Returned take pieces out).
     *
     * @return list<StockCorrectionReason>
     */
    public static function kindsFor(StockMovement $correction): array
    {
        return array_values(array_filter(
            StockCorrectionReason::choosable(),
            fn (StockCorrectionReason $reason): bool => $correction->quantity < 0 || ! $reason->removesPieces(),
        ));
    }
}
