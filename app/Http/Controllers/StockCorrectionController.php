<?php

namespace App\Http\Controllers;

use App\Actions\Stock\CorrectStock;
use App\Enums\StockCorrectionReason;
use App\Http\Requests\FilterStockCorrectionsRequest;
use App\Http\Requests\StoreStockCorrectionRequest;
use App\Http\Requests\UpdateStockCorrectionRequest;
use App\Models\Product;
use App\Models\StockMovement;
use App\Services\Stock\ProductStock;
use App\Services\Stock\StockCorrections;
use Illuminate\Http\RedirectResponse;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Products > Corrections (25 Nov 2026): every stock correction in one list,
 * with Add (any product, the reason typed), Edit (only the kind and the
 * reason; the pieces never change) and View. The Specialist and the School
 * Admin, like Correct stock on a product's stock page.
 */
class StockCorrectionController extends Controller
{
    public function index(FilterStockCorrectionsRequest $request): Response
    {
        return Inertia::render('products/corrections', [
            'corrections' => StockCorrections::page($request->search(), $request->reason()),
            'filters' => ['search' => $request->search(), 'reason' => $request->reason()?->value],
            'reasons' => StockCorrectionReason::options(),
            // Every kind, old free-uniform ones too, for the filter.
            'kinds' => array_map(fn (StockCorrectionReason $reason): array => ['value' => $reason->value, 'label' => $reason->label()], StockCorrectionReason::cases()),
            'products' => Inertia::optional(fn (): array => Product::query()->orderBy('name')->get(['id', 'name'])
                ->map(fn (Product $product): array => ['id' => $product->id, 'name' => $product->name])->all()),
            // The product chosen in Add Correction: its sizes and stock.
            'add_stock' => Inertia::optional(fn (): ?array => $request->filled('add')
                ? array_intersect_key(ProductStock::summary(Product::query()->findOrFail($request->integer('add'))), array_flip(['product', 'variants']))
                : null),
        ]);
    }

    public function store(StoreStockCorrectionRequest $request, CorrectStock $correctStock): RedirectResponse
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

        return to_route('products.corrections.index');
    }

    public function update(UpdateStockCorrectionRequest $request, StockMovement $correction): RedirectResponse
    {
        $correction->forceFill([
            'reason' => $request->reason(),
            'note' => $request->note(),
            'edited_by' => $request->user()->id,
            'edited_at' => now(),
        ])->save();

        $correction->load('variant.product');

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => "The correction of {$correction->variant->displayName()} on {$correction->created_at?->format('M j, Y')} has been updated. Kind: {$request->reason()->label()}.",
        ]);

        return back();
    }
}
