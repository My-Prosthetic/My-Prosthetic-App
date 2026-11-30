<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('components', function (Blueprint $table): void {
            $table->boolean('is_historical')->default(false);
            // Encrypted, and ciphertext outgrows a 255-character string.
            $table->text('description')->nullable();
            $table->boolean('remind_exchange_email')->nullable();
            $table->boolean('remind_exchange_app')->nullable();
            $table->boolean('remind_exchange_push')->nullable();
            $table->boolean('remind_warranty_email')->nullable();
            $table->boolean('remind_warranty_app')->nullable();
            $table->boolean('remind_warranty_push')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('components', function (Blueprint $table): void {
            $table->dropColumn([
                'is_historical',
                'description',
                'remind_exchange_email',
                'remind_exchange_app',
                'remind_exchange_push',
                'remind_warranty_email',
                'remind_warranty_app',
                'remind_warranty_push',
            ]);
        });
    }
};
