<?php

use App\Enums\OrderStatus;
use App\Enums\PreorderStatus;
use App\Enums\ProductStatus;
use App\Enums\StockMovementType;
use App\Models\CartItem;
use App\Models\Order;
use App\Models\Preorder;
use App\Models\Product;
use App\Models\ProductPack;
use App\Models\ProductVariant;
use App\Models\StockMovement;
use App\Models\User;
use App\Notifications\OrderPlaced;
use App\Notifications\OrderReleased;
use App\Notifications\PreorderReady;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Notification;
use Inertia\Testing\AssertableInertia as Assert;
use Laravel\Sanctum\Sanctum;

beforeEach(function () {
    $this->travelTo(CarbonImmutable::parse('2026-10-03 10:00', 'Asia/Manila'));
    $this->student = User::factory()->student()->create(['name' => 'Juan Dela Cruz', 'email' => 'delacruz.123456@sti.edu.ph']);
    $this->specialist = User::factory()->specialist()->create(['name' => 'Carlo Mendoza']);
});

/**
 * An Available ballpen at ₱15 a piece, also sold by the Box of 12 for ₱150,
 * with $stock pieces.
 *
 * @return array{0: Product, 1: ProductVariant, 2: ProductPack}
 */
function ballpen(int $stock = 30, ProductStatus $status = ProductStatus::Available): array
{
    $product = Product::factory()->create(['name' => 'STI Ballpen', 'price_centavos' => 1500, 'status' => $status, 'low_stock_alert_at' => 0]);
    $variant = ProductVariant::factory()->for($product)->create(['stock_on_hand' => $stock]);
    $box = ProductPack::factory()->for($product)->soldToStudents(15000)->create(['name' => 'Box', 'pieces' => 12]);

    return [$product, $variant, $box];
}

/**
 * Juan's order of $pieces ballpens, placed through the cart.
 */
function placedOrder(ProductVariant $variant, int $pieces = 2): Order
{
    test()->actingAs(test()->student);
    CartItem::factory()->for(test()->student, 'student')->for($variant, 'variant')->create(['quantity' => $pieces]);
    test()->post(route('my-orders.store'))->assertSessionHasNoErrors();

    return Order::query()->latest('id')->firstOrFail();
}

test('adding the same item again adds to its quantity in the cart', function () {
    [$product, $variant, $box] = ballpen();
    $this->actingAs($this->student);

    $this->post(route('cart.store', $product), ['product_variant_id' => $variant->id, 'quantity' => '2'])
        ->assertSessionHasNoErrors()
        ->assertInertiaFlash('toast.message', '2 pcs of STI Ballpen have been added to your cart. Open the cart to place the order.');
    $this->post(route('cart.store', $product), ['product_variant_id' => $variant->id, 'quantity' => '3']);
    $this->post(route('cart.store', $product), ['product_variant_id' => $variant->id, 'product_pack_id' => $box->id, 'quantity' => '1'])
        ->assertInertiaFlash('toast.message', '1 Box of STI Ballpen has been added to your cart. Open the cart to place the order.');

    expect($this->student->cartItems()->orderBy('id')->get(['product_pack_id', 'quantity'])->toArray())
        ->toBe([['product_pack_id' => null, 'quantity' => 5], ['product_pack_id' => $box->id, 'quantity' => 1]]);

    $this->get('/')->assertInertia(fn (Assert $page) => $page->where('cart_count', 2));
});

test('the cart refuses more than the stock, counting what is already in it', function () {
    [$product, $variant, $box] = ballpen(stock: 15);
    $this->actingAs($this->student);

    $this->post(route('cart.store', $product), ['product_variant_id' => $variant->id, 'product_pack_id' => $box->id, 'quantity' => '2'])
        ->assertSessionHasErrors(['quantity' => 'You can have at most 1 Box (12 pcs) of STI Ballpen in your cart (only 15 pcs left).']);

    $this->post(route('cart.store', $product), ['product_variant_id' => $variant->id, 'product_pack_id' => $box->id, 'quantity' => '1'])
        ->assertSessionHasNoErrors();

    // A box (12 pcs) is already in the cart, so only 3 pieces can be added.
    $this->post(route('cart.store', $product), ['product_variant_id' => $variant->id, 'quantity' => '4'])
        ->assertSessionHasErrors(['quantity' => 'You can have at most 3 pcs of STI Ballpen in your cart (only 15 pcs left).']);

    $this->patch(route('cart.update', $this->student->cartItems()->sole()), ['quantity' => '2'])
        ->assertSessionHasErrors(['quantity' => 'You can have at most 1 Box (12 pcs) of STI Ballpen in your cart (only 15 pcs left).']);

    expect($this->student->cartItems()->sole()->quantity)->toBe(1);
});

