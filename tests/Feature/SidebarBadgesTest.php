<?php

use App\Enums\OrderStatus;
use App\Enums\PreorderStatus;
use App\Enums\ProductStatus;
use App\Models\Order;
use App\Models\Preorder;
use App\Models\PreorderSlip;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\User;
use Carbon\CarbonImmutable;
use Inertia\Testing\AssertableInertia as Assert;

/*
 * The staff sidebar's badges (1 Dec 2026): what needs doing.
 */

test('the sidebar counts paid orders to release, delayed deliveries and unlinked items for the Specialist', function () {
    $this->travelTo(CarbonImmutable::parse('2026-11-30 09:00', 'Asia/Manila'));
    Order::factory()->count(2)->create(['status' => OrderStatus::Paid]);
    Order::factory()->create(['status' => OrderStatus::Placed]);
    // 60 days old and not delivered: delayed; its item is not linked to a product.
    orderWith(['NEW-ITEM-01' => 5], ['date_ordered' => '2026-10-01']);

    $this->actingAs(User::factory()->specialist()->create())->get(route('dashboard'))
        ->assertInertia(fn (Assert $page) => $page->where('menu_counts', ['orders' => 2, 'stock_in' => 1, 'products' => 1]));

    $this->actingAs(User::factory()->schoolAdmin()->create())->get(route('dashboard'))
        ->assertInertia(fn (Assert $page) => $page->where('menu_counts', ['stock_in' => 1, 'products' => 1]));

    $this->actingAs(User::factory()->cashier()->create())->get(route('cashier.index'))
        ->assertInertia(fn (Assert $page) => $page->where('menu_counts', ['awaiting_payment' => 1]));
});

test('the cashier\'s Awaiting Payment badge counts preorder slips not paid yet as well as orders', function () {
    Order::factory()->create(['status' => OrderStatus::Placed]);
    $hoodie = Product::factory()->create(['status' => ProductStatus::Preorder, 'price_centavos' => 65000]);
    $medium = ProductVariant::factory()->for($hoodie)->create();
    $preorder = Preorder::factory()->forVariant($medium)
        ->create(['status' => PreorderStatus::Active, 'price_centavos' => 65000]);
    PreorderSlip::forBatch($preorder);
    // A paid slip is not awaiting payment.
    $paid = Preorder::factory()->forVariant($medium)
        ->create(['status' => PreorderStatus::Active, 'price_centavos' => 65000]);
    PreorderSlip::forBatch($paid)->forceFill(['paid_at' => now(), 'paid_centavos' => 65000])->save();

    $this->actingAs(User::factory()->cashier()->create())->get(route('cashier.index'))
        ->assertInertia(fn (Assert $page) => $page
            ->where('menu_counts', ['awaiting_payment' => 2])
            ->where('awaiting.orders', 1)
            ->where('awaiting.slips', 1));
});

test('buyers get no sidebar badges', function () {
    $this->actingAs(User::factory()->student()->create())->get(route('home'))
        ->assertInertia(fn (Assert $page) => $page->where('menu_counts', null));
});
