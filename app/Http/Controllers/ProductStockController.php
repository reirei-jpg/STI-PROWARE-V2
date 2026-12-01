<?php

namespace App\Http\Controllers;

use App\Actions\Stock\CorrectStock;
use App\Http\Requests\CorrectStockRequest;
use App\Http\Requests\FilterStockHistoryRequest;
use App\Models\Product;
use App\Services\Stock\ProductStock;
use App\Services\Stock\StockProductList;
use Illuminate\Http\JsonResponse;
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
            // The product opened with View (or named in a link, which opens
            // the pop-up at once): its row, sizes, holds and stock entries.
            'history' => fn (): ?array => $request->filled('product')
                ? $this->history(Product::query()->findOrFail($request->integer('product')), $request->integer('variant'), 'history_page')
                : null,
        ]);
    }

    /**
     * The same Stock History pop-up opened in place on other pages, e.g.
     * Products (1 Dec 2026): its data as JSON, for every size or one, 10
     * entries a page.
     */
    public function show(Request $request, Product $product): JsonResponse
    {
        $request->validate([
            'variant' => ['nullable', 'integer'],
            'page' => ['nullable', 'integer', 'min:1'],
        ]);

        return response()->json($this->history($product, $request->integer('variant')));
    }

    /**
     * What the Stock History pop-up shows: the product's row, its sizes and
     * holds, and its stock entries (only one size's when it is one of this
     * product's; any other id shows every size).
     *
     * @return array<string, mixed>
     */
    private function history(Product $product, int $variant, string $pageName = 'page'): array
    {
        $summary = ProductStock::summary($product);
        $variantId = $variant > 0 ? $product->variants()->whereKey($variant)->value('id') : null;

        return [
            'row' => StockProductList::find($product->id),
            'product' => $summary['product'],
            'variants' => $summary['variants'],
            'holds' => $summary['holds'],
            'variant' => $variantId,
            // 10 a page, so a whole page fits the pop-up on a laptop screen.
            'movements' => ProductStock::history($product, $variantId, $pageName, 10),
        ];
    }

    /**
     * The old page of one product's stock (removed 1 Dec 2026): notices, the
     * dashboard and older links open Stock History with its pop-up instead.
     */
    public function index(FilterStockHistoryRequest $request, Product $product): RedirectResponse
    {
        return to_route('products.stock-history', array_filter([
            'product' => $product->id,
            'variant' => $request->variantId(),
        ]));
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
