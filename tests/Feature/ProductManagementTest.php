<?php

use App\Enums\PreorderStatus;
use App\Enums\ProductCategory;
use App\Enums\ProductStatus;
use App\Models\Preorder;
use App\Models\Product;
use App\Models\ProductPack;
use App\Models\ProductPhoto;
use App\Models\ProductVariant;
use App\Models\StockMovement;
use App\Models\User;
use App\Services\Products\ProductVariants;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Inertia\Testing\AssertableInertia as Assert;

beforeEach(function () {
    Storage::fake('public');
});

/**
 * A valid Add Product form, changed by $overrides.
 *
 * @param  array<string, mixed>  $overrides
 * @return array<string, mixed>
 */
function productForm(array $overrides = []): array
{
    return array_merge([
        'name' => '42nd Anniversary Shirt',
        'sold_by_piece' => '1',
        'price' => '350',
        'status' => 'available',
        'sale_price' => '',
        'low_stock_alert_at' => '5',
        'category' => 'proware_merchandise', 'store_type' => 'accessories',
        'photos' => [
            ['file' => UploadedFile::fake()->image('front.jpg'), 'label' => 'Front'],
        ],
        'packs' => [],
        'options' => [],
        'variants' => [['combination' => '', 'estore_item_code' => '', 'estore_pack_key' => '', 'price' => '']],
    ], $overrides);
}

/**
 * A new pack as the form sends it, changed by $overrides.
 *
 * @param  array<string, mixed>  $overrides
 * @return array<string, mixed>
 */
function packInput(array $overrides = []): array
{
    return array_merge([
        'key' => 'new-1',
        'id' => '',
        'name' => 'Pack',
        'pieces' => '50',
        'sold_to_students' => '0',
        'price' => '',
    ], $overrides);
}

test('the most per buyer is optional, and must be a whole number from 1 to 10,000', function () {
    $this->actingAs(User::factory()->specialist()->create());

    $this->post(route('products.store'), productForm(['most_per_buyer' => '0']))
        ->assertSessionHasErrors(['most_per_buyer' => 'The most per buyer must be at least 1, or leave it empty for no limit.']);
    $this->post(route('products.store'), productForm(['most_per_buyer' => '10001']))
        ->assertSessionHasErrors(['most_per_buyer' => 'The most per buyer cannot be more than 10,000.']);
    $this->post(route('products.store'), productForm(['most_per_buyer' => 'two']))
        ->assertSessionHasErrors(['most_per_buyer' => 'Enter the most per buyer as a whole number, e.g. 2, or leave it empty for no limit.']);
    expect(Product::count())->toBe(0);

    $this->post(route('products.store'), productForm(['most_per_buyer' => '2']))->assertSessionHasNoErrors();
    $this->post(route('products.store'), productForm(['name' => 'STI Lanyard', 'most_per_buyer' => '']))->assertSessionHasNoErrors();

    expect(Product::query()->orderBy('id')->pluck('most_per_buyer')->all())->toBe([2, null]);
});

test('only the Specialist and the School Admin manage products', function () {
    $this->actingAs(User::factory()->cashier()->create());

    $this->get(route('products.index'))->assertForbidden();
    $this->get(route('products.create'))->assertForbidden();
    $this->post(route('products.store'), productForm())->assertForbidden();
});

test('a specialist can add a product with photos, options and variants', function () {
    $this->actingAs(User::factory()->specialist()->create())
        ->post(route('products.store'), productForm([
            'name' => '  Aquaflask  ',
            'price' => '850',
            'photos' => [
                ['file' => UploadedFile::fake()->image('front.jpg'), 'label' => 'Front'],
                ['file' => UploadedFile::fake()->image('side.png'), 'label' => ''],
            ],
            'options' => [
                ['name' => 'Color', 'choices' => ['Blue', 'Black']],
                ['name' => 'Capacity', 'choices' => ['22 oz', '32 oz']],
            ],
            'variants' => [
                ['combination' => 'Color: Blue | Capacity: 22 oz', 'estore_item_code' => 'prtm01 – 01', 'price' => ''],
                ['combination' => 'Color: Blue | Capacity: 32 oz', 'estore_item_code' => 'prtm01 – 02', 'price' => '950.50'],
                ['combination' => 'Color: Black | Capacity: 22 oz', 'estore_item_code' => 'prtm01 – 03', 'price' => ''],
                ['combination' => 'Color: Black | Capacity: 32 oz', 'estore_item_code' => 'prtm01 – 04', 'price' => ''],
            ],
        ]))
        ->assertRedirect(route('products.index'))
        ->assertSessionHasNoErrors();

    $product = Product::sole();

    expect($product)
        ->name->toBe('Aquaflask')
        ->price_centavos->toBe(85000)
        ->status->toBe(ProductStatus::Available)
        ->sale_price_centavos->toBeNull()
        ->and($product->photos->pluck('label')->all())->toBe(['Front', null])
        ->and($product->mainPhoto->label)->toBe('Front')
        ->and($product->options->map->only(['name', 'choices'])->all())->toBe([
            ['name' => 'Color', 'choices' => ['Blue', 'Black']],
            ['name' => 'Capacity', 'choices' => ['22 oz', '32 oz']],
        ])
        ->and($product->variants->map->only(['combination', 'estore_item_code', 'price_centavos'])->all())->toBe([
            ['combination' => 'Color: Blue | Capacity: 22 oz', 'estore_item_code' => 'PRTM01-01', 'price_centavos' => null],
            ['combination' => 'Color: Blue | Capacity: 32 oz', 'estore_item_code' => 'PRTM01-02', 'price_centavos' => 95050],
            ['combination' => 'Color: Black | Capacity: 22 oz', 'estore_item_code' => 'PRTM01-03', 'price_centavos' => null],
            ['combination' => 'Color: Black | Capacity: 32 oz', 'estore_item_code' => 'PRTM01-04', 'price_centavos' => null],
        ]);

    foreach ($product->photos as $photo) {
        disk('public')->assertExists($photo->path);
    }
});

