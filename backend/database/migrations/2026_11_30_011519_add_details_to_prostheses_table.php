<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('prostheses', function (Blueprint $table): void {
            // Encrypted, and ciphertext outgrows a 255-character string.
            $table->text('description')->nullable();
            $table->date('start_date')->nullable();
            $table->date('replacement_date')->nullable();
        });

        // Renamed by copying: change() on SQLite rebuilds the table and loses the side and limb_type checks.
        DB::table('prostheses')->update(['replacement_date' => DB::raw('replacement_at')]);

        Schema::table('prostheses', function (Blueprint $table): void {
            $table->dropColumn('replacement_at');
        });
    }

    public function down(): void
    {
        Schema::table('prostheses', function (Blueprint $table): void {
            $table->dateTime('replacement_at')->nullable();
        });

        DB::table('prostheses')->update(['replacement_at' => DB::raw('replacement_date')]);

        Schema::table('prostheses', function (Blueprint $table): void {
            $table->dropColumn(['description', 'start_date', 'replacement_date']);
        });

        // NOT NULL comes back only on PostgreSQL, for the same reason as in up().
        if (Schema::getConnection()->getDriverName() === 'pgsql') {
            Schema::table('prostheses', function (Blueprint $table): void {
                $table->dateTime('replacement_at')->nullable(false)->change();
            });
        }
    }
};
