<?php

use App\Enums\ProductStatus;
use App\Models\CartItem;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\StockMovement;
use App\Models\User;
use App\Models\WishlistItem;
use App\Services\Shop\Wishlist;
use Carbon\CarbonImmutable;
use Inertia\Testing\AssertableInertia as Assert;
use Laravel\Sanctum\Sanctum;

beforeEach(function () {
    $this->travelTo(CarbonImmutable::parse('2026-11-20 10:00', 'Asia/Manila'));
    $this->student = User::factory()->student()->create(['name' => 'Juan Dela Cruz']);
    // STI Shirt at ₱350: S has 6 left, M is sold out.
    $this->shirt = Product::factory()->create(['name' => 'STI Shirt', 'price_centavos' => 35000, 'status' => ProductStatus::Available, 'low_stock_alert_at' => 3]);
    $this->small = ProductVariant::factory()->for($this->shirt)->create(['combination' => 'Size: S', 'choices' => [['option' => 'Size', 'choice' => 'S']], 'stock_on_hand' => 6, 'position' => 0]);
    $this->medium = ProductVariant::factory()->for($this->shirt)->create(['combination' => 'Size: M', 'choices' => [['option' => 'Size', 'choice' => 'M']], 'stock_on_hand' => 0, 'position' => 1]);
    StockMovement::factory()->for($this->small, 'variant')->create();
    StockMovement::factory()->for($this->medium, 'variant')->create();
});

test('a buyer adds an item to the wishlist with its size, and sees it on My Wishlist', function () {
    $this->actingAs($this->student)
        ->post(route('wishlist.store', $this->shirt), ['product_variant_id' => $this->small->id])
        ->assertInertiaFlash('toast.message', 'STI Shirt (S) has been added to your wishlist.');

    // Adding it again keeps one.
    $this->post(route('wishlist.store', $this->shirt), ['product_variant_id' => $this->small->id])
        ->assertInertiaFlash('toast.message', 'STI Shirt (S) is already in your wishlist.');
    expect(WishlistItem::count())->toBe(1);

    $this->get(route('wishlist.index'))->assertInertia(fn (Assert $page) => $page
        ->component('storefront/wishlist')
        ->has('items', 1)
        ->where('items.0.product_name', 'STI Shirt')
        ->where('items.0.variant_label', 'S')
        ->where('items.0.price.piece_centavos', 35000)
        ->where('items.0.status_text', '6 pcs left')
        ->where('items.0.status_tone', 'green')
        ->where('items.0.can_buy', true)
        ->where('wishlist_count', 1));
});

test('the size and color must be chosen first, like Add to Cart', function () {
    $this->actingAs($this->student)
        ->post(route('wishlist.store', $this->shirt), ['product_variant_id' => ''])
        ->assertSessionHasErrors(['product_variant_id' => 'Choose the size and color first.']);

    Sanctum::actingAs($this->student);
    $this->postJson(route('api.v1.wishlist.store', $this->shirt), [])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['product_variant_id' => 'Choose the size and color first.']);

    expect(WishlistItem::count())->toBe(0);
});

test('a sold-out size says so, and it can be preordered', function () {
    $this->actingAs($this->student)->post(route('wishlist.store', $this->shirt), ['product_variant_id' => $this->medium->id]);

    $this->get(route('wishlist.index'))->assertOk()->assertInertia(fn (Assert $page) => $page
        ->where('items.0.status_text', 'Out of stock · preorder it')
        ->where('items.0.status_tone', 'red')
        ->where('items.0.can_buy', false)
        ->where('items.0.can_preorder', true));
});

test('only the item\'s own sizes can be saved, and a Draft item cannot', function () {
    $other = ProductVariant::factory()->create();
    $draft = Product::factory()->create(['status' => ProductStatus::Draft]);

    $this->actingAs($this->student)
        ->post(route('wishlist.store', $this->shirt), ['product_variant_id' => $other->id])
        ->assertSessionHasErrors(['product_variant_id' => 'Choose one of this item\'s sizes or colors.']);
    $this->post(route('wishlist.store', $draft), ['product_variant_id' => ''])->assertNotFound();

    expect(WishlistItem::count())->toBe(0);
});

test('a full wishlist is refused with a reason', function () {
    WishlistItem::factory()->count(Wishlist::MAX_ITEMS)->for($this->student, 'buyer')->create();

    $this->actingAs($this->student)
        ->post(route('wishlist.store', $this->shirt), ['product_variant_id' => $this->small->id])
        ->assertInertiaFlash('toast.message', 'Your wishlist can have up to 100 items. Remove some first.');

    expect(WishlistItem::count())->toBe(Wishlist::MAX_ITEMS);
});