test('a product without options gets one default variant', function () {
    $this->actingAs(User::factory()->specialist()->create())
        ->post(route('products.store'), productForm([
            'variants' => [['combination' => '', 'estore_item_code' => 'PRCU01-01', 'price' => '']],
        ]));

    expect(ProductVariant::sole())
        ->combination->toBe('')
        ->choices->toBe([])
        ->estore_item_code->toBe('PRCU01-01');
});

test('editing a product that is on sale keeps its sale', function () {
    $product = Product::factory()->create(['status' => ProductStatus::OnSale, 'price_centavos' => 35000, 'sale_price_centavos' => 30000, 'sale_ends_at' => now()->addDays(3)]);
    ProductVariant::factory()->for($product)->create();

    $this->actingAs(User::factory()->specialist()->create())
        ->put(route('products.update', $product), productForm(['status' => 'on_sale', 'name' => 'Lanyard']))
        ->assertSessionHasNoErrors();

    expect($product->refresh())
        ->name->toBe('Lanyard')
        ->status->toBe(ProductStatus::OnSale)
        ->sale_price_centavos->toBe(30000)
        ->sale_ends_at->not->toBeNull();
});

test('a draft can be saved without a photo but other statuses cannot', function (string $status, bool $allowed) {
    $response = $this->actingAs(User::factory()->specialist()->create())
        ->post(route('products.store'), productForm(['status' => $status, 'photos' => []]));

    if ($allowed) {
        $response->assertSessionHasNoErrors();
    } else {
        $response->assertSessionHasErrors(['photos' => 'Add at least one photo. Only a Draft can be saved without a photo.']);
    }
})->with([
    'draft' => ['draft', true],
    'preorder' => ['preorder', false],
    'available' => ['available', false],
]);

test('two products cannot have the same name, but an older duplicate keeps its name when edited', function () {
    Product::factory()->create(['name' => 'STI Mug']);
    $older = Product::factory()->create(['name' => 'STI MUG']);
    ProductVariant::factory()->for($older)->create();
    $this->actingAs(User::factory()->specialist()->create());

    $this->post(route('products.store'), productForm(['name' => '  sti mug ']))
        ->assertSessionHasErrors(['name' => 'There is already a product named "STI Mug". Use another name, or edit that product.']);

    $this->put(route('products.update', $older), productForm(['name' => 'STI MUG', 'status' => 'draft', 'photos' => []]))
        ->assertSessionHasNoErrors();
});

test('a product name is saved in one style: capitalized words, school abbreviations in capitals', function (string $typed, string $saved) {
    $this->actingAs(User::factory()->specialist()->create());

    $this->post(route('products.store'), productForm(['name' => $typed]))->assertSessionHasNoErrors();

    expect(Product::query()->sole()->name)->toBe($saved);
})->with([
    'all capitals' => ['43 STI SHIRT', '43 STI Shirt'],
    'a lowercase word' => ['Student Information form', 'Student Information Form'],
    'all lowercase with a program code' => ['  bsit   polo  ', 'BSIT Polo'],
    'small joining words' => ['SET OF PENS FOR STI', 'Set of Pens for STI'],
    'digits and mixed capitals kept' => ['42nd AquaFlask Bottle', '42nd AquaFlask Bottle'],
    'hyphen and brackets' => ['chibi keychain - it (FEMALE)', 'Chibi Keychain - IT (Female)'],
]);