test('an impossible quantity says how many are left', function (string $quantity) {
    [$product, $variant] = ballpen(stock: 5);
    $this->actingAs($this->student);

    $this->post(route('cart.store', $product), ['product_variant_id' => $variant->id, 'quantity' => $quantity])
        ->assertSessionHasErrors(['quantity' => 'You can have at most 5 pcs of STI Ballpen in your cart (only 5 pcs left).']);

    $this->post(route('cart.store', $product), ['product_variant_id' => $variant->id, 'quantity' => '1']);
    $this->patch(route('cart.update', $this->student->cartItems()->sole()), ['quantity' => $quantity])
        ->assertSessionHasErrors(['quantity' => 'You can have at most 5 pcs of STI Ballpen in your cart (only 5 pcs left).']);

    expect($this->student->cartItems()->sole()->quantity)->toBe(1);
})->with([
    'just above the stock' => ['6'],
    'well above the stock' => ['100'],
    'a very long number' => ['2321312312313'],
    'longer than a number can be' => ['23213123123132132132132132131'],
]);

test('a buyer allowed more can add as many as are in stock, even more than 99', function () {
    [$product, $variant] = ballpen(stock: 250);
    $this->student->forceFill(['most_per_item' => 500])->save();
    $this->actingAs($this->student);

    $this->post(route('cart.store', $product), ['product_variant_id' => $variant->id, 'quantity' => '251'])
        ->assertSessionHasErrors(['quantity' => 'You can have at most 250 pcs of STI Ballpen in your cart (only 250 pcs left).']);
    $this->post(route('cart.store', $product), ['product_variant_id' => $variant->id, 'quantity' => '150'])->assertSessionHasNoErrors();
    $this->patch(route('cart.update', $this->student->cartItems()->sole()), ['quantity' => '250'])->assertSessionHasNoErrors();

    expect($this->student->cartItems()->sole()->quantity)->toBe(250);
});

test('only items students can buy now go in the cart', function (ProductStatus $status) {
    [$product, $variant] = ballpen(status: $status);

    $this->actingAs($this->student)
        ->post(route('cart.store', $product), ['product_variant_id' => $variant->id, 'quantity' => '1'])
        ->assertSessionHasErrors(['quantity' => 'STI Ballpen cannot be bought right now.']);

    expect(CartItem::count())->toBe(0);
})->with([ProductStatus::Draft, ProductStatus::Preorder]);

test('a product sold only by the pack needs a pack, and only packs sold to students', function () {
    [$product, $variant] = ballpen();
    $product->update(['sold_by_piece' => false, 'price_centavos' => null]);
    $headOfficeCase = ProductPack::factory()->for($product)->create(['name' => 'Case', 'pieces' => 100]);
    $this->actingAs($this->student);

    $this->post(route('cart.store', $product), ['product_variant_id' => $variant->id, 'quantity' => '1'])
        ->assertSessionHasErrors(['product_pack_id' => 'STI Ballpen is sold by the pack only. Choose a pack.']);
    $this->post(route('cart.store', $product), ['product_variant_id' => $variant->id, 'product_pack_id' => $headOfficeCase->id, 'quantity' => '1'])
        ->assertSessionHasErrors(['product_pack_id' => 'Choose one of the packs shown.']);
});

