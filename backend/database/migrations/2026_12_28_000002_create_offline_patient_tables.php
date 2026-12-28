<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('offline_patients', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('specialist_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('name');
            $table->text('search_name');
            $table->char('report_digest', 64);
            $table->mediumText('report');
            $table->text('private_note')->nullable();
            $table->timestamp('archived_at')->nullable();
            $table->timestamps();

            $table->unique(['specialist_id', 'report_digest']);
            $table->index(['specialist_id', 'archived_at']);
        });

        Schema::create('offline_patient_recommendations', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('offline_patient_id')->constrained()->restrictOnDelete();
            $table->foreignUuid('author_id')->nullable()->index()->constrained('users')->nullOnDelete();
            $table->text('content');
            $table->timestamps();

            $table->index(['offline_patient_id', 'created_at', 'id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('offline_patient_recommendations');
        Schema::dropIfExists('offline_patients');
    }
};