test('a cart line can be moved to the wishlist; a uniform set cannot', function () {
    $this->actingAs($this->student)->post(route('cart.store', $this->shirt), ['product_variant_id' => $this->small->id, 'quantity' => '2']);

    $this->post(route('wishlist.move-from-cart', CartItem::sole()))
        ->assertInertiaFlash('toast.message', 'STI Shirt (S) has been moved to your wishlist.');

    expect(CartItem::count())->toBe(0)
        ->and(WishlistItem::sole()->product_variant_id)->toBe($this->small->id);

    $setLine = CartItem::factory()->for($this->student, 'student')->create(['product_variant_id' => $this->small->id, 'set_key' => 'a-set']);
    $this->post(route('wishlist.move-from-cart', $setLine))
        ->assertInertiaFlash('toast.message', 'A uniform set cannot be moved to the wishlist. Remove it instead.');
    expect($setLine->fresh())->not->toBeNull();
});

test('a buyer removes their own items only', function () {
    $mine = WishlistItem::factory()->for($this->student, 'buyer')->create(['product_id' => $this->shirt->id, 'product_variant_id' => $this->small->id]);
    $theirs = WishlistItem::factory()->create();

    $this->actingAs($this->student)->delete(route('wishlist.destroy', $theirs))->assertNotFound();
    $this->delete(route('wishlist.destroy', $mine))
        ->assertInertiaFlash('toast.message', 'STI Shirt (S) has been removed from your wishlist.');

    expect(WishlistItem::query()->pluck('id')->all())->toBe([$theirs->id]);
});

test('the phone app has the same wishlist', function () {
    Sanctum::actingAs($this->student);

    $this->postJson(route('api.v1.wishlist.store', $this->shirt), ['product_variant_id' => $this->small->id])
        ->assertCreated()
        ->assertJsonPath('message', 'STI Shirt (S) has been added to your wishlist.')
        ->assertJsonPath('items.0.status_text', '6 pcs left');
    $this->getJson(route('api.v1.wishlist.index'))->assertJsonCount(1, 'items');
    $this->deleteJson(route('api.v1.wishlist.destroy', WishlistItem::sole()))
        ->assertOk()
        ->assertJsonPath('items', []);
});

test('the Specialist and guests have no wishlist', function () {
    $this->get(route('wishlist.index'))->assertRedirect(route('login'));
    $this->actingAs(User::factory()->specialist()->create())
        ->post(route('wishlist.store', $this->shirt), ['product_variant_id' => $this->small->id])
        ->assertForbidden();
});

test('the heart saves an item in one click without a size, and another click takes out every saved size of it', function () {
    $this->actingAs($this->student)->from(route('home'))
        ->post(route('wishlist.toggle', $this->shirt))
        ->assertRedirect(route('home'))
        ->assertInertiaFlash('toast.message', 'STI Shirt has been added to your wishlist.');
    expect(WishlistItem::sole()->product_variant_id)->toBeNull();
    $this->get(route('home'))->assertInertia(fn (Assert $page) => $page->where('wishlistedIds', [$this->shirt->id])->where('wishlist_count', 1));
    $this->get(route('wishlist.index'))->assertOk()->assertInertia(fn (Assert $page) => $page->where('items.0.variant_label', null));

    $this->post(route('wishlist.store', $this->shirt), ['product_variant_id' => $this->small->id]);
    $this->post(route('wishlist.store', $this->shirt), ['product_variant_id' => $this->medium->id]);
    $others = WishlistItem::factory()->for($this->student, 'buyer')->create();
    $someoneElses = WishlistItem::factory()->create(['product_id' => $this->shirt->id]);

    $this->post(route('wishlist.toggle', $this->shirt))->assertInertiaFlash('toast.message', 'STI Shirt has been removed from your wishlist.');
    expect(WishlistItem::pluck('id')->sort()->values()->all())->toBe([$others->id, $someoneElses->id]);
});

test('the heart is refused for a full wishlist, a Draft item, a guest and staff', function () {
    $this->post(route('wishlist.toggle', $this->shirt))->assertRedirect(route('login'));
    $this->actingAs(User::factory()->specialist()->create())->post(route('wishlist.toggle', $this->shirt))->assertForbidden();

    WishlistItem::factory()->count(Wishlist::MAX_ITEMS)->for($this->student, 'buyer')->create();
    $this->actingAs($this->student)->post(route('wishlist.toggle', $this->shirt))
        ->assertInertiaFlash('toast.message', 'Your wishlist can have up to 100 items. Remove some first.');
    $this->post(route('wishlist.toggle', Product::factory()->create(['status' => ProductStatus::Draft])))->assertNotFound();

    expect(WishlistItem::count())->toBe(Wishlist::MAX_ITEMS);
});