test('placing an order keeps today\'s prices, notes the section, holds no stock and tells the specialist', function () {
    Notification::fake();
    [$product, $variant, $box] = ballpen(stock: 30);
    $product->update(['status' => ProductStatus::OnSale, 'sale_price_centavos' => 1000]);
    $box->update(['sale_price_centavos' => 12000]);
    CartItem::factory()->for($this->student, 'student')->for($variant, 'variant')->create(['quantity' => 3]);
    CartItem::factory()->for($this->student, 'student')->for($variant, 'variant')->create(['product_pack_id' => $box->id, 'quantity' => 2]);

    $placed = $this->actingAs($this->student)
        ->post(route('my-orders.store'), ['section' => ' BSIT 1-A '])
        ->assertInertiaFlash('toast.message', 'Order PW-0001 has been placed. Pay at the cashier with its issuance slip, then claim your items at the PROWARE office. First to pay, first served.');

    $order = Order::sole();
    $placed->assertRedirect(route('my-orders.slip', $order));
    expect($order)
        ->number->toBe('PW-0001')
        ->status->toBe(OrderStatus::Placed)
        ->student_section->toBe('BSIT 1-A')
        ->total_centavos->toBe(3 * 1000 + 2 * 12000)
        ->and($order->slip_code)->toHaveLength(32)
        ->and($order->pick_up_by)->toBeNull()
        ->and($order->items()->orderBy('id')->get(['unit_name', 'pieces_per_unit', 'quantity', 'unit_price_centavos', 'line_total_centavos'])->toArray())->toBe([
            ['unit_name' => 'Piece', 'pieces_per_unit' => 1, 'quantity' => 3, 'unit_price_centavos' => 1000, 'line_total_centavos' => 3000],
            ['unit_name' => 'Box', 'pieces_per_unit' => 12, 'quantity' => 2, 'unit_price_centavos' => 12000, 'line_total_centavos' => 24000],
        ])
        ->and($variant->refresh())->stock_on_hand->toBe(30)->held_pieces->toBe(0)
        ->and($variant->freeToSell())->toBe(30)
        ->and(StockMovement::query()->where('type', StockMovementType::Sale)->count())->toBe(0)
        ->and($this->student->refresh()->section)->toBe('BSIT 1-A')
        ->and($this->student->cartItems()->count())->toBe(0);

    Notification::assertSentTo($this->specialist, OrderPlaced::class, fn (OrderPlaced $notice) => $notice->toArray($this->specialist) === [
        'kind' => 'order_placed', 'order_id' => $order->id, 'order_number' => 'PW-0001', 'student_name' => 'Juan Dela Cruz', 'total_centavos' => 27000, 'items_count' => 2,
    ]);

    $this->get(route('my-orders.index'))->assertInertia(fn (Assert $page) => $page
        ->component('storefront/my-orders')
        ->where('orders.data.0.number', 'PW-0001')
        ->where('orders.data.0.status_label', 'Waiting for payment')
        ->where('orders.data.0.pick_up_by', null)
        ->where('orders.data.0.student_section', 'BSIT 1-A')
    );
});

test('my orders lists orders to pay or claim first, newest first, in tabs with a search, and cancel on the order\'s slip', function () {
    $older = Order::factory()->for($this->student, 'student')->create(['status' => OrderStatus::Placed]);
    $newer = Order::factory()->for($this->student, 'student')->create(['status' => OrderStatus::Placed]);
    $released = Order::factory()->for($this->student, 'student')->create(['status' => OrderStatus::PickedUp]);
    Order::factory()->create();
    $this->actingAs($this->student);

    $this->get(route('my-orders.index'))->assertInertia(fn (Assert $page) => $page
        ->where('filters.tab', 'all')
        ->where('counts', ['all' => 3, 'to_pay' => 2, 'ready' => 0, 'released' => 1, 'cancelled' => 0])
        ->where('orders.data.0.id', $newer->id)
        ->where('orders.data.1.id', $older->id)
        ->where('orders.data.2.id', $released->id)
        ->has('orders.data', 3)
    );
    $this->get(route('my-orders.index', ['tab' => 'released']))->assertInertia(fn (Assert $page) => $page
        ->where('orders.data.0.id', $released->id)
        ->has('orders.data', 1)
    );
    $this->get(route('my-orders.index', ['search' => $older->number]))->assertInertia(fn (Assert $page) => $page
        ->where('orders.data.0.id', $older->id)
        ->has('orders.data', 1)
    );
    $this->get(route('my-orders.index', ['tab' => 'lost']))
        ->assertInertiaFlash('toast.message', 'Choose All, To Pay, Ready to Claim, Released or Cancelled. The list is shown without its filters.');

    $this->get(route('my-orders.slip', $older))->assertInertia(fn (Assert $page) => $page->where('canCancel', true));
    $this->get(route('my-orders.slip', $released))->assertInertia(fn (Assert $page) => $page->where('canCancel', false));
});

