<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * User Accounts (7 Dec 2026): a temporary password that must be replaced
     * at the next sign-in, and a deactivated staff account, each with who
     * did it.
     */
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->timestamp('temporary_password_at')->nullable();
            $table->foreignId('temporary_password_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('deactivated_at')->nullable();
            $table->foreignId('deactivated_by')->nullable()->constrained('users')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropConstrainedForeignId('temporary_password_by');
            $table->dropConstrainedForeignId('deactivated_by');
            $table->dropColumn(['temporary_password_at', 'deactivated_at']);
        });
    }
};