test('My Wishlist gives the sizes to choose from only for items that can be added to the cart', function () {
    // M is saved and sold out, but S can still be chosen.
    WishlistItem::factory()->for($this->student, 'buyer')->create(['product_id' => $this->shirt->id, 'product_variant_id' => $this->medium->id]);
    $preorder = Product::factory()->create(['status' => ProductStatus::Preorder]);
    ProductVariant::factory()->for($preorder)->create(['stock_on_hand' => 0]);
    WishlistItem::factory()->for($this->student, 'buyer')->create(['product_id' => $preorder->id, 'product_variant_id' => null]);

    $this->actingAs($this->student)->get(route('wishlist.index'))->assertInertia(fn (Assert $page) => $page
        ->where('items.0.choices', null)
        ->where('items.1.choices.variants.0.stock_pieces', 6)
        ->where('items.1.choices.variants.1.stock_pieces', 0)
        ->where('items.1.choices.most_per_item', 99));
});

test('the ticked items go to the cart together, and stay in the wishlist', function () {
    $mug = ProductVariant::factory()->for(Product::factory()->create(['name' => 'STI Mug', 'price_centavos' => 15000, 'status' => ProductStatus::Available]))->create(['choices' => [], 'stock_on_hand' => 5]);
    $shirtItem = WishlistItem::factory()->for($this->student, 'buyer')->create(['product_id' => $this->shirt->id, 'product_variant_id' => null]);
    $mugItem = WishlistItem::factory()->for($this->student, 'buyer')->create(['product_id' => $mug->product_id, 'product_variant_id' => null]);

    $this->actingAs($this->student)->from(route('wishlist.index'))->post(route('wishlist.add-to-cart'), ['items' => [
        ['wishlist_item_id' => $shirtItem->id, 'product_variant_id' => $this->small->id, 'quantity' => '1'],
        ['wishlist_item_id' => $mugItem->id, 'product_variant_id' => $mug->id, 'quantity' => '2'],
    ]])
        ->assertRedirect(route('wishlist.index'))
        ->assertInertiaFlash('toast.kind', 'cart')
        ->assertInertiaFlash('toast.message', '1 pc of STI Shirt (S) and 2 pcs of STI Mug have been added to your cart. Open the cart to place the order.');

    expect($this->student->cartItems()->pluck('quantity', 'product_variant_id')->all())->toBe([$this->small->id => 1, $mug->id => 2])
        ->and(WishlistItem::count())->toBe(2);
});

test('an ordered item leaves the wishlist, and other saved sizes and other buyers\' items stay', function () {
    $this->medium->forceFill(['stock_on_hand' => 5])->save();
    $mug = ProductVariant::factory()->for(Product::factory()->create(['price_centavos' => 15000, 'status' => ProductStatus::Available]))->create(['choices' => [], 'stock_on_hand' => 5]);
    $save = fn (int $productId, ?int $variantId, ?User $buyer = null) => WishlistItem::factory()->for($buyer ?? $this->student, 'buyer')->create(['product_id' => $productId, 'product_variant_id' => $variantId]);
    $save($this->shirt->id, $this->small->id);
    $save($mug->product_id, null);
    $medium = $save($this->shirt->id, $this->medium->id);
    $theirs = $save($this->shirt->id, $this->small->id, User::factory()->student()->create());
    CartItem::factory()->for($this->student, 'student')->create(['product_variant_id' => $this->small->id, 'quantity' => 1]);
    CartItem::factory()->for($this->student, 'student')->create(['product_variant_id' => $mug->id, 'quantity' => 1]);

    $this->actingAs($this->student)->post(route('my-orders.store'), ['section' => 'BSIT 1-A'])->assertSessionHasNoErrors();

    expect(WishlistItem::orderBy('id')->pluck('id')->all())->toBe([$medium->id, $theirs->id]);
});

test('a preordered item leaves the wishlist', function () {
    WishlistItem::factory()->for($this->student, 'buyer')->create(['product_id' => $this->shirt->id, 'product_variant_id' => $this->medium->id]);
    $small = WishlistItem::factory()->for($this->student, 'buyer')->create(['product_id' => $this->shirt->id, 'product_variant_id' => $this->small->id]);

    $this->actingAs($this->student)->post(route('my-preorders.store', $this->shirt), ['product_variant_id' => $this->medium->id, 'quantity' => '1'])->assertSessionHasNoErrors();

    expect(WishlistItem::pluck('id')->all())->toBe([$small->id]);
});

