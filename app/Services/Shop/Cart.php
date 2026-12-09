<?php

namespace App\Services\Shop;

use App\Enums\UniformSetFor;
use App\Models\CartItem;
use App\Models\ProductPack;
use App\Models\ProductVariant;
use App\Models\UniformSet;
use App\Models\User;
use App\Services\Stock\Units;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * A student's cart: adding the same size or color by the same piece or pack
 * again adds to its quantity, and the pieces in the cart for a size or color
 * can never be more than its stock, nor the product's Most per buyer
 * (ProductBuyerLimit). Stock is only taken when the order is placed.
 *
 * A uniform set is two lines (its top and its bottom) with one set key:
 * they always have the same quantity and tick, and are removed together.
 * Adding the same set with the same sizes again adds to its quantity.
 */
final class Cart
{
    /** What to do after adding to the cart, said after "…added to your cart." */
    private const ADDED_NEXT_STEP = ' Open the cart to place the order.';

    public function add(User $student, ProductVariant $variant, ?ProductPack $pack, int $quantity): CartItem
    {
        $line = $student->cartItems()
            ->where('product_variant_id', $variant->id)
            ->where('product_pack_id', $pack?->id)
            ->whereNull('set_key')
            ->first();

        $newQuantity = ($line->quantity ?? 0) + $quantity;
        $this->ensureWithinLimit($student, $variant, $pack, $newQuantity, $line);
        $this->ensureInStock($student, $variant, $pack, $newQuantity, $line);
        ProductBuyerLimit::ensure($student, $variant->product, $newQuantity * ($pack->pieces ?? 1), 'quantity', $line === null ? [] : [$line->id]);

        if ($line === null) {
            return $student->cartItems()->create([
                'product_variant_id' => $variant->id,
                'product_pack_id' => $pack?->id,
                'quantity' => $newQuantity,
            ]);
        }

        // Adding it again means they want it: tick it for the next order.
        $line->update(['quantity' => $newQuantity, 'selected' => true]);

        return $line;
    }

    /**
     * Add a uniform set: its top and its bottom, each by the piece.
     *
     * @return string the set key of its two lines
     */
    public function addSet(User $student, UniformSet $set, UniformSetFor $for, ProductVariant $top, ProductVariant $bottom, int $quantity): string
    {
        return DB::transaction(function () use ($student, $set, $for, $top, $bottom, $quantity): string {
            $existing = $student->cartItems()
                ->where('uniform_set_id', $set->id)
                ->where('set_for', $for)
                ->where('product_variant_id', $top->id)
                ->whereIn('set_key', $student->cartItems()->where('product_variant_id', $bottom->id)->whereNotNull('set_key')->select('set_key'))
                ->first();
            $lines = $existing === null ? collect() : $student->cartItems()->where('set_key', $existing->set_key)->get();
            $newQuantity = ($existing->quantity ?? 0) + $quantity;

            $this->ensureSetLimit($student, $newQuantity);
            $this->ensureInStock($student, $top, null, $newQuantity, $lines->firstWhere('product_variant_id', $top->id));
            $this->ensureInStock($student, $bottom, null, $newQuantity, $lines->firstWhere('product_variant_id', $bottom->id));

            if ($existing !== null) {
                $student->cartItems()->where('set_key', $existing->set_key)->update(['quantity' => $newQuantity, 'selected' => true]);

                return (string) $existing->set_key;
            }

            $key = (string) Str::uuid();

            foreach ([$top, $bottom] as $variant) {
                $student->cartItems()->create([
                    'product_variant_id' => $variant->id,
                    'uniform_set_id' => $set->id,
                    'set_key' => $key,
                    'set_for' => $for,
                    'quantity' => $newQuantity,
                ]);
            }

            return $key;
        });
    }

    /**
     * "1 BSIT Uniform Set (For Boys: BSIT Polo M, BSIT Pants L) has been added to your cart."
     */
    public static function addedSetMessage(UniformSet $set, UniformSetFor $for, ProductVariant $top, ProductVariant $bottom, int $quantity): string
    {
        $sets = $quantity === 1 ? '1 '.$set->displayName() : "{$quantity} × {$set->displayName()}";

        return "{$sets} ({$for->label()}: {$top->displayName()}, {$bottom->displayName()}) ".($quantity === 1 ? 'has' : 'have').' been added to your cart.'.self::ADDED_NEXT_STEP;
    }

