<?php

use App\Enums\PreorderStatus;
use App\Enums\ProductStatus;
use App\Models\Preorder;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\User;
use App\Notifications\PreorderReady;
use App\Notifications\PreorderReceived;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Notification;
use Inertia\Testing\AssertableInertia as Assert;

beforeEach(function () {
    $this->travelTo(CarbonImmutable::parse('2026-10-03 10:00', 'Asia/Manila'));
    $this->student = User::factory()->student()->create(['name' => 'Juan Dela Cruz', 'email' => 'delacruz.123456@sti.edu.ph']);
});

/**
 * A Preorder product with sizes S/M and M/L, open until $closesOn.
 *
 * @return array{0: Product, 1: ProductVariant, 2: ProductVariant}
 */
function preorderShirt(?string $closesOn = '2026-10-20', string $name = '42nd Anniversary Shirt'): array
{
    $product = Product::factory()->create(['name' => $name, 'status' => ProductStatus::Preorder, 'preorders_close_on' => $closesOn]);
    $small = ProductVariant::factory()->for($product)->create(['combination' => 'Size: S/M', 'choices' => [['option' => 'Size', 'choice' => 'S/M']], 'position' => 0]);
    $large = ProductVariant::factory()->for($product)->create(['combination' => 'Size: M/L', 'choices' => [['option' => 'Size', 'choice' => 'M/L']], 'position' => 1]);

    return [$product, $small, $large];
}

test('a student can preorder a size, and preordering it again goes behind those already in line', function () {
    [$product, $small] = preorderShirt();
    $this->actingAs($this->student);

    $this->post(route('my-preorders.store', $product), ['product_variant_id' => $small->id, 'quantity' => '2'])
        ->assertSessionHasNoErrors()
        ->assertInertiaFlash('toast.message', 'Your preorder of 2 × 42nd Anniversary Shirt (S/M) has been placed.'.preorderPayLine().' It is listed in My Preorders.');
    $first = Preorder::sole();

    $this->post(route('my-preorders.store', $product), ['product_variant_id' => $small->id, 'quantity' => '3'])
        ->assertInertiaFlash('toast.message', 'Your preorder of 3 × 42nd Anniversary Shirt (S/M) has been placed behind those already in line, so you now have 5 pcs preordered.'.preorderPayLine().' It is listed in My Preorders.');

    expect(Preorder::query()->orderBy('id')->pluck('quantity')->all())->toBe([2, 3])
        ->and($first->refresh())
        ->user_id->toBe($this->student->id)
        ->product_id->toBe($product->id)
        ->product_variant_id->toBe($small->id)
        ->quantity->toBe(2)
        ->status->toBe(PreorderStatus::Active);
});

test('a preorder keeps the price on the day it was placed, to show if the price changes later', function () {
    [$product, $small] = preorderShirt();
    $product->update(['price_centavos' => 50000]);

    $this->actingAs($this->student)
        ->post(route('my-preorders.store', $product), ['product_variant_id' => $small->id, 'quantity' => '2'])
        ->assertSessionHasNoErrors();
    expect(Preorder::sole()->price_centavos)->toBe(50000);

    $product->update(['price_centavos' => 52000]);

    $this->get(route('my-preorders.index'))
        ->assertInertia(fn (Assert $page) => $page->where('preorders.data.0.preordered_price_centavos', 50000));
});

test('the student is told their preorder was received, with each size', function () {
    Notification::fake();
    [$product, $small, $large] = preorderShirt();

    $this->actingAs($this->student)
        ->post(route('my-preorders.store', $product), ['items' => [
            ['product_variant_id' => $small->id, 'quantity' => '2'],
            ['product_variant_id' => $large->id, 'quantity' => '1'],
        ]])
        ->assertSessionHasNoErrors();

    Notification::assertSentToTimes($this->student, PreorderReceived::class, 1);
    Notification::assertSentTo($this->student, PreorderReceived::class, function (PreorderReceived $notice) {
        $push = $notice->toPush($this->student);

        return $push['title'] === 'Preorder received: 42nd Anniversary Shirt'
            && $push['body'] === '2 × S/M, 1 × M/L are in My Preorders. You will be notified when they are here.'
            && $notice->toArray($this->student)['lines'] === [['variant_label' => 'S/M', 'quantity' => 2], ['variant_label' => 'M/L', 'quantity' => 1]];
    });
});

