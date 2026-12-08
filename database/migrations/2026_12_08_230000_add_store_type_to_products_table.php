<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * The type buyers browse by (required on the form from now on). Existing
     * products take it from their category and name; the Specialist can
     * change it on Edit Product.
     */
    public function up(): void
    {
        Schema::table('products', function (Blueprint $table) {
            $table->string('store_type', 30)->nullable()->after('category')->index();
        });

        foreach (DB::table('products')->get(['id', 'name', 'category']) as $product) {
            $name = mb_strtolower($product->name);
            $type = match (true) {
                in_array($product->category, ['tertiary_uniform', 'shs_uniform'], true), (bool) preg_match('/\bpe\b/', $name) => 'uniforms',
                (bool) preg_match('/\b(tumbler|mug|flask|bottle)s?\b/', $name) => 'tumblers_mugs',
                (bool) preg_match('/\b(notebook|ballpen|pen|pencil|planner|calendar|paper|folder)s?\b|mouse pad/', $name) => 'school_supplies',
                (bool) preg_match('/\b(bag|backpack|tote|cap|hat|sleeve|pouch)s?\b/', $name) => 'bags_caps',
                (bool) preg_match('/\b(t-shirt|shirt|tee|hoodie|jacket|windbreaker|sweatpants|pants|polo|blouse|skirt|raincoat)s?\b/', $name) => 'clothing',
                default => 'accessories',
            };

            DB::table('products')->where('id', $product->id)->update(['store_type' => $type]);
        }
    }

    public function down(): void
    {
        Schema::table('products', function (Blueprint $table) {
            $table->dropIndex(['store_type']);
            $table->dropColumn('store_type');
        });
    }
};