    /**
     * Undo after Remove: the line that was put back is ticked, or not, as it
     * was before it was removed (adding it ticks it).
     */
    public function keepTickAfterUndo(User $student, ProductVariant $variant, ?ProductPack $pack, bool $selected): void
    {
        $student->cartItems()
            ->where('product_variant_id', $variant->id)
            ->where('product_pack_id', $pack?->id)
            ->whereNull('set_key')
            ->update(['selected' => $selected]);
    }

    /**
     * Undo after Remove, for a uniform set: both its lines, as before.
     */
    public function keepSetTickAfterUndo(User $student, string $setKey, bool $selected): void
    {
        $student->cartItems()->where('set_key', $setKey)->update(['selected' => $selected]);
    }

    /**
     * "2 pcs of STI Lanyard are back in your cart."
     */
    public static function backInCartMessage(ProductVariant $variant, ?ProductPack $pack, int $quantity): string
    {
        return Units::count($quantity, $pack->name ?? 'Piece')." of {$variant->displayName()} ".($quantity === 1 ? 'is' : 'are').' back in your cart.';
    }

    /**
     * "1 BSIT Uniform Set (For Boys: BSIT Polo (M), BSIT Pants (L)) is back in your cart."
     */
    public static function setBackInCartMessage(UniformSet $set, UniformSetFor $for, ProductVariant $top, ProductVariant $bottom, int $quantity): string
    {
        $sets = $quantity === 1 ? '1 '.$set->displayName() : "{$quantity} × {$set->displayName()}";

        return "{$sets} ({$for->label()}: {$top->displayName()}, {$bottom->displayName()}) ".($quantity === 1 ? 'is' : 'are').' back in your cart.';
    }

    /**
     * Tick or untick some of the student's own lines for the next Place
     * Order (one line, or "Select all"); a set's two lines go together.
     * Other students' lines are never touched.
     *
     * @param  list<int>  $cartItemIds
     */
    public function select(User $student, array $cartItemIds, bool $selected): void
    {
        $setKeys = $student->cartItems()->whereKey($cartItemIds)->whereNotNull('set_key')->pluck('set_key');

        $student->cartItems()
            ->where(fn (Builder $lines) => $lines->whereKey($cartItemIds)->orWhereIn('set_key', $setKeys))
            ->update(['selected' => $selected]);
    }

    /**
     * Change a line's size or color, or piece or pack, in the cart (9 Dec
     * 2026, the cart page's choice box): the same quantity and tick, checked
     * like Add to Cart. When the cart already has the new choice, the two
     * become one line. A uniform set is not changed here.
     *
     * @throws ValidationException when it cannot be had in that choice
     */
    public function changeChoice(CartItem $line, ProductVariant $variant, ?ProductPack $pack): CartItem
    {
        if ($line->product_variant_id === $variant->id && $line->product_pack_id === $pack?->id) {
            return $line;
        }

        return DB::transaction(function () use ($line, $variant, $pack): CartItem {
            $student = $line->student;
            $selected = $line->selected;
            $line->delete();

            $changed = $this->add($student, $variant, $pack, $line->quantity);
            $changed->update(['selected' => $selected || $changed->wasRecentlyCreated === false]);

            return $changed;
        });
    }

    /**
     * "STI Classic Tee (Black / M) has been changed to White / L.", or with a
     * pack, "STI Ballpen has been changed from Box of 12 to By the piece."
     */
    public static function changedChoiceMessage(ProductVariant $from, ?ProductPack $fromPack, ProductVariant $to, ?ProductPack $toPack): string
    {
        // The piece or pack is named only when one of them is a pack.
        $withUnit = $fromPack !== null || $toPack !== null;
        $choice = fn (ProductVariant $variant, ?ProductPack $pack): string => implode(' · ', array_filter([
            $variant->choices === [] ? null : $variant->label(),
            ! $withUnit ? null : ($pack === null ? 'By the piece' : "{$pack->name} of {$pack->pieces}"),
        ]));

        // A pack named: "STI Ballpen has been changed from Box of 12 to By the piece."
        return $withUnit
            ? "{$from->product->name} has been changed from {$choice($from, $fromPack)} to {$choice($to, $toPack)}."
            : "{$from->displayName()} has been changed to {$choice($to, $toPack)}.";
    }

