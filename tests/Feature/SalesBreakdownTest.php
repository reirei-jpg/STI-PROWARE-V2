<?php

use App\Enums\OrderStatus;
use App\Enums\ProductCategory;
use App\Enums\ProductStatus;
use App\Enums\StockMovementType;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\StockMovement;
use App\Models\User;
use App\Services\Reports\SalesBreakdown;
use Carbon\CarbonImmutable;
use Inertia\Testing\AssertableInertia as Assert;

/*
 * Panel revision D1: Sales Reports by size, color and grade level, and the
 * stock trend.
 */

beforeEach(function () {
    $this->specialist = User::factory()->specialist()->create();
});

/**
 * A released order line of this many pieces at ₱100 each.
 *
 * @param  list<array{option: string, choice: string}>  $choices
 */
function releasedOptionPieces(Product $product, array $choices, int $pieces): ProductVariant
{
    $variant = ProductVariant::factory()->for($product)->create([
        'combination' => implode(' | ', array_map(fn (array $c): string => "{$c['option']}: {$c['choice']}", $choices)),
        'choices' => $choices,
    ]);

    OrderItem::factory()
        ->for(Order::factory()->create(['status' => OrderStatus::PickedUp, 'picked_up_at' => now()]))
        ->create(['product_id' => $product->id, 'product_variant_id' => $variant->id, 'product_name' => $product->name, 'quantity' => $pieces, 'quantity_short' => 0, 'pieces_per_unit' => 1, 'line_total_centavos' => $pieces * 10000, 'cost_centavos' => $pieces * 6000]);

    return $variant;
}

test('sales are grouped by size, color or grade level with cost and profit, and each table adds up to the total', function () {
    $polo = Product::factory()->create(['name' => 'BSIT Polo', 'category' => ProductCategory::TertiaryUniform]);
    $shirt = Product::factory()->create(['name' => 'Bagong Product', 'category' => ProductCategory::ProwareMerchandise]);
    $pen = Product::factory()->create(['name' => 'STI Ballpen', 'category' => ProductCategory::ProwareMerchandise]);

    releasedOptionPieces($polo, [['option' => 'Size', 'choice' => 'M']], 5);
    releasedOptionPieces($shirt, [['option' => 'Size', 'choice' => 'M'], ['option' => 'Program', 'choice' => 'Grade 11 (Senior High)'], ['option' => 'Color', 'choice' => 'Red']], 3);
    releasedOptionPieces($pen, [], 2);

    [$from, $to] = [now()->startOfMonth()->toImmutable(), now()->endOfDay()->toImmutable()];
    $size = SalesBreakdown::byOption($from, $to, 'size');
    $sum = fn (array $rows): int => array_sum(array_column($rows, 'pieces'));

    expect($size['pieces'])->toBe(10)
        ->and($size['price_total_centavos'])->toBe(100000)
        ->and($size['cost_total_centavos'])->toBe(60000)
        ->and($size['profit_centavos'])->toBe(40000)
        ->and($size['rows'][0])->toMatchArray(['label' => 'M', 'products' => 2, 'pieces' => 8, 'price_total_centavos' => 80000, 'cost_total_centavos' => 48000, 'profit_centavos' => 32000, 'share' => 80.0, 'top' => 'BSIT Polo 5, Bagong Product 3'])
        ->and(collect($size['rows'])->firstWhere('label', 'No size')['pieces'])->toBe(2)
        ->and($sum(SalesBreakdown::byOption($from, $to, 'color')['rows']))->toBe(10)
        ->and(collect(SalesBreakdown::byOption($from, $to, 'color')['rows'])->firstWhere('label', 'Red')['pieces'])->toBe(3)
        ->and(collect(SalesBreakdown::byOption($from, $to, 'grade')['rows'])->pluck('pieces', 'label')->all())->toBe(['College' => 5, 'Grade 11' => 3, 'Not grade-specific' => 2]);

    // View Details: every sale in Size M.
    $sales = SalesBreakdown::optionSales($from, $to, 'size', 'M')['sales'];
    expect($sales)->toHaveCount(2)
        ->and(array_column($sales, 'product_name'))->toEqualCanonicalizing(['BSIT Polo', 'Bagong Product'])
        ->and(array_sum(array_column($sales, 'pieces')))->toBe(8);
});
test('grade levels come from the Program option, then the category', function (?string $program, ?ProductCategory $category, string $grade) {
    expect(SalesBreakdown::gradeOf($program, $category))->toBe($grade);
})->with([
    ['Grade 12 (Senior High)', null, 'Grade 12'],
    ['BSIT', null, 'College'],
    [null, ProductCategory::TertiaryUniform, 'College'],
    [null, ProductCategory::ShsUniform, 'Senior High'],
    [null, ProductCategory::ProwareMerchandise, 'Not grade-specific'],
]);

