<?php

namespace App\Http\Requests;

use App\Enums\StoreType;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/**
 * The search (every section), the All Merchandise search (find) and the
 * All / In stock / Sold out choice and the type on the storefront's All
 * Merchandise feed, and the one section opened from the website's menu or
 * View all (view), read from the page address.
 */
class FilterStorefrontRequest extends FormRequest
{
    /** The sections that open on their own. */
    public const VIEWS = ['on_sale', 'preorder', 'merchandise', 'uniform_sets'];

    /**
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'search' => ['nullable', 'string', 'max:120'],
            'find' => ['nullable', 'string', 'max:120'],
            'show' => ['nullable', 'in:in_stock,sold_out'],
            'type' => ['nullable', Rule::enum(StoreType::class)],
            'view' => ['nullable', Rule::in(self::VIEWS)],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'search.max' => 'The search may not be longer than 120 characters.',
            'find.max' => 'The search may not be longer than 120 characters.',
            'show.in' => 'Choose All, Available or Out of Stock.',
            'type' => 'Choose Uniforms, Clothing, Bags & Caps, Tumblers & Mugs, School Supplies or Accessories.',
            'view.in' => 'Choose On Sale, Preorder, All Merchandise or Uniform Sets.',
        ];
    }

    public function type(): ?StoreType
    {
        return StoreType::tryFrom((string) $this->input('type'));
    }

    /** The one section opened on its own; a search covers the whole store instead. */
    public function view(): ?string
    {
        return $this->search() === null && $this->filled('view') ? $this->string('view')->toString() : null;
    }

    public function search(): ?string
    {
        $search = trim((string) $this->input('search', ''));

        return $search === '' ? null : $search;
    }

    /**
     * The search typed at All Merchandise: only that section follows it.
     */
    public function find(): ?string
    {
        $find = trim((string) $this->input('find', ''));

        return $find === '' ? null : $find;
    }

    /**
     * @return 'in_stock'|'sold_out'|null
     */
    public function show(): ?string
    {
        return match ($this->input('show')) {
            'in_stock' => 'in_stock',
            'sold_out' => 'sold_out',
            default => null,
        };
    }
}