test('a name that only differs in capitals from another product is refused', function () {
    Product::factory()->create(['name' => 'STI Mug']);
    $this->actingAs(User::factory()->specialist()->create());

    $this->post(route('products.store'), productForm(['name' => 'STI  MUG']))
        ->assertSessionHasErrors(['name' => 'There is already a product named "STI Mug". Use another name, or edit that product.']);
});

test('the form explains what is wrong', function (array $overrides, string $field, string $message) {
    $this->actingAs(User::factory()->specialist()->create())
        ->post(route('products.store'), productForm($overrides))
        ->assertSessionHasErrors([$field => $message]);

    expect(Product::count())->toBe(0);
})->with([
    'no name' => [['name' => ''], 'name', 'Enter the product name.'],
    'no price per piece' => [['price' => ''], 'price', 'Enter the Selling Price per piece (set by Head Office).'],
    'no category' => [['category' => ''], 'category', 'Choose the category, as on the eStore order.'],
    'no type' => [['store_type' => ''], 'store_type', 'Choose the product type.'],
    'an unknown type' => [['store_type' => 'food'], 'store_type', 'Choose Uniforms, Clothing, Bags & Caps, Tumblers & Mugs, School Supplies or Accessories.'],
    'unknown category' => [['category' => 'shoes'], 'category', 'Choose PROWARE Merchandise, Tertiary Uniform, SHS Uniform or Marketing.'],
    'no low-stock number' => [['low_stock_alert_at' => ''], 'low_stock_alert_at', 'Enter the safety stock, the pieces always kept, e.g. 5.'],
    'price in words' => [['price' => 'three fifty'], 'price', 'Enter the Selling Price in pesos, e.g. 350 or 350.50.'],
    'price above ₱100,000' => [['price' => '100000.01'], 'price', 'The Selling Price cannot be more than ₱100,000.00.'],
    'an endless price' => [['price' => '5353453535353535353453453535675675675675675756756756756756'], 'price', 'The Selling Price cannot be more than ₱100,000.00.'],
    'pack price above ₱100,000' => [['packs' => [packInput(['price' => '100001'])]], 'packs.0.price', 'The pack price cannot be more than ₱100,000.00.'],
    'on sale from the form' => [['status' => 'on_sale', 'sale_price' => '300'], 'status', 'Choose Draft, Preorder or Available. To put a product on sale, use Put on Sale on the Products list.'],
    'not sold by the piece or by a pack' => [['sold_by_piece' => '0', 'price' => ''], 'sold_by_piece', 'Choose how students buy it: by the piece, by a pack, or both.'],
    'pack of one piece' => [['packs' => [packInput(['pieces' => '1'])]], 'packs.0.pieces', 'A pack has at least 2 pieces.'],
    'pack without its number of pieces' => [['packs' => [packInput(['pieces' => ''])]], 'packs.0.pieces', 'Enter how many pieces are in one pack.'],
    'pack sold without a price' => [['packs' => [packInput(['sold_to_students' => '1', 'price' => ''])]], 'packs.0.price', 'Enter the price students pay for one Pack.'],
    'pack named piece' => [['packs' => [packInput(['name' => 'Pieces'])]], 'packs.0.name', 'Stock is already counted by the piece. Name the pack something else, e.g. Pack or Box.'],
    'two packs with the same name' => [['packs' => [packInput(), packInput(['key' => 'new-2', 'name' => 'pack'])]], 'packs.1.name', 'Two packs have the same name.'],
    'variant sent by a removed pack' => [['variants' => [['combination' => '', 'estore_item_code' => 'PRLY01-01', 'estore_pack_key' => 'new-9', 'price' => '']]], 'variants.0.estore_pack_key', 'That pack was removed. Choose how Head Office sends this item again.'],
    'photo not a picture' => [['photos' => [['file' => UploadedFile::fake()->create('po.pdf', 10, 'application/pdf'), 'label' => '']]], 'photos.0.file', 'Photos must be JPG, PNG or WEBP pictures.'],
    'photo too large' => [['photos' => [['file' => UploadedFile::fake()->image('big.jpg')->size(10241), 'label' => '']]], 'photos.0.file', 'Each photo must be 10 MB or smaller.'],
    'option without name' => [['options' => [['name' => '', 'choices' => ['S']]]], 'options.0.name', 'Give every option a name, e.g. Size or Color.'],
    'two options with the same name' => [['options' => [['name' => 'Size', 'choices' => ['S']], ['name' => 'size', 'choices' => ['M']]]], 'options.1.name', 'Two options have the same name.'],
    'same choice twice' => [['options' => [['name' => 'Size', 'choices' => ['M', 'm']]]], 'options.0.choices', 'The option "Size" has the same choice twice.'],
]);

