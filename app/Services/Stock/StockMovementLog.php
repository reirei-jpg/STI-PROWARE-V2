<?php

namespace App\Services\Stock;

use App\Enums\StockMovementType;
use App\Models\StockMovement;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Pagination\LengthAwarePaginator;

/**
 * Products > Stock Movements (1 Dec 2026): every stock entry of every
 * product in the period, one line each, newest first: what came in from
 * Head Office, what was sold (and put back when an order was cancelled),
 * what was issued free and what was adjusted, with the balance after it and
 * who recorded it. The Inventory Report's Stock Movement tab is the
 * per-product summary of the same entries.
 *
 * @phpstan-type MovementEntry array{id: int, created_at: string|null, product_id: int, product_name: string, variant_label: string|null, item_code: string|null, group: string, type_label: string, quantity: int, balance_after: int, reference: string|null, buyer: string|null, reason_label: string|null, details: string|null, note: string|null, recorded_by: string|null}
 */
final class StockMovementLog
{
    public const PER_PAGE = 20;

    /**
     * The four kinds of entry, each with the stock entry types it covers.
     *
     * @var array<string, list<StockMovementType>>
     */
    public const GROUPS = [
        'received' => [StockMovementType::Delivery],
        'sold' => [StockMovementType::Sale, StockMovementType::OrderCancelled, StockMovementType::ReleaseUndone, StockMovementType::ConvertedToHeld],
        'free' => [StockMovementType::FreePromo],
        'adjusted' => [StockMovementType::Correction],
    ];

    /**
     * The day of the first stock entry, where All Time starts; null when
     * there is none yet.
     */
    public static function firstDay(): ?CarbonImmutable
    {
        $first = StockMovement::query()->min('created_at');

        return $first === null ? null : CarbonImmutable::parse($first)->startOfDay();
    }

    /**
     * @return array{rows: LengthAwarePaginator<int, MovementEntry>, counts: array<string, array{entries: int, pieces: int, added: int, removed: int}>}
     */
    public static function page(CarbonImmutable $from, CarbonImmutable $to, ?string $group, ?string $search, ?int $perPage = null): array
    {
        $inPeriod = fn (): Builder => StockMovement::query()
            ->whereBetween('stock_movements.created_at', [$from, $to])
            ->when($search, fn (Builder $query, string $text) => $query->where(fn (Builder $matches) => $matches
                ->whereLike('note', "%{$text}%")
                ->orWhereLike('recipient_name', "%{$text}%")
                ->orWhereHas('variant', fn (Builder $variants) => $variants
                    ->whereLike('estore_item_code', "%{$text}%")
                    ->orWhereHas('product', fn (Builder $products) => $products->whereLike('name', "%{$text}%")))));

        $counts = [];

        foreach (self::GROUPS as $name => $types) {
            $totals = $inPeriod()->whereIn('type', $types)->toBase()
                ->selectRaw('count(*) as entries, coalesce(sum(quantity), 0) as pieces')
                ->selectRaw('coalesce(sum(case when quantity > 0 then quantity else 0 end), 0) as added')
                ->selectRaw('coalesce(sum(case when quantity < 0 then -quantity else 0 end), 0) as removed')
                ->first();
            $counts[$name] = [
                'entries' => (int) ($totals->entries ?? 0),
                'pieces' => abs((int) ($totals->pieces ?? 0)),
                // Adjustments both add and take out pieces: shown apart (1 Dec 2026).
                'added' => (int) ($totals->added ?? 0),
                'removed' => (int) ($totals->removed ?? 0),
            ];
        }

        $rows = $inPeriod()
            ->when($group !== null, fn (Builder $query) => $query->whereIn('type', self::GROUPS[$group]))
            ->with(['variant.product', 'recorder', 'orderItem.order.student', 'deliveryItem.delivery'])
            ->latest('stock_movements.created_at')
            ->latest('stock_movements.id')
            ->paginate($perPage ?? self::PER_PAGE)
            ->withQueryString()
            ->through(self::row(...));

        return ['rows' => $rows, 'counts' => $counts];
    }

    /**
     * @return MovementEntry
     */
    public static function row(StockMovement $entry): array
    {
        $variant = $entry->variant;

        return [
            'id' => $entry->id,
            'created_at' => $entry->created_at?->toIso8601String(),
            'product_id' => $variant->product_id,
            'product_name' => $variant->product->name,
            'variant_label' => $variant->choices === [] ? null : $variant->label(),
            'item_code' => $variant->estore_item_code,
            'group' => self::groupOf($entry->type),
            'type_label' => self::label($entry->type),
            'quantity' => $entry->quantity,
            'balance_after' => $entry->balance_after,
            'reference' => self::reference($entry),
            // The buyer of a sale (or of the cancelled order).
            'buyer' => $entry->orderItem?->order?->student?->name,
            // An adjustment's reason (Recount, Lost…), and what was typed or who got a free piece.
            'reason_label' => $entry->reason?->label(),
            'details' => $entry->recipient_name !== null ? "Issued to {$entry->recipient_name}" : $entry->note,
            'note' => $entry->reason?->label() !== null
                ? $entry->reason->label().($entry->note ? ": {$entry->note}" : '')
                : ($entry->recipient_name !== null ? "Issued to {$entry->recipient_name}" : $entry->note),
            'recorded_by' => $entry->recorder?->name,
        ];
    }

    /**
     * The entry's name on this page.
     */
    public static function label(StockMovementType $type): string
    {
        return match ($type) {
            StockMovementType::Delivery => 'Received',
            StockMovementType::Sale => 'Sale',
            StockMovementType::OrderCancelled => 'Order Cancelled',
            StockMovementType::ReleaseUndone => 'Release Undone',
            StockMovementType::ConvertedToHeld => 'Reserved for Order',
            StockMovementType::FreePromo => 'Issued Free',
            StockMovementType::Correction => 'Adjustment',
        };
    }

    private static function groupOf(StockMovementType $type): string
    {
        foreach (self::GROUPS as $name => $types) {
            if (in_array($type, $types, true)) {
                return $name;
            }
        }

        return 'sold';
    }

    /**
     * What the entry came from: the order (PW-0042), or the Head Office
     * papers of the delivery (SI # / DR #).
     */
    private static function reference(StockMovement $entry): ?string
    {
        if ($entry->orderItem?->order?->number !== null) {
            return $entry->orderItem->order->number;
        }

        $delivery = $entry->deliveryItem?->delivery;

        if ($delivery === null) {
            return null;
        }

        $papers = array_filter([
            $delivery->sales_invoice_number ? "SI # {$delivery->sales_invoice_number}" : null,
            $delivery->delivery_receipt_number ? "DR # {$delivery->delivery_receipt_number}" : null,
        ]);

        return $papers === [] ? null : implode(' · ', $papers);
    }
}
