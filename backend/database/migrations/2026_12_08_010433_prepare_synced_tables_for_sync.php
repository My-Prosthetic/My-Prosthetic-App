<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    private const TABLES = [
        'prostheses',
        'components',
        'incidents',
        'medical_profiles',
        'conditions',
        'medications',
        'measurements',
    ];

    public function up(): void
    {
        foreach (self::TABLES as $name) {
            Schema::table($name, function (Blueprint $table): void {
                $table->unsignedBigInteger('sync_version')->default(0);
            });
        }

        $this->setMomentPrecision(3);
    }

    public function down(): void
    {
        $this->setMomentPrecision(0);

        foreach (self::TABLES as $name) {
            Schema::table($name, function (Blueprint $table): void {
                $table->dropColumn('sync_version');
            });
        }
    }

    private function setMomentPrecision(int $precision): void
    {
        // change() on SQLite rebuilds the table and loses the enum checks; SQLite keeps milliseconds anyway.
        if (Schema::getConnection()->getDriverName() !== 'pgsql') {
            return;
        }

        foreach (self::TABLES as $name) {
            Schema::table($name, function (Blueprint $table) use ($name, $precision): void {
                $table->timestamp('created_at', $precision)->nullable()->change();
                $table->timestamp('updated_at', $precision)->nullable()->change();

                if ($name !== 'medical_profiles') {
                    $table->timestamp('deleted_at', $precision)->nullable()->change();
                }
            });
        }

        Schema::table('components', function (Blueprint $table) use ($precision): void {
            $table->dateTime('installed_at', $precision)->change();
            $table->dateTime('replacement_at', $precision)->nullable()->change();
            $table->dateTime('warranty_until', $precision)->nullable()->change();
        });

        Schema::table('incidents', function (Blueprint $table) use ($precision): void {
            $table->dateTime('occurred_at', $precision)->change();
        });

        Schema::table('measurements', function (Blueprint $table) use ($precision): void {
            $table->dateTime('measured_at', $precision)->change();
        });
    }
};