test('an option with no choices yet does not block saving and is not saved', function () {
    $this->actingAs(User::factory()->specialist()->create())
        ->post(route('products.store'), productForm([
            'options' => [
                ['name' => 'Size', 'choices' => ['S', 'M']],
                ['name' => 'Program'],
                ['name' => ''],
            ],
            'variants' => [
                ['combination' => 'Size: S', 'estore_item_code' => '', 'price' => ''],
                ['combination' => 'Size: M', 'estore_item_code' => '', 'price' => ''],
            ],
        ]))
        ->assertSessionHasNoErrors();

    $product = Product::sole();

    expect($product->options->pluck('name')->all())->toBe(['Size'])
        ->and($product->variants->pluck('combination')->all())->toBe(['Size: S', 'Size: M']);
});

test('two options of one product cannot have the same Item Code', function () {
    $this->actingAs(User::factory()->specialist()->create());
    $form = fn (string $redCode) => productForm([
        'options' => [['name' => 'Color', 'choices' => ['Black', 'Red']]],
        'variants' => [
            ['combination' => 'Color: Black', 'estore_item_code' => 'PRUM01-01', 'estore_pack_key' => '', 'price' => ''],
            ['combination' => 'Color: Red', 'estore_item_code' => $redCode, 'estore_pack_key' => '', 'price' => ''],
        ],
    ]);

    $this->post(route('products.store'), $form('prum01 - 01'))
        ->assertSessionHasErrors(['variants.1.estore_item_code' => 'Each option needs its own Item Code. PRUM01-01 is already on Black.']);

    $this->post(route('products.store'), $form('PRUM01-02'))->assertSessionHasNoErrors();

    expect(Product::sole()->variants->pluck('estore_item_code')->all())->toBe(['PRUM01-01', 'PRUM01-02']);
});

test('an eStore Item Code already on another product is refused', function () {
    $other = Product::factory()->create(['name' => 'Chibi Keychain']);
    ProductVariant::factory()->for($other)->create(['estore_item_code' => 'PRCU01-01']);

    $this->actingAs(User::factory()->specialist()->create())
        ->post(route('products.store'), productForm([
            'variants' => [['combination' => '', 'estore_item_code' => 'PRCU01-01', 'price' => '']],
        ]))
        ->assertSessionHasErrors(['variants.0.estore_item_code' => 'The Item Code PRCU01-01 already belongs to "Chibi Keychain".']);
});

test('editing keeps, removes, adds and reorders photos', function () {
    $product = Product::factory()->create();
    $front = ProductPhoto::factory()->for($product)->create(['label' => 'Front', 'position' => 0]);
    $back = ProductPhoto::factory()->for($product)->create(['label' => 'Back', 'position' => 1]);
    Storage::disk('public')->put($front->path, 'front');
    Storage::disk('public')->put($back->path, 'back');

    $this->actingAs(User::factory()->specialist()->create())
        ->put(route('products.update', $product), productForm([
            'photos' => [
                ['file' => UploadedFile::fake()->image('side.jpg'), 'label' => 'Side'],
                ['id' => $front->id, 'label' => 'Front view'],
            ],
        ]))
        ->assertSessionHasNoErrors();

    $photos = $product->fresh()->photos;

    expect($photos->pluck('label')->all())->toBe(['Side', 'Front view'])
        ->and($photos->last()->id)->toBe($front->id)
        ->and(ProductPhoto::find($back->id))->toBeNull();

    disk('public')->assertMissing($back->path);
    disk('public')->assertExists($front->path);
});

test('editing options keeps the variants that still exist and gives new ones their own code', function () {
    $specialist = User::factory()->specialist()->create();
    $this->actingAs($specialist)->post(route('products.store'), productForm([
        'options' => [['name' => 'Size', 'choices' => ['S', 'M']]],
        'variants' => [
            ['combination' => 'Size: S', 'estore_item_code' => 'PRSH01-01-S', 'price' => ''],
            ['combination' => 'Size: M', 'estore_item_code' => 'PRSH01-01-M', 'price' => ''],
        ],
    ]));
    $product = Product::sole();
    $small = $product->variants()->where('combination', 'Size: S')->sole();

    $this->put(route('products.update', $product), productForm([
        'photos' => [['id' => $product->mainPhoto->id, 'label' => 'Front']],
        'options' => [['name' => 'Size', 'choices' => ['S', 'L']]],
        'variants' => [
            ['combination' => 'Size: S', 'estore_item_code' => 'PRSH01-01-S', 'price' => ''],
            ['combination' => 'Size: L', 'estore_item_code' => 'PRSH01-01-L', 'price' => ''],
        ],
    ]))->assertSessionHasNoErrors();

    $variants = $product->fresh()->variants;

    expect($variants->pluck('estore_item_code', 'combination')->all())->toBe([
        'Size: S' => 'PRSH01-01-S',
        'Size: L' => 'PRSH01-01-L',
    ])->and($variants->first()->id)->toBe($small->id);
});

