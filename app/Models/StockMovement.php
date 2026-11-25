<?php

namespace App\Models;

use App\Enums\StockCorrectionReason;
use App\Enums\StockMovementType;
use Database\Factories\StockMovementFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * One change to a variant's stock, in pieces, with the balance after it.
 * For a delivery it also keeps the eStore quantity and the pack it came in,
 * e.g. 2 × Pack (50 pieces) = +100; for a correction, the reason and note.
 * Together these are the stock history, which is never deleted; only a
 * correction's kind and typed reason can be edited (Products > Corrections),
 * never its pieces.
 *
 * @property int $id
 * @property int $product_variant_id
 * @property StockMovementType $type
 * @property int $quantity
 * @property int $balance_after
 * @property int|null $delivery_item_id
 * @property int|null $units_received
 * @property string|null $unit_name
 * @property int|null $pieces_per_unit
 * @property int|null $cost_centavos eStore cost of the pieces that came in, or that left (a sale, a correction) (StockCost)
 * @property string|null $recipient_name the student who received pieces given free (promo)
 * @property string|null $enrollment_form_number their enrollment form #
 * @property StockCorrectionReason|null $reason
 * @property string|null $note
 * @property int|null $recorded_by
 * @property int|null $edited_by who last edited a correction's kind or reason
 * @property Carbon|null $edited_at
 * @property int|null $order_item_id the order line a sale took out, or put back when cancelled
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 */
#[Fillable(['type', 'quantity', 'balance_after', 'delivery_item_id', 'units_received', 'unit_name', 'pieces_per_unit', 'cost_centavos', 'reason', 'note', 'recipient_name', 'enrollment_form_number', 'recorded_by', 'order_item_id'])]
class StockMovement extends Model
{
    /** @use HasFactory<StockMovementFactory> */
    use HasFactory;

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'type' => StockMovementType::class,
            'quantity' => 'integer',
            'balance_after' => 'integer',
            'units_received' => 'integer',
            'pieces_per_unit' => 'integer',
            'cost_centavos' => 'integer',
            'reason' => StockCorrectionReason::class,
            'edited_at' => 'datetime',
        ];
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function editor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'edited_by');
    }

    /**
     * @return BelongsTo<ProductVariant, $this>
     */
    public function variant(): BelongsTo
    {
        return $this->belongsTo(ProductVariant::class, 'product_variant_id');
    }

    /**
     * @return BelongsTo<DeliveryItem, $this>
     */
    public function deliveryItem(): BelongsTo
    {
        return $this->belongsTo(DeliveryItem::class);
    }

    /**
     * @return BelongsTo<OrderItem, $this>
     */
    public function orderItem(): BelongsTo
    {
        return $this->belongsTo(OrderItem::class);
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function recorder(): BelongsTo
    {
        return $this->belongsTo(User::class, 'recorded_by');
    }
}