    /**
     * Take the ticked lines out of the cart together (a set's two lines go
     * together). Other students' lines are never touched.
     *
     * @param  list<int>  $cartItemIds
     * @return int how many items (a set counts once) were removed
     */
    public function removeMany(User $student, array $cartItemIds): int
    {
        $lines = $student->cartItems()->whereKey($cartItemIds)->get();

        if ($lines->isEmpty()) {
            throw ValidationException::withMessages(['cart' => 'These items are no longer in your cart.']);
        }

        $setKeys = $lines->pluck('set_key')->filter()->unique();
        $student->cartItems()
            ->where(fn (Builder $query) => $query->whereKey($lines->modelKeys())->orWhereIn('set_key', $setKeys))
            ->delete();

        return $lines->whereNull('set_key')->count() + $setKeys->count();
    }

    /**
     * Take a line out of the cart; for a set, both its lines.
     */
    public function remove(CartItem $line): void
    {
        if ($line->set_key === null) {
            $line->delete();

            return;
        }

        $line->student->cartItems()->where('set_key', $line->set_key)->delete();
    }

    /**
     * "Added 2 Boxes of STI Ballpen to your cart." (website and phone app).
     */
    public static function addedMessage(ProductVariant $variant, ?ProductPack $pack, int $quantity): string
    {
        return Units::count($quantity, $pack->name ?? 'Piece')." of {$variant->displayName()} ".($quantity === 1 ? 'has' : 'have').' been added to your cart.'.self::ADDED_NEXT_STEP;
    }

    /**
     * Add several lines at once (Add to Cart with more than one size): all
     * of them, or none when one cannot be added. The problem is reported on
     * that line's field, given by $fieldFor(index, 'quantity').
     *
     * @param  list<array{variant: ProductVariant, pack: ProductPack|null, quantity: int}>  $lines
     * @param  callable(int, string): string  $fieldFor
     */
    public function addMany(User $student, array $lines, callable $fieldFor): void
    {
        DB::transaction(function () use ($student, $lines, $fieldFor): void {
            foreach ($lines as $index => $line) {
                try {
                    $this->add($student, $line['variant'], $line['pack'], $line['quantity']);
                } catch (ValidationException $exception) {
                    throw ValidationException::withMessages([
                        $fieldFor($index, 'quantity') => $exception->validator->errors()->first(),
                    ]);
                }
            }
        });
    }

    /**
     * One line: "2 pcs of BSIT Polo (M) have been added to your cart."
     * Several: "2 pcs of BSIT Polo (S) and 1 pc of BSIT Polo (M) have been added to your cart."
     *
     * @param  list<array{variant: ProductVariant, pack: ProductPack|null, quantity: int}>  $lines
     */
    public static function addedManyMessage(array $lines): string
    {
        if (count($lines) === 1) {
            return self::addedMessage($lines[0]['variant'], $lines[0]['pack'], $lines[0]['quantity']);
        }

        $parts = array_map(
            fn (array $line): string => Units::count($line['quantity'], $line['pack']->name ?? 'Piece')." of {$line['variant']->displayName()}",
            $lines,
        );
        $last = array_pop($parts);

        return implode(', ', $parts)." and {$last} have been added to your cart.".self::ADDED_NEXT_STEP;
    }