test('each size and color can have its own Item Code', function () {
    $this->actingAs(User::factory()->specialist()->create())
        ->post(route('products.store'), productForm([
            'options' => [['name' => 'Color', 'choices' => ['Black', 'Blue']]],
            'variants' => [
                ['combination' => 'Color: Black', 'estore_item_code' => 'PRUM01-01', 'price' => ''],
                ['combination' => 'Color: Blue', 'estore_item_code' => 'PRUM01-02', 'price' => ''],
            ],
        ]))
        ->assertSessionHasNoErrors();

    expect(Product::sole()->variants->pluck('estore_item_code', 'combination')->all())
        ->toBe(['Color: Black' => 'PRUM01-01', 'Color: Blue' => 'PRUM01-02']);
});

test('variants may have their own Selling Price', function () {
    $this->actingAs(User::factory()->specialist()->create())
        ->post(route('products.store'), productForm([
            'price' => '300',
            'options' => [['name' => 'Size', 'choices' => ['S', 'XL']]],
            'variants' => [
                ['combination' => 'Size: S', 'estore_item_code' => 'PRJK01-01-S', 'price' => ''],
                ['combination' => 'Size: XL', 'estore_item_code' => 'PRJK01-01-XL', 'price' => '350'],
            ],
        ]))
        ->assertSessionHasNoErrors();

    expect(ProductVariant::query()->orderBy('id')->get()->map->only(['estore_item_code', 'price_centavos'])->all())->toBe([
        ['estore_item_code' => 'PRJK01-01-S', 'price_centavos' => null],
        ['estore_item_code' => 'PRJK01-01-XL', 'price_centavos' => 35000],
    ]);
});

test('the list can be searched by name and filtered by status', function () {
    Product::factory()->create(['name' => '42nd Anniversary Shirt', 'status' => ProductStatus::Preorder]);
    Product::factory()->create(['name' => 'Anniversary Lanyard', 'status' => ProductStatus::Available]);
    Product::factory()->create(['name' => 'Chibi Keychain', 'status' => ProductStatus::Preorder]);

    $this->actingAs(User::factory()->specialist()->create())
        ->get(route('products.index', ['search' => 'anniversary', 'status' => 'preorder']))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('products/index')
            ->has('products.data', 1)
            ->where('products.data.0.name', '42nd Anniversary Shirt')
            ->where('products.data.0.status_label', 'Preorder')
            ->where('filters', ['search' => 'anniversary', 'status' => 'preorder', 'stock' => null, 'slow_days' => 18, 'slow' => 'review', 'slow_from' => null, 'slow_to' => null, 'sold' => 'all'])
        );
});

test('a wrong filter in the list\'s address says which choices there are', function (array $query, string $message) {
    $this->actingAs(User::factory()->specialist()->create())
        ->get(route('products.index', $query))
        ->assertRedirect(route('products.index'))
        ->assertInertiaFlash('toast.message', $message.' The list is shown without its filters.');
})->with([
    'status' => [['status' => 'sold'], 'Choose All, Draft, Preorder, Available or On Sale.'],
    'stock list' => [['stock' => 'wrong'], 'Choose Reorder now, Out of stock or Slow-moving.'],
    'slow-moving period' => [['stock' => 'slow', 'slow' => 'decade'], 'Choose 18 days, 1 week, 1 month, 1 year or From – To.'],
    'pieces sold' => [['stock' => 'slow', 'sold' => 'lots'], 'Choose 5 or fewer, None, 1–2 or 3–5.'],
]);