test('the stock trend shows what came in and went out each day, and the stock at the end', function () {
    $this->travelTo(CarbonImmutable::parse('2026-11-24 15:00', 'Asia/Manila'));
    $variant = ProductVariant::factory()->for(Product::factory()->create())->create(['stock_on_hand' => 12]);
    $move = fn (StockMovementType $type, int $quantity, string $at) => StockMovement::factory()->for($variant, 'variant')->create(['type' => $type, 'quantity' => $quantity, 'balance_after' => 0, 'created_at' => $at]);
    $move(StockMovementType::Delivery, 20, '2026-11-02 09:00');
    $move(StockMovementType::Sale, -5, '2026-11-02 10:00');
    $move(StockMovementType::Correction, -1, '2026-11-10 10:00');
    $move(StockMovementType::Sale, -2, '2026-11-24 09:00');

    $trend = SalesBreakdown::stockTrend(CarbonImmutable::parse('2026-11-01'), CarbonImmutable::parse('2026-11-24')->endOfDay(), $variant->product_id);
    $byDay = collect($trend['rows'])->keyBy('from');

    expect($trend['by'])->toBe('day')
        ->and($byDay['2026-11-02'])->toMatchArray(['received' => 20, 'sold' => 5, 'stock_at_end' => 15])
        ->and($byDay['2026-11-10'])->toMatchArray(['corrections' => -1, 'stock_at_end' => 14])
        ->and($byDay['2026-11-24'])->toMatchArray(['sold' => 2, 'stock_at_end' => 12]);
});

test('the Sales Reports page has the By Size, By Color, By Grade, Fast & Slow Moving and Stock Trend tabs, and refuses what does not exist', function () {
    $this->actingAs($this->specialist);

    foreach (['size', 'color', 'grade'] as $group) {
        $this->get(route('sales-reports.index', ['tab' => $group]))
            ->assertInertia(fn (Assert $page) => $page->where('options.group', $group)->where('movement', null));
    }
    $this->get(route('sales-reports.inventory', ['tab' => 'movement']))
        ->assertInertia(fn (Assert $page) => $page->has('movement.rows.data')->where('options', null));
    $this->get(route('sales-reports.inventory', ['tab' => 'trend']))
        ->assertInertia(fn (Assert $page) => $page->has('trend.rows')->has('trend_products'));
    $this->get(route('sales-reports.inventory', ['tab' => 'trend', 'product' => 999999]))
        ->assertSessionHasErrors(['product' => 'That product was not found. Choose one from the list, or All products.']);
    $this->get(route('sales-reports.index', ['tab' => 'options']))
        ->assertSessionHasErrors(['tab']);
});

