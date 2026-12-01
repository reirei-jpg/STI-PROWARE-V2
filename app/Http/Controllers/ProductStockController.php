<?php

namespace App\Http\Controllers;

use App\Actions\Stock\CorrectStock;
use App\Enums\StockCorrectionReason;
use App\Http\Requests\CorrectStockRequest;
use App\Http\Requests\FilterStockHistoryRequest;
use App\Models\Product;
use App\Services\Stock\ProductStock;
use App\Services\Stock\StockProductList;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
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
     * Stock In > Stock History (1 Dec 2026): the products (search by name or
     * item code) with their stock; View opens a pop-up with the product's
     * sizes and every change to its stock (received, sold, issued free,
     * adjusted), 20 at a time, for every size or one.
     */
    public function choose(Request $request): Response
    {
        $validated = $request->validate([
            'search' => ['nullable', 'string', 'max:120'],
            'page' => ['nullable', 'integer', 'min:1'],
            'product' => ['nullable', 'integer', Rule::exists('products', 'id')],
            'variant' => ['nullable', 'integer'],
            'history_page' => ['nullable', 'integer', 'min:1'],
        ], [
            'search.max' => 'The search may not be longer than 120 characters.',
            'product.exists' => 'That product was not found. Choose one from the list.',
        ]);
        $search = trim((string) ($validated['search'] ?? ''));

        return Inertia::render('products/stock-history', [
            'products' => StockProductList::page($search === '' ? null : $search),
            'filters' => ['search' => $search === '' ? null : $search],
            // The product opened with View: its sizes and its stock entries.
            'history' => Inertia::optional(function () use ($request): ?array {
                if (! $request->filled('product')) {
                    return null;
                }

                $product = Product::query()->findOrFail($request->integer('product'));
                $summary = ProductStock::summary($product);
                // Only one of this product's sizes; any other id shows every size.
                $variantId = $product->variants()->whereKey($request->integer('variant'))->value('id');

                return [
                    'product' => $summary['product'],
                    'variants' => $summary['variants'],
                    'variant' => $variantId,
                    'movements' => ProductStock::history($product, $variantId, 'history_page'),
                ];
            }),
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
