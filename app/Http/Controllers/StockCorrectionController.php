<?php

namespace App\Http\Controllers;

use App\Actions\Stock\CorrectStock;
use App\Enums\StockCorrectionReason;
use App\Http\Requests\FilterStockCorrectionsRequest;
use App\Http\Requests\StoreStockCorrectionRequest;
use App\Models\Product;
use App\Services\Stock\ProductStock;
use App\Services\Stock\StockProductList;
use Illuminate\Http\RedirectResponse;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Stock In > Stock Adjustments (redone 1 Dec 2026): the products with their
 * stock; View shows a product's sizes or colors and their pieces, Edit
 * adjusts several of them at once with one Kind and a typed Reason. Every
 * adjustment shows in the product's Stock History and in Stock Movements.
 * The Specialist and the School Admin.
 */
class StockCorrectionController extends Controller
{
    public function index(FilterStockCorrectionsRequest $request): Response
    {
        return Inertia::render('products/corrections', [
            'products' => StockProductList::page($request->search()),
            'filters' => ['search' => $request->search()],
            'reasons' => StockCorrectionReason::options(),
            // The product opened with View or Edit: its sizes and stock.
            'product_stock' => Inertia::optional(fn (): ?array => $request->filled('product')
                ? array_intersect_key(ProductStock::summary(Product::query()->findOrFail($request->integer('product'))), array_flip(['product', 'variants']))
                : null),
        ]);
    }

    /**
     * Adjusts each size or color sent, all or none.
     */
    public function store(StoreStockCorrectionRequest $request, Product $product, CorrectStock $correctStock): RedirectResponse
    {
        $reason = $request->reason();

        $corrections = DB::transaction(fn (): array => array_map(
            fn (array $item): array => [
                $item['variant'],
                $correctStock->handle($item['variant'], $request->user(), $reason, $item['amount'], $request->note(), $item['centavos_per_piece']),
            ],
            $request->adjustments(),
        ));

        Inertia::flash('toast', ['type' => 'success', 'message' => CorrectStock::productMessage($product, $reason, $corrections)]);

        return back();
    }
}
