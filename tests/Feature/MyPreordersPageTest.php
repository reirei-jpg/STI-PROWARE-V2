<?php

use App\Enums\PreorderStatus;
use App\Enums\ProductStatus;
use App\Models\Preorder;
use App\Models\PreorderSlip;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\User;
use Inertia\Testing\AssertableInertia as Assert;

beforeEach(function () {
    $this->student = User::factory()->student()->create(['name' => 'Juan Dela Cruz']);
    $this->hoodie = Product::factory()->create(['name' => 'STI Pullover Hoodie', 'status' => ProductStatus::Preorder]);

    // A preorder of the hoodie in its own batch, with a slip paid or not.
    $this->preorder = function (PreorderStatus $status, bool $paid = false, ?Product $product = null): Preorder {
        $product ??= $this->hoodie;
        $preorder = Preorder::factory()->for($this->student, 'student')->create([
            'product_id' => $product->id,
            'product_variant_id' => ProductVariant::factory()->for($product)->create(['combination' => 'Size: '.str()->random(6)])->id,
            'status' => $status,
            'batch' => (string) str()->uuid(),
        ]);
        PreorderSlip::factory()->create(['batch' => $preorder->batch, 'user_id' => $this->student->id, 'product_id' => $product->id, 'paid_at' => $paid ? now() : null]);

        return $preorder;
    };
});

test('My Preorders sorts the rows into tabs with their counts', function () {
    $unpaid = ($this->preorder)(PreorderStatus::Active);
    $paid = ($this->preorder)(PreorderStatus::Active, paid: true);
    $arrived = ($this->preorder)(PreorderStatus::Arrived);
    $cancelled = ($this->preorder)(PreorderStatus::Cancelled);
    Preorder::factory()->create(); // another buyer's

    $this->actingAs($this->student)->get(route('my-preorders.index'))->assertInertia(fn (Assert $page) => $page
        ->component('storefront/my-preorders')
        ->where('counts', ['all' => 4, 'to_pay' => 1, 'waiting' => 2, 'arrived' => 1, 'cancelled' => 1])
        ->where('filters.tab', 'all')
        ->has('preorders.data', 4)
        ->where('preorders.data.3.id', $cancelled->id));

    $ids = fn (string $tab) => collect($this->get(route('my-preorders.index', ['tab' => $tab]))->inertiaProps('preorders.data'))->pluck('id')->all();

    expect($ids('to_pay'))->toBe([$unpaid->id])
        ->and($ids('waiting'))->toBe([$paid->id, $unpaid->id])
        ->and($ids('arrived'))->toBe([$arrived->id])
        ->and($ids('cancelled'))->toBe([$cancelled->id]);
});

test('an arrived row carries the store tile so Add to Cart opens the item', function () {
    ($this->preorder)(PreorderStatus::Arrived);

    $this->actingAs($this->student)->get(route('my-preorders.index'))->assertInertia(fn (Assert $page) => $page
        ->where('preorders.data.0.product.name', 'STI Pullover Hoodie'));
});

test('My Preorders finds a row by the item\'s name or its slip number', function () {
    $hoodie = ($this->preorder)(PreorderStatus::Active);
    $calendar = ($this->preorder)(PreorderStatus::Active, product: Product::factory()->create(['name' => 'STI Desk Calendar 2027', 'status' => ProductStatus::Preorder]));
    $slip = PreorderSlip::query()->where('batch', $calendar->batch)->sole();
    $ids = fn (string $search) => collect($this->actingAs($this->student)->get(route('my-preorders.index', ['search' => $search]))->inertiaProps('preorders.data'))->pluck('id')->all();

    expect($ids('pullover'))->toBe([$hoodie->id])
        ->and($ids(PreorderSlip::numberFor($slip->id)))->toBe([$calendar->id])
        ->and($ids('nothing like it'))->toBe([]);
});

test('a wrong tab is refused with a reason', function () {
    $this->actingAs($this->student)->get(route('my-preorders.index', ['tab' => 'lost']))
        ->assertInertiaFlash('toast.message', 'Choose All, To Pay, Waiting to Arrive, Arrived or Cancelled. The list is shown without its filters.');
});

test('a preorder notice opens My Preorders showing only that item', function () {
    $this->student->notifications()->create([
        'id' => (string) str()->uuid(),
        'type' => 'App\Notifications\PreorderReceived',
        'data' => ['kind' => 'preorder_received', 'product_id' => $this->hoodie->id, 'product_name' => 'STI Pullover Hoodie', 'lines' => [], 'sold_out' => false],
    ]);

    $this->actingAs($this->student)->post(route('notifications.open', $this->student->notifications()->sole()->id))
        ->assertRedirect(route('my-preorders.index', ['search' => 'STI Pullover Hoodie']));
});