test('preordering a size again cannot go past 99 in all', function () {
    [$product, $small] = preorderShirt();
    $this->actingAs($this->student);
    $this->post(route('my-preorders.store', $product), ['product_variant_id' => $small->id, 'quantity' => '98']);

    $this->post(route('my-preorders.store', $product), ['product_variant_id' => $small->id, 'quantity' => '2'])
        ->assertSessionHasErrors(['quantity' => 'You already preordered 98 pcs of 42nd Anniversary Shirt (S/M). You can get at most 99 of one item in all. Contact the PROWARE office to get more.']);

    expect(Preorder::sole()->quantity)->toBe(98);
});

test('the preorder form explains what is wrong', function (Closure $payload, string $field, string $message) {
    [$product, $small] = preorderShirt();

    $this->actingAs($this->student)
        ->post(route('my-preorders.store', $product), $payload($small))
        ->assertSessionHasErrors([$field => $message]);

    expect(Preorder::count())->toBe(0);
})->with([
    'no size chosen' => [fn (ProductVariant $small) => ['quantity' => '1'], 'product_variant_id', 'Choose the size or color you want.'],
    'a size of another product' => [fn (ProductVariant $small) => ['product_variant_id' => ProductVariant::factory()->create()->id, 'quantity' => '1'], 'product_variant_id', 'Choose one of this item\'s sizes or colors.'],
    'none' => [fn (ProductVariant $small) => ['product_variant_id' => $small->id, 'quantity' => '0'], 'quantity', 'The quantity must be at least 1.'],
    'more than 99' => [fn (ProductVariant $small) => ['product_variant_id' => $small->id, 'quantity' => '100'], 'quantity', 'You can get at most 99 of one item. Contact the PROWARE office to get more.'],
]);

test('preorders are taken until the end of the close date', function (string $closesOn, bool $open) {
    [$product, $small] = preorderShirt($closesOn);

    $response = $this->actingAs($this->student)
        ->post(route('my-preorders.store', $product), ['product_variant_id' => $small->id, 'quantity' => '1']);

    if ($open) {
        $response->assertSessionHasNoErrors();
    } else {
        $response->assertSessionHasErrors(['quantity' => 'Preorders for 42nd Anniversary Shirt closed on Oct 2, 2026.']);
    }
})->with([
    'closes today' => ['2026-10-03', true],
    'closed yesterday' => ['2026-10-02', false],
]);

test('only preorder products and sold-out sizes take preorders', function (ProductStatus $status, int $stock, string $field, string $message) {
    $product = Product::factory()->create(['name' => 'Lanyard', 'status' => $status]);
    $variant = ProductVariant::factory()->for($product)->create(['stock_on_hand' => $stock]);

    $this->actingAs($this->student)
        ->post(route('my-preorders.store', $product), ['product_variant_id' => $variant->id, 'quantity' => '1'])
        ->assertSessionHasErrors([$field => $message]);
})->with([
    'in stock' => [ProductStatus::Available, 5, 'product_variant_id', 'Lanyard is in stock. Add it to your cart instead.'],
    'a draft' => [ProductStatus::Draft, 0, 'quantity', 'Lanyard is not open for preorder.'],
]);

test('only students can preorder', function () {
    [$product, $small] = preorderShirt();

    $this->post(route('my-preorders.store', $product), ['product_variant_id' => $small->id, 'quantity' => '1'])
        ->assertRedirect(route('login'));

    $this->actingAs(User::factory()->specialist()->create())
        ->post(route('my-preorders.store', $product), ['product_variant_id' => $small->id, 'quantity' => '1'])
        ->assertForbidden();

    expect(Preorder::count())->toBe(0);
});