test('Fast & Slow Moving marks 10 or more pieces sold as Fast, fewer or none as Slow (the slowest first), and refuses another choice', function () {
    releasedOptionPieces(Product::factory()->create(['name' => 'STI Bucket Hat']), [['option' => 'Size', 'choice' => 'L/XL']], 12);
    releasedOptionPieces(Product::factory()->create(['name' => 'STI Mug']), [['option' => 'Color', 'choice' => 'White']], 3);
    $umbrella = Product::factory()->create(['name' => 'STI Umbrella', 'status' => ProductStatus::Available]);
    ProductVariant::factory()->for($umbrella)->create(['stock_on_hand' => 8]);
    [$from, $to] = [now()->startOfMonth()->toImmutable(), now()->endOfDay()->toImmutable()];

    $all = SalesBreakdown::movement($from, $to, 'all');
    expect($all['fast'])->toBe(1)->and($all['slow'])->toBe(2)
        ->and(collect($all['rows']->items())->pluck('speed', 'product_name')->all())->toBe(['STI Bucket Hat' => 'fast', 'STI Mug' => 'slow', 'STI Umbrella' => 'slow'])
        ->and(collect(SalesBreakdown::movement($from, $to, 'slow')['rows']->items())->pluck('product_name')->all())->toBe(['STI Umbrella', 'STI Mug'])
        ->and(collect(SalesBreakdown::movement($from, $to, 'fast')['rows']->items())->first())->toMatchArray(['product_name' => 'STI Bucket Hat', 'pieces' => 12, 'price_total_centavos' => 120000, 'profit_centavos' => 48000]);

    $this->actingAs($this->specialist)
        ->get(route('sales-reports.inventory', ['tab' => 'movement', 'speed' => 'slow']))
        ->assertInertia(fn (Assert $page) => $page->where('filters.speed', 'slow')->has('movement.rows.data', 2));
    $this->get(route('sales-reports.inventory', ['tab' => 'movement', 'speed' => 'medium']))
        ->assertSessionHasErrors(['speed' => 'Choose All products, Fast-moving or Slow-moving.']);
});

test('By Size, Fast & Slow Moving and Stock Trend download as CSV files for Excel', function () {
    $hat = Product::factory()->create(['name' => 'STI Bucket Hat', 'item_code' => 'UBH01-001']);
    releasedOptionPieces($hat, [['option' => 'Size', 'choice' => 'L/XL']], 12);
    $this->actingAs($this->specialist);

    $size = $this->get(route('sales-reports.options.export', ['tab' => 'size']))->assertOk()->streamedContent();
    expect($size)->toContain('Size,Products,"Top Products","Qty Sold (pcs)","Total Sales (PHP)","Total Cost (PHP)","Gross Profit (PHP)","Share (%)"')
        ->toContain('L/XL,1,"STI Bucket Hat 12",12,1200.00,720.00,480.00,100')
        ->toContain('TOTAL,,,12,1200.00,720.00,480.00,100');

    $moving = $this->get(route('sales-reports.movement.export', ['speed' => 'fast']))->assertOk()->streamedContent();
    expect($moving)->toContain('Showing,Fast-moving')->toContain('"STI Bucket Hat",UBH01-001,');

    $trend = $this->get(route('sales-reports.trend.export', ['product' => $hat->id]))->assertOk()->streamedContent();
    expect($trend)->toContain('Product,"STI Bucket Hat"')->toContain('Day,Received,Sold,"Given Free",Corrections,"Stock at the End"');

    $this->actingAs(User::factory()->schoolAdmin()->create())
        ->get(route('sales-reports.movement.export'))->assertForbidden();
});

test('Reports has a Sales Report and an Inventory Report, each opening its first tab, and an old link opens the right one', function () {
    $this->actingAs($this->specialist);

    $this->get(route('sales-reports.index'))
        ->assertInertia(fn (Assert $page) => $page->where('section', 'sales')->where('filters.tab', 'sold')->has('sold.data'));
    $this->get(route('sales-reports.inventory'))
        ->assertInertia(fn (Assert $page) => $page->where('section', 'inventory')->where('filters.tab', 'spent')->has('spent.data'));

    // A tab of the other report keeps its filters.
    $this->get(route('sales-reports.index', ['tab' => 'trend', 'period' => 'week']))
        ->assertRedirect(route('sales-reports.inventory', ['tab' => 'trend', 'period' => 'week']));
    $this->get(route('sales-reports.inventory', ['tab' => 'best']))
        ->assertRedirect(route('sales-reports.index', ['tab' => 'best']));
});