test('a product\'s View Details shows each size with its stock, held pieces and price, only when asked', function () {
    $product = Product::factory()->create(['name' => 'BSIT Polo', 'status' => ProductStatus::Available, 'price_centavos' => 48000, 'low_stock_alert_at' => 5]);
    ProductVariant::factory()->for($product)->create(['combination' => 'Size: S', 'choices' => [['option' => 'Size', 'choice' => 'S']], 'stock_on_hand' => 6, 'held_pieces' => 2, 'position' => 1]);
    ProductVariant::factory()->for($product)->create(['combination' => 'Size: M', 'choices' => [['option' => 'Size', 'choice' => 'M']], 'stock_on_hand' => 9, 'price_centavos' => 50000, 'position' => 2]);

    $this->actingAs(User::factory()->specialist()->create())
        ->get(route('products.index', ['details' => $product->id]))
        ->assertInertia(fn (Assert $page) => $page
            ->missing('details')
            ->reloadOnly('details', fn (Assert $reload) => $reload
                ->where('details.name', 'BSIT Polo')
                ->where('details.low_stock_alert_at', 5)
                ->has('details.variants', 2)
                ->where('details.variants.0.label', 'S')
                ->where('details.variants.0.choices', [['option' => 'Size', 'choice' => 'S']])
                ->where('details.variants.0.held_pieces', 2)
                ->where('details.variants.0.free_to_sell', 4)
                ->where('details.variants.0.price_centavos', 48000)
                ->where('details.variants.1.price_centavos', 50000)
                ->where('details.variants.1.sale_price_centavos', null)));
});

test('packs are saved, and a variant can say Head Office sends it by a pack', function () {
    $this->actingAs(User::factory()->specialist()->create())
        ->post(route('products.store'), productForm([
            'name' => 'Lanyard',
            'packs' => [
                packInput(['sold_to_students' => '1', 'price' => '900']),
                packInput(['key' => 'new-2', 'name' => ' Box ', 'pieces' => '12', 'price' => '120']),
            ],
            'variants' => [['combination' => '', 'estore_item_code' => 'PRLY01-01', 'estore_pack_key' => 'new-1', 'price' => '']],
        ]))
        ->assertSessionHasNoErrors();

    $product = Product::sole();

    expect($product->packs->map->only(['name', 'pieces', 'sold_to_students', 'price_centavos'])->all())->toBe([
        ['name' => 'Pack', 'pieces' => 50, 'sold_to_students' => true, 'price_centavos' => 90000],
        ['name' => 'Box', 'pieces' => 12, 'sold_to_students' => false, 'price_centavos' => null],
    ])->and($product->variants()->sole()->estore_pack_id)->toBe($product->packs->first()->id);
});

test('a product can be sold by the pack only, without a price per piece', function () {
    $this->actingAs(User::factory()->specialist()->create())
        ->post(route('products.store'), productForm([
            'sold_by_piece' => '0',
            'price' => '350',
            'packs' => [packInput(['sold_to_students' => '1', 'price' => '900'])],
            'variants' => [['combination' => '', 'estore_item_code' => '', 'estore_pack_key' => '', 'price' => '400']],
        ]))
        ->assertSessionHasNoErrors();

    expect(Product::sole())
        ->sold_by_piece->toBeFalse()
        ->price_centavos->toBeNull()
        ->and(ProductVariant::sole()->price_centavos)->toBeNull();
});

test('editing updates the packs kept and removes the others', function () {
    $product = Product::factory()->create();
    $pack = ProductPack::factory()->for($product)->create(['name' => 'Pack', 'pieces' => 50]);
    $box = ProductPack::factory()->for($product)->create(['name' => 'Box', 'pieces' => 12, 'position' => 1]);
    ProductVariant::factory()->for($product)->create();

    $this->actingAs(User::factory()->specialist()->create())
        ->put(route('products.update', $product), productForm([
            'packs' => [packInput(['key' => (string) $pack->id, 'id' => $pack->id, 'name' => 'Bundle', 'pieces' => '100'])],
        ]))
        ->assertSessionHasNoErrors();

    expect($product->packs()->get()->map->only(['id', 'name', 'pieces'])->all())->toBe([
        ['id' => $pack->id, 'name' => 'Bundle', 'pieces' => 100],
    ])->and(ProductPack::find($box->id))->toBeNull();
});

test('a variant that has stock cannot disappear from the product', function (array $choices, array $options, string $message) {
    $product = Product::factory()->create();
    $variant = ProductVariant::factory()->for($product)->create([
        'combination' => ProductVariants::key($choices),
        'choices' => $choices,
        'stock_on_hand' => 10,
    ]);
    StockMovement::factory()->for($variant, 'variant')->create(['quantity' => 10, 'balance_after' => 10]);

    $this->actingAs(User::factory()->specialist()->create())
        ->put(route('products.update', $product), productForm([
            'options' => $options,
            'variants' => [['combination' => 'Size: M', 'estore_item_code' => '', 'estore_pack_key' => '', 'price' => '']],
        ]))
        ->assertSessionHasErrors(['options' => $message]);

    expect($variant->fresh())->not->toBeNull();
})->with([
    'its choice removed' => [
        [['option' => 'Size', 'choice' => 'S/M']],
        [['name' => 'Size', 'choices' => ['M']]],
        '"S/M" already has stock, so it cannot be removed or renamed. Put its choice back.',
    ],
]);

