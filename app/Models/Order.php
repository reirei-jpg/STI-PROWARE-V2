<?php

namespace App\Models;

use App\Enums\OrderStatus;
use Database\Factories\OrderFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Scope;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;

/**
 * A buyer's order, numbered PW-0001, PW-0002… Until it is paid it holds no
 * stock: its items stay for sale, so whoever pays first gets them. When the
 * cashier marks it Paid, what is left of its items is set aside for the
 * buyer (held pieces) until the Specialist releases it (panel revision,
 * 20 Nov 2026). A paid preorder's order holds its pieces from the start.
 *
 * @property int $id
 * @property string|null $number
 * @property string|null $slip_code the random code in the issuance slip's QR
 * @property int $user_id
 * @property string|null $student_section the student's course/section when ordered, for the slip
 * @property OrderStatus $status
 * @property int $total_centavos
 * @property Carbon|null $paid_at when the cashier marked it Paid
 * @property int|null $paid_to the cashier who took the payment
 * @property Carbon|null $pick_up_by the old pick-up date (orders placed before orders stopped holding stock)
 * @property Carbon|null $ready_at when it was marked ready (before that step was removed)
 * @property Carbon|null $picked_up_at when it was released
 * @property Carbon|null $cancelled_at
 * @property Carbon|null $expired_at when it was cancelled for not being released in time
 * @property Carbon|null $expiry_reminded_at when the student was reminded of the last day
 * @property string|null $cancel_reason
 * @property int|null $handled_by
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 */
#[Fillable(['user_id', 'student_section', 'status', 'total_centavos', 'pick_up_by'])]
class Order extends Model
{
    /** @use HasFactory<OrderFactory> */
    use HasFactory;

    /**
     * Every order gets its issuance slip's QR code: long and random, so a
     * slip cannot be guessed or made up from an order number.
     */
    protected static function booted(): void
    {
        static::creating(function (Order $order): void {
            $order->slip_code ??= Str::random(32);
        });
    }

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'status' => OrderStatus::class,
            'total_centavos' => 'integer',
            'paid_at' => 'datetime',
            'pick_up_by' => 'datetime',
            'ready_at' => 'datetime',
            'picked_up_at' => 'datetime',
            'cancelled_at' => 'datetime',
            'expired_at' => 'datetime',
            'expiry_reminded_at' => 'datetime',
        ];
    }

    /**
     * "PW-0042" from the order's id.
     */
    public static function numberFor(int $id): string
    {
        return 'PW-'.str_pad((string) $id, 4, '0', STR_PAD_LEFT);
    }

    /**
     * Orders not released or cancelled yet (waiting for payment, or paid).
     *
     * @param  Builder<self>  $query
     */
    #[Scope]
    protected function open(Builder $query): void
    {
        $query->whereIn('status', [OrderStatus::Placed, OrderStatus::Paid]);
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function cashier(): BelongsTo
    {
        return $this->belongsTo(User::class, 'paid_to');
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function student(): BelongsTo
    {
        return $this->belongsTo(User::class, 'user_id');
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function handler(): BelongsTo
    {
        return $this->belongsTo(User::class, 'handled_by');
    }

    /**
     * @return HasMany<OrderItem, $this>
     */
    public function items(): HasMany
    {
        return $this->hasMany(OrderItem::class);
    }

    /**
     * The payment that stands (not voided), with the OR# the cashier typed.
     *
     * @return HasOne<Payment, $this>
     */
    public function standingPayment(): HasOne
    {
        return $this->hasOne(Payment::class)->ofMany(['id' => 'max'], fn (Builder $payments) => $payments->whereNull('voided_at'));
    }

    /**
     * The arrived preorder whose held pieces this order is for, if any.
     *
     * @return HasMany<Preorder, $this>
     */
    public function preorders(): HasMany
    {
        return $this->hasMany(Preorder::class);
    }

    /**
     * Orders do not hold stock: whoever pays first gets the items. The one
     * exception is the order made when a paid preorder is released: its
     * pieces were paid for, so they are its own. Orders made from the old
     * 24-hour holds (which set held_until) hold nothing.
     */
    public function holdsItems(): bool
    {
        return $this->preorders()->whereNull('held_until')->exists();
    }

    /**
     * The order in item names for the buyer's notices, never its PW- number:
     * "STI Lanyard (Blue)", or "STI Lanyard (Blue) and 2 more items". A
     * uniform set counts as one item. With $handedOver, only the lines the
     * buyer got (a line that was all short is left out).
     */
    public function itemsText(bool $handedOver = false): string
    {
        $names = $this->items()->orderBy('id')->get()
            ->reject(fn (OrderItem $item): bool => $handedOver && $item->quantity_short >= $item->quantity)
            ->groupBy(fn (OrderItem $item): string => $item->set_key ?? "item-{$item->id}")
            ->map(function ($lines): string {
                /** @var OrderItem $first */
                $first = $lines->first();

                if ($first->set_key !== null && $first->set_name !== null) {
                    return $first->set_name;
                }

                return $first->variant_label === null ? $first->product_name : "{$first->product_name} ({$first->variant_label})";
            })
            ->values();

        if ($names->isEmpty()) {
            return 'your order';
        }

        $more = $names->count() - 1;

        return $more === 0 ? $names->first() : $names->first()." and {$more} more ".($more === 1 ? 'item' : 'items');
    }
}