test('an item added to the cart in another size than the saved one is saved in that size', function () {
    $this->medium->forceFill(['stock_on_hand' => 5])->save();
    $item = WishlistItem::factory()->for($this->student, 'buyer')->create(['product_id' => $this->shirt->id, 'product_variant_id' => $this->small->id]);
    $add = fn (WishlistItem $saved, ProductVariant $chosen) => $this->actingAs($this->student)
        ->post(route('wishlist.add-to-cart'), ['items' => [['wishlist_item_id' => $saved->id, 'product_variant_id' => $chosen->id, 'quantity' => '1']]])
        ->assertSessionHasNoErrors();

    $add($item, $this->medium);
    expect($item->refresh()->product_variant_id)->toBe($this->medium->id);

    // M is already saved on its own, so S stays S.
    $small = WishlistItem::factory()->for($this->student, 'buyer')->create(['product_id' => $this->shirt->id, 'product_variant_id' => $this->small->id]);
    $add($small, $this->medium);
    expect($small->refresh()->product_variant_id)->toBe($this->small->id);
});

test('nothing is added when one ticked item cannot be, and that item says why', function () {
    $mug = ProductVariant::factory()->for(Product::factory()->create(['name' => 'STI Mug', 'price_centavos' => 15000, 'status' => ProductStatus::Available]))->create(['choices' => [], 'stock_on_hand' => 5]);
    $mine = WishlistItem::factory()->for($this->student, 'buyer')->create(['product_id' => $mug->product_id, 'product_variant_id' => null]);
    $shirtItem = WishlistItem::factory()->for($this->student, 'buyer')->create(['product_id' => $this->shirt->id, 'product_variant_id' => null]);
    $theirs = WishlistItem::factory()->create(['product_id' => $this->shirt->id]);
    $send = fn (array $second) => $this->actingAs($this->student)->post(route('wishlist.add-to-cart'), ['items' => [
        ['wishlist_item_id' => $mine->id, 'product_variant_id' => $mug->id, 'quantity' => '1'],
        ['wishlist_item_id' => $shirtItem->id, 'product_variant_id' => $this->small->id, 'quantity' => '1', ...$second],
    ]]);

    $send(['product_variant_id' => null])->assertSessionHasErrors(['items.1.product_variant_id' => 'Choose the size and color first.']);
    $send(['product_variant_id' => $mug->id])->assertSessionHasErrors(['items.1.product_variant_id' => 'Choose one of the sizes or colors of STI Shirt.']);
    $send(['product_variant_id' => $this->medium->id])->assertSessionHasErrors(['items.1.quantity' => 'STI Shirt (M) is out of stock.']);
    $send(['quantity' => '7'])->assertSessionHasErrors(['items.1.quantity' => 'You can have at most 6 pcs of STI Shirt (S) in your cart (only 6 pcs left).']);
    $send(['quantity' => '0'])->assertSessionHasErrors(['items.1.quantity' => 'The quantity must be at least 1.']);
    $send(['wishlist_item_id' => $theirs->id])->assertSessionHasErrors(['items.1.product_variant_id' => 'This item is no longer in your wishlist.']);

    $this->shirt->update(['status' => ProductStatus::Draft]);
    $send([])->assertSessionHasErrors(['items.1.product_variant_id' => 'STI Shirt cannot be bought right now.']);
    $this->post(route('wishlist.add-to-cart'), ['items' => []])->assertSessionHasErrors(['items' => 'Select at least one item.']);

    expect(CartItem::count())->toBe(0);

    // The cart is not on this page, so the reason also says what it has.
    $this->shirt->update(['status' => ProductStatus::Available]);
    CartItem::factory()->for($this->student, 'student')->create(['product_variant_id' => $this->small->id, 'quantity' => 2]);
    $send(['quantity' => '5'])->assertSessionHasErrors(['items.1.quantity' => 'You can have at most 6 pcs of STI Shirt (S) in your cart (only 6 pcs left). Your cart already has 2 pcs.']);
});

test('the ticked items are removed together, never another buyer\'s', function () {
    $mine = WishlistItem::factory()->count(3)->for($this->student, 'buyer')->create();
    $theirs = WishlistItem::factory()->create();

    $this->actingAs($this->student)->delete(route('wishlist.destroy-many'), ['wishlist_item_ids' => [$mine[0]->id, $mine[1]->id, $theirs->id]])
        ->assertInertiaFlash('toast.message', '2 items have been removed from your wishlist.');
    expect(WishlistItem::pluck('id')->sort()->values()->all())->toBe([$mine[2]->id, $theirs->id]);

    $this->delete(route('wishlist.destroy-many'), ['wishlist_item_ids' => [$theirs->id]])
        ->assertInertiaFlash('toast.message', 'These items are no longer in your wishlist.');
    $this->delete(route('wishlist.destroy-many'), ['wishlist_item_ids' => []])->assertSessionHasErrors(['wishlist_item_ids' => 'Select at least one item.']);
});
