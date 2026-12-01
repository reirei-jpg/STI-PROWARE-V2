<?php

namespace App\Models;

use Database\Factories\PurchaseOrderItemFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Scope;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Support\Carbon;

/**
 * One ordered item. The unit price is the Head Office cost, not the price
 * students pay. quantity_delivered grows as partial deliveries are recorded.
 *
 * @property int $id
 * @property int $purchase_order_id
 * @property int $row_number
 * @property string $item_code
 * @property string $description
 * @property int|null $stock_on_hand
 * @property int $quantity_ordered
 * @property int $quantity_delivered
 * @property int|null $preorder_quantity how much of quantity_ordered was for buyers' preorders (the rest is the Specialist's own order); null when not tracked (saved before this was kept)
 * @property int $unit_price_centavos
 * @property int $amount_centavos
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 */
#[Fillable(['row_number', 'item_code', 'description', 'stock_on_hand', 'quantity_ordered', 'quantity_delivered', 'unit_price_centavos', 'amount_centavos'])]
class PurchaseOrderItem extends Model
{
    /** @use HasFactory<PurchaseOrderItemFactory> */
    use HasFactory;

    /**
     * @return BelongsTo<PurchaseOrder, $this>
     */
    public function purchaseOrder(): BelongsTo
    {
        return $this->belongsTo(PurchaseOrder::class);
    }

    /**
     * @return HasMany<DeliveryItem, $this>
     */
    public function deliveryItems(): HasMany
    {
        return $this->hasMany(DeliveryItem::class);
    }

    public function quantityRemaining(): int
    {
        return max(0, $this->quantity_ordered - $this->quantity_delivered);
    }

    /**
     * Ordered items whose eStore Item Code is not on any product variant yet:
     * their deliveries cannot be added to stock until the Specialist links
     * the code. A code that is a product's own Item Code is linked too: eStore
     * orders from before 19 Nov 2026 used one code for the whole product
     * (now each size has its own), and those were received into stock then.
     *
     * @param  Builder<self>  $query
     */
    #[Scope]
    protected function notLinkedToProduct(Builder $query): void
    {
        $query->whereNotExists(fn (QueryBuilder $variants) => $variants
            ->selectRaw('1')
            ->from('product_variants')
            ->whereColumn('product_variants.estore_item_code', 'purchase_order_items.item_code'))
            ->whereNotExists(fn (QueryBuilder $products) => $products
                ->selectRaw('1')
                ->from('products')
                ->whereColumn('products.item_code', 'purchase_order_items.item_code'));
    }
}