test('my preorders lists only the student\'s own preorders', function () {
    [$product, $small, $large] = preorderShirt();
    Preorder::factory()->forVariant($small)->for($this->student, 'student')->create(['quantity' => 2]);
    Preorder::factory()->forVariant($large)->create();

    $this->actingAs($this->student)
        ->get(route('my-preorders.index'))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('storefront/my-preorders')
            ->has('preorders.data', 1)
            ->where('preorders.data.0.variant_label', 'S/M')
            ->where('preorders.data.0.quantity', 2)
            ->where('preorders.data.0.can_cancel', true)
        );
});

test('a student can cancel a preorder while preorders are open, but not after', function () {
    [$product, $small] = preorderShirt();
    $preorder = Preorder::factory()->forVariant($small)->for($this->student, 'student')->create();
    $this->actingAs($this->student);

    $this->travelTo(CarbonImmutable::parse('2026-10-21 08:00', 'Asia/Manila'));
    $this->delete(route('my-preorders.destroy', $preorder))
        ->assertInertiaFlash('toast.type', 'error');
    expect($preorder->refresh()->status)->toBe(PreorderStatus::Active);

    $this->travelTo(CarbonImmutable::parse('2026-10-20 20:00', 'Asia/Manila'));
    $this->delete(route('my-preorders.destroy', $preorder))
        ->assertInertiaFlash('toast.message', 'Your preorder for 42nd Anniversary Shirt has been cancelled. Nothing needs to be paid.');

    expect($preorder->refresh())
        ->status->toBe(PreorderStatus::Cancelled)
        ->cancelled_at->not->toBeNull();
});

test('a student cannot cancel another student\'s preorder', function () {
    [, $small] = preorderShirt();
    $preorder = Preorder::factory()->forVariant($small)->create();

    $this->actingAs($this->student)
        ->delete(route('my-preorders.destroy', $preorder))
        ->assertNotFound();

    expect($preorder->refresh()->status)->toBe(PreorderStatus::Active);
});

test('the specialist sees how many students preordered each size, not counting cancelled ones', function () {
    [$shirt, $small, $large] = preorderShirt('2026-10-20');
    [$hoodie] = preorderShirt('2026-10-10', 'Anniversary Hoodie');
    markPreorderPaid(Preorder::factory()->forVariant($small)->create(['quantity' => 2]));
    Preorder::factory()->forVariant($small)->create(['quantity' => 1]);
    Preorder::factory()->forVariant($large)->create(['quantity' => 4]);
    Preorder::factory()->forVariant($large)->cancelled()->create(['quantity' => 9]);

    $this->actingAs(User::factory()->specialist()->create())
        ->get(route('preorders.index', ['stage' => 'all']))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('preorders/index')
            ->where('products.data.0.name', 'Anniversary Hoodie')
            ->where('products.data.1.name', '42nd Anniversary Shirt')
            ->where('products.data.1.students_count', 3)
            ->where('products.data.1.pieces_total', 7)
            ->where('products.data.1.paid_pieces', 2)
            ->where('products.data.1.variants', [
                ['id' => $small->id, 'label' => 'S/M', 'estore_item_code' => null, 'students' => 2, 'pieces' => 3, 'paid_pieces' => 2, 'free_to_sell' => 0, 'not_restocked' => false],
                ['id' => $large->id, 'label' => 'M/L', 'estore_item_code' => null, 'students' => 1, 'pieces' => 4, 'paid_pieces' => 0, 'free_to_sell' => 0, 'not_restocked' => false],
            ])
            ->where('summary.open', ['products' => 2, 'students' => 3, 'pieces' => 7])
        );
});