    /**
     * Change how many; for a set, both its lines (each must have the stock).
     */
    public function changeQuantity(CartItem $line, int $quantity): void
    {
        if ($line->set_key === null) {
            $this->ensureWithinLimit($line->student, $line->variant, $line->pack, $quantity, $line);
            $this->ensureInStock($line->student, $line->variant, $line->pack, $quantity, $line);
            ProductBuyerLimit::ensure($line->student, $line->variant->product, $quantity * ($line->pack->pieces ?? 1), 'quantity', [$line->id]);

            $line->update(['quantity' => $quantity]);

            return;
        }

        $this->ensureSetLimit($line->student, $quantity);

        $lines = $line->student->cartItems()->with(['variant.product', 'pack'])->where('set_key', $line->set_key)->get();

        foreach ($lines as $setLine) {
            $this->ensureInStock($line->student, $setLine->variant, null, $quantity, $setLine);
        }

        $line->student->cartItems()->where('set_key', $line->set_key)->update(['quantity' => $quantity]);
    }

    /**
     * The most of this piece or pack the student can have in the cart: what
     * is free to sell (not held for orders), less the pieces their other cart
     * lines of the same size or color take.
     */
    public function mostAllowed(User $student, ProductVariant $variant, ?ProductPack $pack, ?CartItem $except = null): int
    {
        return self::mostOf($variant->freeToSell(), $this->piecesInOtherLines($student, $variant, $except), $pack->pieces ?? 1);
    }

    /**
     * How many units fit in the pieces the other cart lines leave free.
     */
    public static function mostOf(int $freeToSell, int $piecesInOtherLines, int $piecesPerUnit): int
    {
        return intdiv(max(0, $freeToSell - $piecesInOtherLines), $piecesPerUnit);
    }

    /**
     * A uniform set line holds at most the buyer's limit of sets.
     */
    private function ensureSetLimit(User $student, int $quantity): void
    {
        $limit = BuyerLimit::for($student);

        if ($quantity > $limit) {
            throw ValidationException::withMessages(['quantity' => BuyerLimit::message($limit)]);
        }
    }

    /**
     * A line holds at most the buyer's limit. When the stock is the lower
     * of the two, the stock check says how many are left instead.
     */
    private function ensureWithinLimit(User $student, ProductVariant $variant, ?ProductPack $pack, int $quantity, ?CartItem $line): void
    {
        $limit = BuyerLimit::for($student);

        if ($quantity > $limit && $limit < $this->mostAllowed($student, $variant, $pack, $line)) {
            throw ValidationException::withMessages(['quantity' => BuyerLimit::message($limit)]);
        }
    }

    private function ensureInStock(User $student, ProductVariant $variant, ?ProductPack $pack, int $quantity, ?CartItem $line): void
    {
        $most = $this->mostAllowed($student, $variant, $pack, $line);

        if ($quantity <= $most) {
            return;
        }

        $unit = $pack->name ?? 'Piece';
        $piecesPerUnit = $pack->pieces ?? 1;
        $inOtherLines = $this->piecesInOtherLines($student, $variant, $line);

        $message = match (true) {
            $variant->freeToSell() === 0 => "{$variant->displayName()} is out of stock.",
            $most === 0 && $inOtherLines > 0 => "Your cart already has {$this->pieces($inOtherLines)} of {$variant->displayName()}, and only {$this->pieces($variant->freeToSell())} are left.",
            $most === 0 => "Only {$this->pieces($variant->freeToSell())} of {$variant->displayName()} are left, not enough for 1 {$unit} ({$this->pieces($piecesPerUnit)}).",
            default => "You can have at most {$this->units($most, $unit, $piecesPerUnit)} of {$variant->displayName()} in your cart (only {$this->pieces($variant->freeToSell())} left).",
        };

        throw ValidationException::withMessages(['quantity' => $message]);
    }

    private function piecesInOtherLines(User $student, ProductVariant $variant, ?CartItem $except): int
    {
        return (int) $student->cartItems()
            ->with('pack')
            ->where('product_variant_id', $variant->id)
            ->when($except, fn (Builder $lines, CartItem $line) => $lines->whereKeyNot($line->id))
            ->get()
            ->sum(fn (CartItem $other): int => $other->pieces());
    }

    private function pieces(int $pieces): string
    {
        return Units::count($pieces, 'Piece');
    }

    private function units(int $quantity, string $unit, int $piecesPerUnit): string
    {
        return $piecesPerUnit === 1 ? Units::count($quantity, 'Piece') : Units::count($quantity, $unit)." ({$this->pieces($quantity * $piecesPerUnit)})";
    }
}
