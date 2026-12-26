<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('shared_incident_reads', function (Blueprint $table): void {
            $table->foreignUuid('user_share_id')->constrained('user_shares')->cascadeOnDelete();
            $table->foreignUuid('incident_id')->constrained('incidents')->cascadeOnDelete();
            $table->timestamp('read_at', 3);
            $table->primary(['user_share_id', 'incident_id']);
            $table->index('incident_id');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('shared_incident_reads');
    }
};