test('an order cannot be placed when stock ran out after it went in the cart', function () {
    [, $variant] = ballpen(stock: 5);
    CartItem::factory()->for($this->student, 'student')->for($variant, 'variant')->create(['quantity' => 4]);
    $variant->forceFill(['stock_on_hand' => 3])->save();

    $this->actingAs($this->student)
        ->post(route('my-orders.store'))
        ->assertSessionHasErrors(['cart' => 'Only 3 pcs of STI Ballpen are left. Change your cart.']);

    expect(Order::count())->toBe(0)
        ->and($variant->refresh()->stock_on_hand)->toBe(3);

    $this->get(route('cart.index'))->assertInertia(fn (Assert $page) => $page
        ->component('storefront/cart')
        ->where('can_place_order', false)
        ->where('lines.0.most_allowed', 3)
        ->where('lines.0.problem', 'Only 3 pcs can be ordered now. Lower the quantity.')
    );
});

test('only the ticked items are ordered and the unticked ones stay in the cart', function () {
    [, $ballpen] = ballpen(stock: 10);
    $umbrella = ProductVariant::factory()->for(Product::factory()->create(['name' => 'STI Umbrella', 'price_centavos' => 35000]))->create(['stock_on_hand' => 5]);
    CartItem::factory()->for($this->student, 'student')->for($ballpen, 'variant')->create(['quantity' => 2]);
    $later = CartItem::factory()->for($this->student, 'student')->for($umbrella, 'variant')->create(['quantity' => 1, 'selected' => false]);

    $this->actingAs($this->student)->post(route('my-orders.store'))->assertSessionHasNoErrors();

    expect(Order::query()->sole()->items()->pluck('product_name')->all())->toBe(['STI Ballpen'])
        ->and(Order::query()->sole()->total_centavos)->toBe(3000)
        ->and($this->student->cartItems()->pluck('id')->all())->toBe([$later->id])
        ->and($ballpen->refresh()->held_pieces)->toBe(0)
        ->and($umbrella->refresh()->held_pieces)->toBe(0);
});

test('the cart totals only ticked items, and an unticked item\'s problem does not block the order', function () {
    [, $ballpen] = ballpen(stock: 10);
    $soldOut = ProductVariant::factory()->for(Product::factory()->create(['name' => 'STI Umbrella', 'price_centavos' => 35000]))->create(['stock_on_hand' => 0]);
    CartItem::factory()->for($this->student, 'student')->for($ballpen, 'variant')->create(['quantity' => 2]);
    CartItem::factory()->for($this->student, 'student')->for($soldOut, 'variant')->create(['quantity' => 1, 'selected' => false]);

    $this->actingAs($this->student)->get(route('cart.index'))->assertInertia(fn (Assert $page) => $page
        ->where('selected_count', 1)
        ->where('total_centavos', 3000)
        ->where('can_place_order', true)
        ->where('lines.1.selected', false)
        ->where('lines.1.problem', 'Out of stock. Remove it, or untick it to order the rest.')
    );
});

test('a ticked line counts only other ticked lines of the same size when checking stock', function () {
    [, $variant, $box] = ballpen(stock: 12);
    CartItem::factory()->for($this->student, 'student')->for($variant, 'variant')->create(['quantity' => 12]);
    CartItem::factory()->for($this->student, 'student')->for($variant, 'variant')->for($box, 'pack')->create(['quantity' => 1, 'selected' => false]);

    $this->actingAs($this->student)->get(route('cart.index'))->assertInertia(fn (Assert $page) => $page
        ->where('can_place_order', true)
        ->where('lines.0.problem', null)
    );
});

test('a student ticks and unticks only their own cart lines', function () {
    [, $variant] = ballpen();
    $mine = CartItem::factory()->for($this->student, 'student')->for($variant, 'variant')->create();
    $theirs = CartItem::factory()->for($variant, 'variant')->create();

    $this->actingAs($this->student)
        ->patch(route('cart.select'), ['cart_item_ids' => [$mine->id, $theirs->id], 'selected' => false])
        ->assertSessionHasNoErrors();

    expect($mine->refresh()->selected)->toBeFalse()
        ->and($theirs->refresh()->selected)->toBeTrue();
});

