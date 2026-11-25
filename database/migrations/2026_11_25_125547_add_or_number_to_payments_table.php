<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * The OR# from the official receipt booklet, typed by the cashier before
 * Mark as paid (25 Nov 2026). Kept in capitals, used once only. Older
 * payments have none (they keep their RCT receipt number).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('payments', function (Blueprint $table) {
            $table->string('or_number', 20)->nullable()->unique()->after('receipt_number');
        });
    }

    public function down(): void
    {
        Schema::table('payments', function (Blueprint $table) {
            $table->dropUnique(['or_number']);
            $table->dropColumn('or_number');
        });
    }
};
