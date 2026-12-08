<?php

namespace App\Enums;

/**
 * What kind of item a product is, for buyers browsing All Merchandise (8 Dec
 * 2026). Required on Add / Edit Product. Apart from the eStore's category
 * (ProductCategory), which follows Head Office's orders.
 */
enum StoreType: string
{
    case Uniforms = 'uniforms';

    case Clothing = 'clothing';

    case BagsCaps = 'bags_caps';

    case TumblersMugs = 'tumblers_mugs';

    case SchoolSupplies = 'school_supplies';

    case Accessories = 'accessories';

    public function label(): string
    {
        return match ($this) {
            self::Uniforms => 'Uniforms',
            self::Clothing => 'Clothing',
            self::BagsCaps => 'Bags & Caps',
            self::TumblersMugs => 'Tumblers & Mugs',
            self::SchoolSupplies => 'School Supplies',
            self::Accessories => 'Accessories',
        };
    }

    /**
     * @return list<array{value: string, label: string}>
     */
    public static function options(): array
    {
        return array_map(fn (self $type): array => ['value' => $type->value, 'label' => $type->label()], self::cases());
    }
}
