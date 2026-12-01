<?php

namespace App\Http\Controllers;

use App\Actions\Stock\CorrectStock;
use App\Enums\StockCorrectionReason;
use App\Http\Requests\CorrectStockRequest;
use App\Http\Requests\FilterStockHistoryRequest;
use App\Models\Product;
use App\Services\Stock\ProductStock;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

/**
 * A product's stock: how many pieces each variant has, every change to it
 * (deliveries, corrections, student orders and their cancellations) with
 * the balance after, and the Specialist's
 * Correct stock action.
 */
class ProductStockController extends Controller
{
    /**
     * Stock In > Stock History (1 Dec 2026): choose a product (search by name
     * or item code), with its stock on hand and how many sizes or colors are
     * out of stock or at their reorder point; one opens its Stock History.
     */
    public function choose(Request $request): Response
    {
        $search = trim((string) ($request->validate(
            ['search' => ['nullable', 'string', 'max:120'], 'page' => ['nullable', 'integer', 'min:1']],
            ['search.max' => 'The search may not be longer than 120 characters.'],
        )['search'] ?? ''));

        $products = Product::query()
            ->when($search !== '', fn ($query) => $query->where(fn ($matches) => $matches
                ->whereLike('name', "%{$search}%")
                ->orWhereLike('item_code', "%{$search}%")
                ->orWhereHas('variants', fn ($variants) => $variants->whereLike('estore_item_code', "%{$search}%"))))
            ->withCount('variants')
            ->withSum('variants', 'stock_on_hand')
            ->withCount(['variants as out_of_stock_count' => fn ($variants) => $variants->where('stock_on_hand', '<=', 0)])
            ->withCount(['variants as reorder_count' => fn ($variants) => $variants->where('stock_on_hand', '>', 0)->whereColumn('stock_on_hand', '<=', 'reorder_point')])
            ->orderBy('name')
            ->paginate(20)
            ->withQueryString()
            ->through(fn (Product $product): array => [
                'id' => $product->id,
                'name' => $product->name,
                'item_code' => $product->item_code,
                'status_label' => $product->status->label(),
                'variants_count' => (int) $product->getAttribute('variants_count'),
                'stock' => (int) $product->getAttribute('variants_sum_stock_on_hand'),
                'out_of_stock' => (int) $product->getAttribute('out_of_stock_count'),
                'reorder' => (int) $product->getAttribute('reorder_count'),
            ]);

        return Inertia::render('products/stock-history', [
            'products' => $products,
            'filters' => ['search' => $search === '' ? null : $search],
        ]);
    }

    /**
     * The Stock History page, newest change first, optionally for one
     * variant. Every product's name for the picker on top (1 Dec 2026).
     */
    public function index(FilterStockHistoryRequest $request, Product $product): Response
    {
        $variantId = $request->variantId();

        return Inertia::render('products/stock', [
            ...ProductStock::summary($product),
            'movements' => ProductStock::history($product, $variantId),
            'filters' => ['variant' => $variantId],
            'reasons' => StockCorrectionReason::options(),
            'product_options' => Product::query()->orderBy('name')->get(['id', 'name'])
                ->map(fn (Product $option): array => ['id' => $option->id, 'name' => $option->name])->all(),
        ]);
    }

    public function store(CorrectStockRequest $request, Product $product, CorrectStock $correctStock): RedirectResponse
    {
        $variant = $request->variant();
        $reason = $request->reason();

        $correction = $correctStock->handle(
            $variant,
            $request->user(),
            $reason,
            $reason->removesPieces() ? $request->integer('pieces_to_remove') : $request->integer('actual_count'),
            $request->note(),
            $request->centavosPerPiece(),
        );

        Inertia::flash('toast', ['type' => 'success', 'message' => CorrectStock::message($correction, $variant)]);

        return back();
    }
}
