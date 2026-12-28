<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('private_patient_notes', function (Blueprint $table): void {
            $table->id();
            $table->foreignUuid('patient_id')->constrained('users')->cascadeOnDelete();
            $table->foreignUuid('specialist_id')->constrained('users')->cascadeOnDelete();
            $table->text('content');
            $table->timestamps();

            $table->unique(['patient_id', 'specialist_id']);
            $table->index('specialist_id');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('private_patient_notes');
    }
};