test('Sales Trend shows each day, week or month with its sales, cost and profit, and the totals match', function () {
    $this->travelTo(CarbonImmutable::parse('2026-11-24 15:00', 'Asia/Manila'));
    $hat = Product::factory()->create(['name' => 'STI Bucket Hat']);
    $variant = ProductVariant::factory()->for($hat)->create();
    $line = function (int $pieces, string $releasedAt) use ($hat, $variant): void {
        OrderItem::factory()
            ->for(Order::factory()->create(['status' => OrderStatus::PickedUp, 'picked_up_at' => $releasedAt]))
            ->create(['product_id' => $hat->id, 'product_variant_id' => $variant->id, 'product_name' => 'STI Bucket Hat', 'quantity' => $pieces, 'quantity_short' => 0, 'pieces_per_unit' => 1, 'line_total_centavos' => $pieces * 10000, 'cost_centavos' => $pieces * 6000]);
    };
    $line(2, '2026-11-02 10:00');
    $line(3, '2026-11-02 14:00');
    $line(5, '2026-11-20 09:00');

    $trend = SalesBreakdown::salesTrend(CarbonImmutable::parse('2026-11-01'), CarbonImmutable::parse('2026-11-24')->endOfDay(), null, null);
    $byDay = collect($trend['rows'])->keyBy('from');

    expect($trend['by'])->toBe('day')
        ->and($trend['rows'])->toHaveCount(24)
        ->and($byDay['2026-11-02'])->toMatchArray(['orders' => 2, 'pieces' => 5, 'price_total_centavos' => 50000, 'cost_total_centavos' => 30000, 'profit_centavos' => 20000])
        ->and($byDay['2026-11-03'])->toMatchArray(['orders' => 0, 'pieces' => 0, 'price_total_centavos' => 0])
        ->and($trend['totals'])->toBe(['orders' => 3, 'pieces' => 10, 'price_total_centavos' => 100000, 'cost_total_centavos' => 60000, 'profit_centavos' => 40000])
        ->and(SalesBreakdown::salesTrend(CarbonImmutable::parse('2026-11-01'), CarbonImmutable::parse('2026-11-24')->endOfDay(), null, 'month')['rows'])->toHaveCount(1)
        ->and(SalesBreakdown::defaultTrendBy(CarbonImmutable::parse('2026-08-01'), CarbonImmutable::parse('2026-11-24')))->toBe('month');

    $this->actingAs($this->specialist)
        ->get(route('sales-reports.index', ['tab' => 'sales_trend', 'by' => 'week']))
        ->assertInertia(fn (Assert $page) => $page->where('sales_trend.by', 'week')->has('trend_products'));
    $this->get(route('sales-reports.index', ['tab' => 'sales_trend', 'by' => 'year']))
        ->assertSessionHasErrors(['by' => 'Choose Day, Week or Month.']);

    $csv = $this->get(route('sales-reports.sales-trend.export', ['period' => 'custom', 'date_from' => '2026-11-01', 'date_to' => '2026-11-24']))->assertOk()->streamedContent();
    expect($csv)->toContain('Day,Orders,"Pieces Sold","Total Sales (PHP)","Total Cost (PHP)","Gross Profit (PHP)"')
        ->toContain('"Nov 2",2,5,500.00,300.00,200.00')
        ->toContain('TOTAL,3,10,1000.00,600.00,400.00')
        // Days with no sales are left out, as on the screen.
        ->not->toContain('"Nov 3"');
});
