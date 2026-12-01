<?php

namespace App\Actions\Stock;

use App\Enums\StockCorrectionReason;
use App\Enums\StockMovementType;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\StockMovement;
use App\Models\User;
use App\Services\Stock\LowStockAlerts;
use App\Services\Stock\RestockedPreorders;
use App\Services\Stock\StockCost;
use App\Services\Stock\Units;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Corrects a variant's stock: takes damaged, lost or returned pieces out,
 * or sets it to the count on the shelf. The correction is kept in the stock
 * history with its reason, note and who made it. A count that adds pieces
 * needs their eStore price per piece, so every piece has a cost; students
 * waiting for that sold-out size are then notified.
 */
class CorrectStock
{
    public function __construct(
        private LowStockAlerts $lowStockAlerts,
        private RestockedPreorders $restockedPreorders,
    ) {}

    /**
     * @param  int  $amount  pieces to take out, or the actual count on the shelf, depending on the reason
     * @param  int|null  $centavosPerPiece  the eStore price per piece, needed when a count adds pieces
     *
     * @throws ValidationException when the stock changed meanwhile, or added pieces have no eStore price
     */
    public function handle(ProductVariant $variant, User $correctedBy, StockCorrectionReason $reason, int $amount, ?string $note, ?int $centavosPerPiece = null): StockMovement
    {
        return DB::transaction(function () use ($variant, $correctedBy, $reason, $amount, $note, $centavosPerPiece): StockMovement {
            // Lock the variant so a delivery saved at the same moment cannot
            // be lost between reading and writing the balance.
            $locked = ProductVariant::query()->lockForUpdate()->findOrFail($variant->id);
            $change = $reason->removesPieces() ? -$amount : $amount - $locked->stock_on_hand;
            $balance = $locked->stock_on_hand + $change;

            if ($change === 0 || $balance < 0) {
                throw ValidationException::withMessages([
                    $reason->removesPieces() ? 'pieces_to_remove' : 'actual_count' => 'The stock changed while you were typing. Check it again.',
                ]);
            }

            // No piece enters stock without what it cost on the eStore.
            if ($change > 0 && $centavosPerPiece === null) {
                throw ValidationException::withMessages(['unit_cost' => 'Enter the eStore price per piece of the pieces you are adding.']);
            }

            $locked->forceFill(['stock_on_hand' => $balance])->save();

            $correction = $locked->stockMovements()->create([
                'type' => StockMovementType::Correction,
                'quantity' => $change,
                'balance_after' => $balance,
                'cost_centavos' => $change > 0 ? $centavosPerPiece * $change : null,
                'reason' => $reason,
                'note' => $note,
                'recorded_by' => $correctedBy->id,
            ]);

            // Pieces taken out are the oldest on the shelf; later sales cost the next.
            StockCost::replay($locked->id);

            $this->lowStockAlerts->check($locked, restocked: $change > 0);
            $this->restockedPreorders->check($locked);

            return $correction;
        });
    }

    /**
     * "Stock of Chibi Keychain IT corrected: 450 → 45 pcs (−405 pcs). Reason: Recount."
     */
    public static function message(StockMovement $correction, ProductVariant $variant): string
    {
        $before = $correction->balance_after - $correction->quantity;
        $change = ($correction->quantity > 0 ? '+' : '−').Units::count(abs($correction->quantity), 'Piece');

        return "Stock of {$variant->displayName()} corrected: ".number_format($before).' → '.Units::count($correction->balance_after, 'Piece')." ({$change}). Reason: {$correction->reason?->label()}.";
    }

    /**
     * Stock Adjustments > Edit, several sizes at once: "Stock of STI Polo
     * adjusted (Lost): M 10 → 7 pcs (−3 pcs); L 5 → 4 pcs (−1 pc)."
     *
     * @param  list<array{0: ProductVariant, 1: StockMovement}>  $corrections
     */
    public static function productMessage(Product $product, StockCorrectionReason $reason, array $corrections): string
    {
        $lines = array_map(function (array $pair): string {
            [$variant, $correction] = $pair;
            $before = $correction->balance_after - $correction->quantity;
            $change = ($correction->quantity > 0 ? '+' : '−').Units::count(abs($correction->quantity), 'Piece');
            $label = $variant->choices === [] ? '' : $variant->label().' ';

            return $label.number_format($before).' → '.Units::count($correction->balance_after, 'Piece')." ({$change})";
        }, $corrections);

        return "Stock of {$product->name} adjusted ({$reason->label()}): ".implode('; ', $lines).'.';
    }
}