test('options can be added to a product with stock once the Specialist says which variant that stock is', function () {
    $product = Product::factory()->create(['name' => 'STI Ballpen']);
    $variant = ProductVariant::factory()->for($product)->create(['stock_on_hand' => 240]);
    StockMovement::factory()->for($variant, 'variant')->create(['quantity' => 240, 'balance_after' => 240]);
    $preorder = Preorder::factory()->forVariant($variant)->create();
    $colors = [
        'options' => [['name' => 'Color', 'choices' => ['Blue', 'Black']]],
        'variants' => [
            ['combination' => 'Color: Blue', 'estore_item_code' => '', 'estore_pack_key' => '', 'price' => ''],
            ['combination' => 'Color: Black', 'estore_item_code' => '', 'estore_pack_key' => '', 'price' => ''],
        ],
    ];
    $this->actingAs(User::factory()->specialist()->create());

    $this->put(route('products.update', $product), productForm(['name' => 'STI Ballpen', ...$colors]))
        ->assertSessionHasErrors(['existing_stock_combination' => 'Choose which variant the 240 pcs already in stock are.']);
    expect($product->variants()->count())->toBe(1);

    $this->put(route('products.update', $product), productForm(['name' => 'STI Ballpen', ...$colors, 'existing_stock_combination' => 'Color: Black']))
        ->assertSessionHasNoErrors();

    // The same variant, now Black, keeps its stock, history and preorder; Blue starts at 0.
    expect($variant->refresh())->combination->toBe('Color: Black')->stock_on_hand->toBe(240)
        ->and($variant->choices)->toBe([['option' => 'Color', 'choice' => 'Black']])
        ->and($variant->stockMovements()->count())->toBe(1)
        ->and($preorder->refresh()->product_variant_id)->toBe($variant->id)
        ->and($product->variants()->where('combination', 'Color: Blue')->sole()->stock_on_hand)->toBe(0);
});

test('a combination that does not exist is not saved, and can be made available later', function () {
    $this->actingAs(User::factory()->specialist()->create());
    $aquaFlask = fn (array $unavailable) => productForm([
        'name' => 'STI Aqua Flask',
        'options' => [['name' => 'Color', 'choices' => ['Black', 'Pink']], ['name' => 'Capacity', 'choices' => ['22 oz', '32 oz']]],
        'unavailable' => $unavailable,
        'variants' => [],
    ]);

    // Pink does not come in 32 oz.
    $this->post(route('products.store'), $aquaFlask(['Color: Pink | Capacity: 32 oz']))
        ->assertSessionHasNoErrors()
        ->assertInertiaFlash('toast.message', 'STI Aqua Flask has been saved with 3 variants. It is now in the store for students and STI staff.');
    $product = Product::query()->where('name', 'STI Aqua Flask')->sole();

    expect($product->variants()->orderBy('position')->pluck('combination')->all())->toBe([
        'Color: Black | Capacity: 22 oz',
        'Color: Black | Capacity: 32 oz',
        'Color: Pink | Capacity: 22 oz',
    ]);

    // Head Office starts sending Pink in 32 oz: tick it again.
    $this->put(route('products.update', $product), $aquaFlask([]))->assertSessionHasNoErrors();
    expect($product->variants()->count())->toBe(4);

    // Every combination unticked is refused.
    $this->put(route('products.update', $product), $aquaFlask(['Color: Black | Capacity: 22 oz', 'Color: Black | Capacity: 32 oz', 'Color: Pink | Capacity: 22 oz', 'Color: Pink | Capacity: 32 oz']))
        ->assertSessionHasErrors(['options' => 'At least one variant must be available.'])
        ->assertInertiaFlash('toast', ['type' => 'error', 'message' => 'The product was not saved. Correct the highlighted field.']);

    // A combination with stock must stay available.
    $product->variants()->where('combination', 'Color: Black | Capacity: 22 oz')->update(['stock_on_hand' => 5]);
    $this->put(route('products.update', $product), $aquaFlask(['Color: Black | Capacity: 22 oz']))
        ->assertSessionHasErrors(['options' => '"Black / 22 oz" cannot be marked unavailable because it has stock.']);
    expect($product->variants()->count())->toBe(4);
});