test('preorder products move from taking preorders to to order to arrived', function () {
    Notification::fake();
    [$open, $openSize] = preorderShirt('2026-10-20', 'Intramurals Jersey');
    [$closed, $closedSize] = preorderShirt('2026-10-02', 'STI Mug');
    $arriving = Product::factory()->create(['name' => 'Chibi Keychain', 'status' => ProductStatus::Preorder, 'preorders_close_on' => '2026-10-02']);
    $arrivingSize = ProductVariant::factory()->for($arriving)->create(['stock_on_hand' => 5]);
    Preorder::factory()->forVariant($openSize)->create(['quantity' => 1]);
    Preorder::factory()->forVariant($closedSize)->create(['quantity' => 2]);
    markPreorderPaid(Preorder::factory()->forVariant($arrivingSize)->for($this->student, 'student')->create(['quantity' => 3]));
    $specialist = User::factory()->specialist()->create();

    $this->actingAs($specialist)->put(route('products.update', $arriving), [
        'name' => 'Chibi Keychain', 'sold_by_piece' => '1', 'price' => '25', 'status' => 'available', 'sale_price' => '',
        'low_stock_alert_at' => '5',
        'category' => 'proware_merchandise', 'store_type' => 'accessories', 'photos' => [['id' => $arriving->photos()->create(['path' => 'products/a.jpg', 'position' => 0])->id, 'label' => '']], 'packs' => [], 'options' => [],
        'variants' => [['combination' => '', 'estore_item_code' => '', 'estore_pack_key' => '', 'price' => '']],
    ])->assertSessionHasNoErrors();

    Notification::assertSentTo($this->student, PreorderReady::class);
    expect(Preorder::query()->where('product_id', $arriving->id)->sole())
        ->status->toBe(PreorderStatus::Held)
        ->arrived_at->not->toBeNull();

    $this->get(route('preorders.index', ['stage' => 'all']))->assertInertia(fn (Assert $page) => $page
        ->where('products.data.0.name', 'STI Mug')
        ->where('products.data.0.stage', 'to_order')
        ->where('products.data.1.name', 'Intramurals Jersey')
        ->where('products.data.1.stage', 'open')
        ->where('products.data.2.name', 'Chibi Keychain')
        ->where('products.data.2.stage', 'arrived')
        ->where('products.data.2.pieces_total', 3)
        ->where('summary', [
            'sold_out' => ['products' => 0, 'students' => 0, 'pieces' => 0],
            'open' => ['products' => 1, 'students' => 1, 'pieces' => 1],
            'to_order' => ['products' => 1, 'students' => 1, 'pieces' => 2],
            'arrived' => ['products' => 1, 'students' => 1, 'pieces' => 3],
        ])
    );
    // The page opens on To order in eStore, as Orders opens on Ready to Release.
    foreach ([[], ['stage' => 'to_order']] as $query) {
        $this->get(route('preorders.index', $query))->assertInertia(fn (Assert $page) => $page
            ->where('filters.stage', 'to_order')
            ->has('products.data', 1)
            ->where('products.data.0.name', 'STI Mug'));
    }

    // The CSV is what to order: only closed preorders, not open or arrived ones.
    $csv = $this->get(route('preorders.export'))->streamedContent();
    expect($csv)->toContain('STI Mug')->not->toContain('Chibi Keychain')->not->toContain('Intramurals Jersey');

    $this->actingAs($this->student)->get(route('my-preorders.index'))->assertInertia(fn (Assert $page) => $page
        ->where('preorders.data.0.status_label', 'Ready to pick up')
        // Paid: no refund, so it can no longer be cancelled.
        ->where('preorders.data.0.can_cancel', false));
});