test('placing an order with nothing ticked asks to tick the items, and adding an item again ticks it', function () {
    [$product, $variant] = ballpen();
    $line = CartItem::factory()->for($this->student, 'student')->for($variant, 'variant')->create(['selected' => false]);

    $this->actingAs($this->student)
        ->post(route('my-orders.store'))
        ->assertSessionHasErrors(['cart' => 'Tick the items you want to order.']);
    expect(Order::count())->toBe(0);

    $this->post(route('cart.store', $product), ['product_variant_id' => $variant->id, 'quantity' => '1']);

    expect($line->refresh()->selected)->toBeTrue();
});

test('a student can cancel a placed order', function () {
    [, $variant] = ballpen(stock: 10);
    $order = placedOrder($variant, 4);

    $this->post(route('my-orders.cancel', $order))
        ->assertSessionHasErrors(['reason' => 'Choose why you are cancelling.']);
    $this->post(route('my-orders.cancel', $order), ['reason' => 'other', 'note' => 'no'])
        ->assertSessionHasErrors(['note' => 'Write at least 5 characters.']);
    $this->post(route('my-orders.cancel', $order), ['reason' => 'item_damaged'])
        ->assertSessionHasErrors(['reason' => 'Choose one of the reasons shown.']);

    $this->post(route('my-orders.cancel', $order), ['reason' => 'wrong_size_or_color'])
        ->assertInertiaFlash('toast.message', 'Order PW-0001 has been cancelled. Nothing needs to be paid.');

    expect($order->refresh())
        ->status->toBe(OrderStatus::Cancelled)
        ->cancel_reason->toBe('I ordered the wrong size or color')
        ->expired_at->toBeNull()
        ->and($variant->refresh())->stock_on_hand->toBe(10)->held_pieces->toBe(0)
        ->and(StockMovement::query()->whereNotNull('order_item_id')->count())->toBe(0);

    expect($this->student->notifications()->count())->toBe(0);

    // The Specialist is told, so they stop preparing it.
    expect($this->specialist->notifications()->where('data->kind', 'order_cancelled_by_student')->sole()->data)->toMatchArray([
        'order_number' => 'PW-0001',
        'student_name' => $this->student->name,
        'reason' => 'I ordered the wrong size or color',
    ]);
});

test('a student cannot see or cancel another student\'s order', function () {
    [, $variant] = ballpen();
    $order = placedOrder($variant);

    $this->actingAs(User::factory()->student()->create())
        ->post(route('my-orders.cancel', $order), ['reason' => 'ordered_by_mistake'])
        ->assertNotFound();

    $this->get(route('my-orders.index'))->assertInertia(fn (Assert $page) => $page->has('orders.data', 0));
});

test('the specialist releases an order once the cashier marked it paid, and the items leave the shelf only then', function () {
    [, $variant] = ballpen(stock: 30);
    $order = placedOrder($variant, 2);
    $this->actingAs($this->specialist);

    $this->post(route('orders.release', $order))
        ->assertInertiaFlash('toast.message', 'Order PW-0001 has not been paid. The buyer must pay at the cashier before the items can be released.');
    expect($order->refresh()->status)->toBe(OrderStatus::Placed)
        ->and($variant->refresh()->stock_on_hand)->toBe(30);

    // Paid at the cashier: the 2 pcs are set aside for the buyer.
    payAtCashier($order);
    expect($order->refresh()->status)->toBe(OrderStatus::Paid)
        ->and($variant->refresh())->stock_on_hand->toBe(30)->held_pieces->toBe(2);

    $this->post(route('orders.release', $order))
        ->assertInertiaFlash('toast.message', 'Order PW-0001 has been released to Juan Dela Cruz. Paid at the cashier: ₱30.00.');
    expect($order->refresh())
        ->status->toBe(OrderStatus::PickedUp)
        ->handled_by->toBe($this->specialist->id)
        ->and($order->status->label())->toBe('Released')
        ->and($variant->refresh())->stock_on_hand->toBe(28)->held_pieces->toBe(0)
        ->and(StockMovement::query()->latest('id')->first())
        ->type->toBe(StockMovementType::Sale)
        ->quantity->toBe(-2)
        ->balance_after->toBe(28)
        ->recorded_by->toBe($this->specialist->id)
        ->and($this->student->notifications()->where('type', OrderReleased::class)->sole()->data)->toBe(['kind' => 'order_released', 'order_id' => $order->id, 'order_number' => 'PW-0001', 'items' => 'STI Ballpen', 'short' => null]);
});
test('an order released from the Waiting for payment tab stays open in its popup, with its new status', function () {
    [, $variant] = ballpen(stock: 30);
    $order = placedOrder($variant, 2);
    payAtCashier($order);
    $this->actingAs($this->specialist)->post(route('orders.release', $order));

    $this->get(route('orders.index', ['viewing' => $order->id]))
        ->assertInertia(fn (Assert $page) => $page
            ->has('orders.data', 0)
            ->missing('viewing')
            ->reloadOnly('viewing', fn (Assert $reload) => $reload
                ->where('viewing.number', 'PW-0001')
                ->where('viewing.status', 'picked_up')
                ->missing('viewing.can_undo_release')));
});