test('a size students preordered cannot be removed or renamed, so their preorders are kept', function () {
    $product = Product::factory()->create(['name' => '42nd Anniversary Shirt', 'status' => ProductStatus::Preorder, 'preorders_close_on' => now()->addWeek()->toDateString()]);
    $large = ProductVariant::factory()->for($product)->create(['combination' => ProductVariants::key([['option' => 'Size', 'choice' => 'M/L']]), 'choices' => [['option' => 'Size', 'choice' => 'M/L']]]);
    $cancelledOnly = ProductVariant::factory()->for($product)->create(['combination' => ProductVariants::key([['option' => 'Size', 'choice' => 'XL']]), 'choices' => [['option' => 'Size', 'choice' => 'XL']]]);
    Preorder::factory()->forVariant($large)->count(3)->create();
    Preorder::factory()->forVariant($cancelledOnly)->create(['status' => PreorderStatus::Cancelled]);
    $this->actingAs(User::factory()->specialist()->create());
    $form = fn (array $choices) => productForm([
        'status' => 'preorder',
        'preorders_close_on' => now()->addWeek()->toDateString(),
        'expected_arrival_from' => now()->addWeeks(3)->toDateString(),
        'expected_arrival_to' => now()->addWeeks(4)->toDateString(),
        'options' => [['name' => 'Size', 'choices' => $choices]],
        'variants' => array_map(fn (string $choice): array => ['combination' => "Size: {$choice}", 'estore_item_code' => '', 'estore_pack_key' => '', 'price' => ''], $choices),
    ]);

    // Renaming M/L would delete the 3 preorders on it: refused.
    $this->put(route('products.update', $product), $form(['Medium/Large', 'XL']))
        ->assertSessionHasErrors(['options' => '"M/L" has preorders from 3 students, so it cannot be removed or renamed. Put its choice back.']);
    expect(Preorder::query()->where('product_variant_id', $large->id)->count())->toBe(3);

    // Marking M/L unavailable would delete them too: refused.
    $this->put(route('products.update', $product), [...$form(['M/L', 'XL']), 'unavailable' => ['Size: M/L']])
        ->assertSessionHasErrors(['options' => '"M/L" cannot be marked unavailable because 3 students have preordered it.']);

    // Adding a size, or removing one with only cancelled preorders, is fine.
    $this->put(route('products.update', $product), $form(['M/L', '2XL']))->assertSessionHasNoErrors();
    expect(Preorder::query()->where('product_variant_id', $large->id)->count())->toBe(3)
        ->and($product->variants()->pluck('combination')->all())->toEqualCanonicalizing(['Size: M/L', 'Size: 2XL']);
});

test('the edit form gets the packs, how Head Office sends each item, and the stock', function () {
    $product = Product::factory()->create(['sold_by_piece' => false, 'price_centavos' => null]);
    $pack = ProductPack::factory()->for($product)->soldToStudents(90000)->create(['name' => 'Pack', 'pieces' => 50]);
    ProductVariant::factory()->for($product)->create(['estore_item_code' => 'PRLY01-01', 'estore_pack_id' => $pack->id, 'stock_on_hand' => 120]);

    $this->actingAs(User::factory()->specialist()->create())
        ->get(route('products.edit', $product))
        ->assertInertia(fn (Assert $page) => $page
            ->where('product.sold_by_piece', false)
            ->where('product.price', '')
            ->where('product.packs', [[
                'key' => (string) $pack->id,
                'id' => $pack->id,
                'name' => 'Pack',
                'pieces' => '50',
                'sold_to_students' => true,
                'price' => '900',
            ]])
            ->where('product.variants.0.estore_pack_key', (string) $pack->id)
            ->where('product.variants.0.stock_on_hand', 120)
        );
});

test('the edit form gets the product as the specialist saved it', function () {
    $product = Product::factory()->create(['name' => 'PE Shirt', 'price_centavos' => 35050, 'status' => ProductStatus::Draft]);
    ProductVariant::factory()->for($product)->create(['estore_item_code' => 'PRPE01-01', 'price_centavos' => 40000]);

    $this->actingAs(User::factory()->specialist()->create())
        ->get(route('products.edit', $product))
        ->assertInertia(fn (Assert $page) => $page
            ->component('products/form')
            ->where('product.name', 'PE Shirt')
            ->where('product.price', '350.50')
            ->where('product.status', 'draft')
            ->where('product.variants.0.estore_item_code', 'PRPE01-01')
            ->where('product.variants.0.price', '400')
        );
});

test('the product is saved with its eStore category', function () {
    $this->actingAs(User::factory()->specialist()->create())
        ->post(route('products.store'), productForm(['name' => 'BSIT Polo', 'category' => 'tertiary_uniform']))
        ->assertSessionHasNoErrors();

    $product = Product::query()->where('name', 'BSIT Polo')->sole();

    expect($product->category)->toBe(ProductCategory::TertiaryUniform);

    $this->get(route('products.edit', $product))
        ->assertInertia(fn (Assert $page) => $page
            ->where('product.category', 'tertiary_uniform')
            ->has('categories', 4));
});