test('a product\'s details list what to order and who preordered, only when asked', function () {
    [$product, $small] = preorderShirt('2026-10-02');
    $small->update(['estore_item_code' => 'PRSH01-01']);
    Preorder::factory()->forVariant($small)->for($this->student, 'student')->create(['quantity' => 2]);
    $this->actingAs(User::factory()->specialist()->create());

    $this->get(route('preorders.index', ['details' => $product->id]))->assertInertia(fn (Assert $page) => $page
        ->missing('details')
        ->reloadOnly('details', fn (Assert $reload) => $reload
            ->where('details.stage', 'to_order')
            ->where('details.variants.0.estore_item_code', 'PRSH01-01')
            ->where('details.variants.0.pieces', 2)
            ->where('details.preorders.0.student_name', 'Juan Dela Cruz')
            ->where('details.preorders_count', 1)));
});

test('the specialist can see who preordered a product', function () {
    [$product, $small] = preorderShirt();
    Preorder::factory()->forVariant($small)->for($this->student, 'student')->create(['quantity' => 2]);

    $this->actingAs(User::factory()->specialist()->create())
        ->get(route('preorders.show', $product))
        ->assertInertia(fn (Assert $page) => $page
            ->component('preorders/show')
            ->where('product.students_count', 1)
            ->where('preorders.data.0.student_name', 'Juan Dela Cruz')
            ->where('preorders.data.0.student_email', 'delacruz.123456@sti.edu.ph')
            ->where('preorders.data.0.variant_label', 'S/M')
            ->where('preorders.data.0.quantity', 2)
        );
});

test('what to order downloads as a CSV for Excel: closed preorders only, sizes with pieces, and a total', function () {
    [, $small, $large] = preorderShirt('2026-10-02');
    [, , $openLarge] = preorderShirt('2026-10-20', 'Intramurals Jersey');
    $small->update(['estore_item_code' => 'PRSH01-01']);
    $student2 = User::factory()->student()->create(['name' => 'Student 2']);
    Preorder::factory()->forVariant($small)->for($this->student, 'student')->create(['quantity' => 2]);
    Preorder::factory()->forVariant($large)->for($this->student, 'student')->create(['quantity' => 1]);
    Preorder::factory()->forVariant($large)->for($student2, 'student')->create(['quantity' => 3]);
    Preorder::factory()->forVariant($openLarge)->create(['quantity' => 5]);

    $response = $this->actingAs(User::factory()->specialist()->create())
        ->get(route('preorders.export'))
        ->assertOk()
        ->assertDownload('what-to-order-2026-10-03.csv');

    $lines = array_map('str_getcsv', explode("\n", trim(str_replace("\xEF\xBB\xBF", '', $response->streamedContent()))));

    expect($lines)->toBe([
        ['Product', 'Size / Color', 'Item Code', 'Preorders Close', 'No. of Students', 'Pieces to Order'],
        ['42nd Anniversary Shirt', 'S/M', 'PRSH01-01', 'Oct 2, 2026', '1', '2'],
        ['42nd Anniversary Shirt', 'M/L', '', 'Oct 2, 2026', '2', '4'],
        ['42nd Anniversary Shirt', 'Total', '', '', '2', '6'],
    ]);
});

test('one product\'s preorders so far download without empty sizes or an empty code column', function () {
    [$product, , $large] = preorderShirt('2026-10-20', 'Intramurals Jersey');
    Preorder::factory()->forVariant($large)->create(['quantity' => 5]);

    $response = $this->actingAs(User::factory()->specialist()->create())
        ->get(route('preorders.export', ['product' => $product->id]))
        ->assertOk()
        ->assertDownload('intramurals-jersey-preorders-2026-10-03.csv');

    $lines = array_map('str_getcsv', explode("\n", trim(str_replace("\xEF\xBB\xBF", '', $response->streamedContent()))));

    expect($lines)->toBe([
        ['Product', 'Size / Color', 'Preorders Close', 'No. of Students', 'Pieces to Order'],
        ['Intramurals Jersey', 'M/L', 'Oct 20, 2026', '1', '5'],
    ]);
});