test('a release is final: it cannot be undone, even right away', function () {
    [, $variant] = ballpen(stock: 30);
    $order = placedOrder($variant, 2);
    payAtCashier($order);
    $this->actingAs($this->specialist)->post(route('orders.release', $order));

    $this->post("/orders/{$order->id}/undo-release")->assertNotFound();

    expect($order->refresh()->status)->toBe(OrderStatus::PickedUp)
        ->and($variant->refresh())->stock_on_hand->toBe(28)->held_pieces->toBe(0);
});

test('an order cannot be released twice', function () {
    [, $variant] = ballpen(stock: 30);
    $order = placedOrder($variant, 2);
    payAtCashier($order);
    $this->actingAs($this->specialist)->post(route('orders.release', $order));

    $this->post(route('orders.release', $order))
        ->assertInertiaFlash('toast.message', 'Order PW-0001 has already been released.');

    expect($variant->refresh()->stock_on_hand)->toBe(28)
        ->and(StockMovement::query()->where('type', StockMovementType::Sale)->count())->toBe(1);
});

test('only the buyer can cancel an order, not the specialist', function () {
    [, $variant] = ballpen(stock: 10);
    $order = placedOrder($variant, 3);

    $this->actingAs($this->specialist)->post("/orders/{$order->id}/cancel", ['reason' => 'student_asked'])->assertNotFound();
    Sanctum::actingAs($this->specialist);
    $this->postJson("/api/v1/specialist/orders/{$order->id}/cancel", ['reason' => 'student_asked'])->assertNotFound();

    expect($order->refresh()->status)->toBe(OrderStatus::Placed);
});
test('the orders page shows paid orders to release by default, then waiting for payment, and finds by order number or student', function () {
    [, $variant] = ballpen();
    placedOrder($variant);
    placedOrder($variant);
    $this->actingAs($this->specialist);

    $this->get(route('orders.index'))->assertInertia(fn (Assert $page) => $page
        ->component('orders/index')
        ->where('filters.show', 'paid')
        ->where('counts', ['paid' => 0, 'placed' => 2, 'picked_up' => 0, 'cancelled' => 0])
        ->has('orders.data', 0)
    );

    $this->get(route('orders.index', ['show' => 'placed']))->assertInertia(fn (Assert $page) => $page
        ->where('orders.data.0.number', 'PW-0001')
        ->where('orders.data.0.status_label', 'Waiting for payment')
        ->has('orders.data', 2)
        ->missing('pausedStudents')
    );

    $this->actingAs($this->student)->get(route('my-orders.index'))
        ->assertInertia(fn (Assert $page) => $page->where('orders.data.0.status_label', 'Waiting for payment'));
    $this->actingAs($this->specialist);

    $this->get(route('orders.index', ['show' => 'all', 'search' => 'PW-0002']))
        ->assertInertia(fn (Assert $page) => $page->has('orders.data', 1)->where('orders.data.0.status', 'placed'));
    $this->get(route('orders.index', ['show' => 'all', 'search' => 'dela cruz']))
        ->assertInertia(fn (Assert $page) => $page->has('orders.data', 2));
    $this->get(route('orders.index', ['show' => 'ready']))->assertSessionHasErrors('show');
});
test('students who preordered are told when the item arrives', function () {
    Notification::fake();
    $product = Product::factory()->create(['name' => 'Anniversary Shirt', 'status' => ProductStatus::Preorder, 'preorders_close_on' => '2026-10-20']);
    $variant = ProductVariant::factory()->for($product)->create(['stock_on_hand' => 5]);
    $product->photos()->create(['path' => 'products/a.jpg', 'position' => 0]);
    markPreorderPaid(Preorder::factory()->for($this->student, 'student')->for($product)->for($variant, 'variant')->create());
    $cancelledStudent = User::factory()->student()->create();
    Preorder::factory()->for($cancelledStudent, 'student')->for($product)->for($variant, 'variant')->create(['status' => PreorderStatus::Cancelled]);

    $this->actingAs($this->specialist)->put(route('products.update', $product), [
        'name' => 'Anniversary Shirt', 'sold_by_piece' => '1', 'price' => '350', 'status' => 'available', 'sale_price' => '',
        'low_stock_alert_at' => '5',
        'category' => 'proware_merchandise', 'store_type' => 'accessories', 'photos' => [['id' => $product->photos()->value('id'), 'label' => '']], 'packs' => [], 'options' => [],
        'variants' => [['combination' => '', 'estore_item_code' => '', 'estore_pack_key' => '', 'price' => '']],
    ])->assertSessionHasNoErrors();

    Notification::assertSentTo($this->student, PreorderReady::class);
    Notification::assertNotSentTo($cancelledStudent, PreorderReady::class);
});

