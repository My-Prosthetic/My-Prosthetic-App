<?php

use App\Enums\AttachmentCategory;
use App\Enums\AttachmentKind;
use App\Enums\AttachmentStatus;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('attachments', function (Blueprint $table): void {
            $table->uuid('id');
            // Declared before the foreign keys, so PostgreSQL has a key for parent_id to reference.
            $table->primary('id');
            $table->foreignUuid('user_id')->index()->constrained()->cascadeOnDelete();
            $table->foreignUuid('prosthesis_id')->nullable()->index()->constrained('prostheses')->cascadeOnDelete();
            $table->foreignUuid('component_id')->nullable()->index()->constrained('components')->cascadeOnDelete();
            $table->foreignUuid('incident_id')->nullable()->index()->constrained('incidents')->cascadeOnDelete();
            $table->foreignUuid('parent_id')->nullable()->index()->constrained('attachments')->cascadeOnDelete();
            $table->enum('kind', AttachmentKind::values());
            $table->text('name');
            $table->string('extension', 13)->nullable();
            $table->enum('category', AttachmentCategory::values())->nullable();
            $table->string('mime_type')->nullable();
            $table->unsignedBigInteger('size')->nullable();
            $table->enum('status', AttachmentStatus::values())->nullable();
            $table->string('path')->nullable();
            $table->unsignedBigInteger('sync_version')->default(0);
            $table->timestamps(3);
            $table->softDeletes(precision: 3);
        });

        // The schema builder has no CHECK support and SQLite cannot add one after creation;
        // there SyncRequest enforces the same places.
        if (Schema::getConnection()->getDriverName() === 'pgsql') {
            DB::statement('ALTER TABLE attachments ADD CONSTRAINT attachments_place CHECK ((component_id IS NULL OR incident_id IS NULL) AND (prosthesis_id IS NOT NULL OR (component_id IS NULL AND incident_id IS NULL)))');
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('attachments');
    }
};