test('the specialist can move the close date to take more preorders', function () {
    [$product] = preorderShirt('2026-10-02');
    $this->actingAs(User::factory()->specialist()->create());

    $this->patch(route('preorders.close-date', $product), ['preorders_close_on' => '2026-09-30'])
        ->assertSessionHasErrors(['preorders_close_on' => 'The close date cannot be in the past.']);

    $this->patch(route('preorders.close-date', $product), ['preorders_close_on' => '2026-10-25'])
        ->assertSessionHasNoErrors()
        ->assertInertiaFlash('toast.message', 'Preorders for 42nd Anniversary Shirt will now close on Oct 25, 2026.');

    expect($product->refresh()->preorders_close_on->toDateString())->toBe('2026-10-25')
        ->and($product->acceptsPreorders())->toBeTrue();
});

test('a product that is no longer on preorder keeps its close date', function () {
    $product = Product::factory()->create(['name' => 'Lanyard', 'status' => ProductStatus::Available]);

    $this->actingAs(User::factory()->specialist()->create())
        ->patch(route('preorders.close-date', $product), ['preorders_close_on' => '2026-10-25'])
        ->assertSessionHasErrors(['preorders_close_on' => 'Lanyard is no longer a Preorder product.']);
});

test('a preorder product needs a close date that is not in the past', function () {
    $this->actingAs(User::factory()->specialist()->create());
    $form = [
        'name' => 'Anniversary Shirt', 'sold_by_piece' => '1', 'price' => '350', 'status' => 'draft', 'sale_price' => '',
        'low_stock_alert_at' => '5',
        'category' => 'proware_merchandise', 'store_type' => 'accessories', 'photos' => [], 'packs' => [], 'options' => [],
        'variants' => [['combination' => '', 'estore_item_code' => '', 'estore_pack_key' => '', 'price' => '']],
        'expected_arrival_from' => '2026-10-15', 'expected_arrival_to' => '2026-10-22',
    ];
    $product = Product::factory()->create(['status' => ProductStatus::Preorder, 'preorders_close_on' => '2026-10-01']);
    ProductVariant::factory()->for($product)->create();
    $product->photos()->create(['path' => 'products/a.jpg', 'position' => 0]);

    $this->put(route('products.update', $product), [...$form, 'status' => 'preorder', 'photos' => [['id' => $product->photos()->value('id'), 'label' => '']], 'preorders_close_on' => ''])
        ->assertSessionHasErrors(['preorders_close_on' => 'Choose the last day students can preorder.']);

    $this->put(route('products.update', $product), [...$form, 'status' => 'preorder', 'photos' => [['id' => $product->photos()->value('id'), 'label' => '']], 'preorders_close_on' => '2026-09-30'])
        ->assertSessionHasErrors(['preorders_close_on' => 'The close date cannot be in the past.']);

    $this->put(route('products.update', $product), [...$form, 'status' => 'preorder', 'photos' => [['id' => $product->photos()->value('id'), 'label' => '']], 'preorders_close_on' => '2026-10-01'])
        ->assertSessionHasNoErrors();
});

test('the storefront says until when a product can be preordered', function () {
    preorderShirt('2026-10-20');
    preorderShirt('2026-10-02', 'Closed Hoodie');

    $tiles = collect($this->get('/')->inertiaProps('comingSoon'))->keyBy('name');

    expect($tiles['42nd Anniversary Shirt'])->toMatchArray(['preorders_close_on' => '2026-10-20', 'accepts_preorders' => true])
        ->and($tiles['Closed Hoodie'])->toMatchArray(['accepts_preorders' => false]);
});

test('students land on the storefront and cannot open staff pages', function () {
    $this->actingAs($this->student);

    $this->get(route('dashboard'))->assertRedirect(route('home'));
    $this->get(route('products.index'))->assertForbidden();
    $this->get(route('preorders.index'))->assertForbidden();
    $this->get(route('purchase-orders.index'))->assertForbidden();
});