test('only students shop, and only the specialist handles orders', function () {
    [$product, $variant] = ballpen();
    $order = placedOrder($variant);

    $this->actingAs($this->specialist)
        ->post(route('cart.store', $product), ['product_variant_id' => $variant->id, 'quantity' => '1'])
        ->assertForbidden();

    $this->actingAs(User::factory()->schoolAdmin()->create())
        ->get(route('orders.index'))
        ->assertForbidden();

    $this->actingAs($this->student)->get(route('orders.index'))->assertForbidden();
    $this->post(route('orders.release', $order))->assertForbidden();
});

test('opening an order notice goes to the order', function () {
    [, $variant] = ballpen();
    $order = placedOrder($variant);

    $this->actingAs($this->specialist)
        ->post(route('notifications.open', $this->specialist->notifications()->sole()->id))
        ->assertRedirect(route('orders.index', ['show' => 'all', 'search' => 'PW-0001']));

    payAtCashier($order);
    $this->post(route('orders.release', $order));

    // The buyer's "Paid" and "Released" notices both open that order itself.
    $this->actingAs($this->student);
    expect($this->student->notifications()->count())->toBe(2);

    foreach ($this->student->notifications as $notice) {
        $this->post(route('notifications.open', $notice->id))->assertRedirect(route('my-orders.slip', $order));
    }
});

test('an order waiting for payment holds no stock, and only a released order is a sale in the stock history', function () {
    [$product, $variant] = ballpen(stock: 10);
    StockMovement::factory()->for($variant, 'variant')->create(['created_at' => now()->subDays(30)]);
    $order = placedOrder($variant, 2);
    $this->actingAs($this->specialist);

    $this->get(route('products.stock-history', ['product' => $product->id]))->assertInertia(fn (Assert $page) => $page
        ->where('history.product.stock_on_hand', 10)
        ->where('history.product.held_pieces', 0)
        ->where('history.product.free_to_sell', 10)
        ->where('history.holds', [])
        ->where('history.movements.data.0.type', 'delivery')
    );
    $this->get(route('products.index', ['stock' => 'slow']))
        ->assertInertia(fn (Assert $page) => $page->where('slowMovingCount', 1));

    payAtCashier($order);
    $this->post(route('orders.release', $order));

    $this->get(route('products.stock-history', ['product' => $product->id]))->assertInertia(fn (Assert $page) => $page
        ->where('history.product.stock_on_hand', 8)
        ->where('history.movements.data.0.type', 'sale')
        ->where('history.movements.data.0.order', ['number' => 'PW-0001', 'student_name' => 'Juan Dela Cruz'])
    );
    // 2 sold is still slow-moving (5 or fewer), but no longer "No sales".
    $this->get(route('products.index', ['stock' => 'slow']))
        ->assertInertia(fn (Assert $page) => $page->where('slowMovingCount', 1)->where('products.data.0.sold_in_period', 2));
    $this->get(route('products.index', ['stock' => 'slow', 'sold' => 'none']))
        ->assertInertia(fn (Assert $page) => $page->has('products.data', 0));
});
