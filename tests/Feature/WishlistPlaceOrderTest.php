<?php

use App\Enums\ProductStatus;
use App\Models\CartItem;
use App\Models\Order;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\StockMovement;
use App\Models\User;
use App\Models\WishlistItem;
use Carbon\CarbonImmutable;

beforeEach(function () {
    $this->travelTo(CarbonImmutable::parse('2026-12-10 10:00', 'Asia/Manila'));
    $this->student = User::factory()->student()->create(['name' => 'Juan Dela Cruz', 'section' => 'BSIT 1-A']);
    // STI Shirt at ₱350: S has 6 left, M has 2.
    $this->shirt = Product::factory()->create(['name' => 'STI Shirt', 'price_centavos' => 35000, 'status' => ProductStatus::Available, 'low_stock_alert_at' => 0]);
    $this->small = ProductVariant::factory()->for($this->shirt)->create(['combination' => 'Size: S', 'choices' => [['option' => 'Size', 'choice' => 'S']], 'stock_on_hand' => 6, 'position' => 0]);
    $this->medium = ProductVariant::factory()->for($this->shirt)->create(['combination' => 'Size: M', 'choices' => [['option' => 'Size', 'choice' => 'M']], 'stock_on_hand' => 2, 'position' => 1]);
    StockMovement::factory()->for($this->small, 'variant')->create();
    StockMovement::factory()->for($this->medium, 'variant')->create();
    $this->item = WishlistItem::factory()->for($this->student, 'buyer')->create(['product_id' => $this->shirt->id, 'product_variant_id' => null]);
});

test('the ticked wishlist items are ordered at once, the cart stays and the items leave the wishlist', function () {
    $inCart = CartItem::factory()->for($this->student, 'student')->create(['product_variant_id' => $this->small->id, 'quantity' => 1, 'selected' => true]);

    $response = $this->actingAs($this->student)->post(route('wishlist.place-order'), ['items' => [
        ['wishlist_item_id' => $this->item->id, 'product_variant_id' => $this->small->id, 'quantity' => '2'],
    ]]);

    $order = Order::query()->sole();
    $response->assertRedirect(route('my-orders.slip', $order))
        ->assertInertiaFlash('toast.message', "Order {$order->number} has been placed. Pay at the cashier with its issuance slip, then claim your items at the PROWARE office. First to pay, first served.");

    expect($order->items()->sole()->only(['product_variant_id', 'quantity', 'line_total_centavos']))->toBe(['product_variant_id' => $this->small->id, 'quantity' => 2, 'line_total_centavos' => 70000])
        ->and($order->student_section)->toBe('BSIT 1-A')
        ->and($inCart->fresh())->not->toBeNull()
        ->and(WishlistItem::count())->toBe(0);
});

test('nothing is ordered when a ticked item cannot be, and the reason fits the wishlist', function () {
    $send = fn (array $item) => $this->actingAs($this->student)->post(route('wishlist.place-order'), ['items' => [
        ['wishlist_item_id' => $this->item->id, 'product_variant_id' => $this->medium->id, 'quantity' => '1', ...$item],
    ]]);

    $send(['quantity' => '3'])->assertSessionHasErrors(['cart' => 'Only 2 pcs of STI Shirt (M) are left. Lower the quantity.']);
    $send(['product_variant_id' => null])->assertSessionHasErrors(['items.0.product_variant_id' => 'Choose the size and color first.']);
    $this->medium->forceFill(['stock_on_hand' => 0])->save();
    $send([])->assertSessionHasErrors(['cart' => 'STI Shirt (M) is out of stock. Untick it to order the rest.']);

    expect(Order::count())->toBe(0)->and(WishlistItem::count())->toBe(1);
});
