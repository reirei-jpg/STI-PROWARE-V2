<?php

use App\Enums\ProductStatus;
use App\Models\CartItem;
use App\Models\Product;
use App\Models\ProductPack;
use App\Models\ProductPhoto;
use App\Models\ProductVariant;
use App\Models\StockMovement;
use App\Models\User;
use Carbon\CarbonImmutable;
use Inertia\Testing\AssertableInertia as Assert;

beforeEach(function () {
    $this->travelTo(CarbonImmutable::parse('2026-12-09 10:00', 'Asia/Manila'));
    $this->student = User::factory()->student()->create(['name' => 'Juan Dela Cruz']);
    // STI Classic Tee at ₱320: Black has 4 left, White 10, Red none.
    $this->tee = Product::factory()->create(['name' => 'STI Classic Tee', 'price_centavos' => 32000, 'status' => ProductStatus::Available, 'low_stock_alert_at' => 0]);
    $variant = fn (string $color, int $stock, int $position) => ProductVariant::factory()->for($this->tee)->create(['combination' => "Color: {$color}", 'choices' => [['option' => 'Color', 'choice' => $color]], 'stock_on_hand' => $stock, 'position' => $position]);
    $this->black = $variant('Black', 4, 0);
    $this->white = $variant('White', 10, 1);
    $this->red = $variant('Red', 0, 2);
    foreach ([$this->black, $this->white, $this->red] as $each) {
        StockMovement::factory()->for($each, 'variant')->create();
    }
    $this->line = CartItem::factory()->for($this->student, 'student')->create(['product_variant_id' => $this->black->id, 'quantity' => 3, 'selected' => false]);
});

test('a cart line changes to another color, keeping its quantity and tick', function () {
    $this->actingAs($this->student)->from(route('cart.index'))
        ->patch(route('cart.change-choice', $this->line), ['product_variant_id' => $this->white->id])
        ->assertRedirect(route('cart.index'))
        ->assertInertiaFlash('toast.message', 'STI Classic Tee (Black) has been changed to White.');

    expect($this->student->cartItems()->get(['product_variant_id', 'quantity', 'selected'])->toArray())
        ->toBe([['product_variant_id' => $this->white->id, 'quantity' => 3, 'selected' => false]]);
});

test('changing to a color already in the cart makes them one line', function () {
    CartItem::factory()->for($this->student, 'student')->create(['product_variant_id' => $this->white->id, 'quantity' => 2]);

    $this->actingAs($this->student)->patch(route('cart.change-choice', $this->line), ['product_variant_id' => $this->white->id])->assertSessionHasNoErrors();

    expect($this->student->cartItems()->pluck('quantity', 'product_variant_id')->all())->toBe([$this->white->id => 5]);
});

test('a change that cannot be had is refused and the line stays as it was', function () {
    $other = ProductVariant::factory()->for(Product::factory()->create(['status' => ProductStatus::Available]))->create();
    $send = fn (array $data) => $this->actingAs($this->student)->patch(route('cart.change-choice', $this->line), $data);

    $send(['product_variant_id' => $this->red->id])->assertSessionHasErrors(['quantity' => 'STI Classic Tee (Red) is out of stock.']);
    $send(['product_variant_id' => $other->id])->assertSessionHasErrors(['product_variant_id' => 'Choose one of the sizes or colors of STI Classic Tee.']);
    $send([])->assertSessionHasErrors(['product_variant_id' => 'Choose the size or color first.']);
    $this->line->update(['quantity' => 11]);
    $send(['product_variant_id' => $this->white->id])->assertSessionHasErrors(['quantity' => 'You can have at most 10 pcs of STI Classic Tee (White) in your cart (only 10 pcs left).']);

    expect($this->line->fresh()->product_variant_id)->toBe($this->black->id);
});

test('a line can change from pieces to a pack', function () {
    $box = ProductPack::factory()->for($this->tee)->soldToStudents(300000)->create(['name' => 'Box', 'pieces' => 3]);

    $this->actingAs($this->student)->patch(route('cart.change-choice', $this->line), ['product_variant_id' => $this->white->id, 'product_pack_id' => $box->id])
        ->assertInertiaFlash('toast.message', 'STI Classic Tee has been changed from Black · By the piece to White · Box of 3.');

    expect($this->line->student->cartItems()->sole()->only(['product_variant_id', 'product_pack_id', 'quantity']))
        ->toBe(['product_variant_id' => $this->white->id, 'product_pack_id' => $box->id, 'quantity' => 3]);
});

test('another student\'s line and uniform sets cannot be changed here', function () {
    $theirs = CartItem::factory()->create(['product_variant_id' => $this->black->id]);
    $this->actingAs($this->student)->patch(route('cart.change-choice', $theirs), ['product_variant_id' => $this->white->id])->assertNotFound();

    $this->line->forceFill(['set_key' => 'set-1'])->save();
    $this->patch(route('cart.change-choice', $this->line), ['product_variant_id' => $this->white->id])
        ->assertSessionHasErrors(['product_variant_id' => 'The sizes of a uniform set cannot be changed here. Remove the set and add it again.']);
});

test('the ticked lines are removed together, never another student\'s', function () {
    $mine = CartItem::factory()->for($this->student, 'student')->create(['product_variant_id' => $this->white->id]);
    $theirs = CartItem::factory()->create(['product_variant_id' => $this->white->id]);

    $this->actingAs($this->student)->delete(route('cart.destroy-many'), ['cart_item_ids' => [$this->line->id, $mine->id, $theirs->id]])
        ->assertInertiaFlash('toast.message', '2 items have been removed from your cart.');
    expect(CartItem::pluck('id')->all())->toBe([$theirs->id]);

    $this->delete(route('cart.destroy-many'), ['cart_item_ids' => [$theirs->id]])->assertInertiaFlash('toast.message', 'These items are no longer in your cart.');
    $this->delete(route('cart.destroy-many'), ['cart_item_ids' => []])->assertSessionHasErrors(['cart_item_ids' => 'Select at least one item.']);
});

test('the cart says the price before the sale, what is saved, and which lines can change', function () {
    $this->tee->update(['status' => ProductStatus::OnSale, 'sale_price_centavos' => 25600]);
    $this->line->update(['selected' => true]);

    $this->actingAs($this->student)->get(route('cart.index'))->assertInertia(fn (Assert $page) => $page
        ->where('lines.0.unit_price_centavos', 25600)
        ->where('lines.0.normal_unit_price_centavos', 32000)
        ->where('lines.0.can_change_choice', true)
        ->where('saved_centavos', 3 * 6400));
});

test('a cart line shows the photo of its color', function () {
    ProductPhoto::factory()->for($this->tee)->create(['label' => 'Black', 'position' => 1, 'path' => 'products/black.jpg']);
    ProductPhoto::factory()->for($this->tee)->create(['label' => 'White', 'position' => 0, 'path' => 'products/white.jpg']);

    $this->actingAs($this->student)->get(route('cart.index'))->assertInertia(fn (Assert $page) => $page
        ->where('lines.0.photo_url', fn (string $url): bool => str_ends_with($url, 'products/black.jpg')));
});
