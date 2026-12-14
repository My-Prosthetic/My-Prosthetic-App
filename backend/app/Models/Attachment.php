<?php

namespace App\Models;

use App\Enums\AttachmentCategory;
use App\Enums\AttachmentKind;
use App\Enums\AttachmentStatus;
use App\Models\Concerns\Syncable;
use Database\Factories\AttachmentFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\SoftDeletes;

#[Fillable([
    'kind',
    'name',
    'extension',
    'category',
    'mime_type',
    'size',
])]
class Attachment extends Model
{
    /** @use HasFactory<AttachmentFactory> */
    use HasFactory, HasUuids, SoftDeletes, Syncable;

    protected static function booted(): void
    {
        static::creating(static function (self $attachment): void {
            if ($attachment->kind === AttachmentKind::FILE) {
                $attachment->status ??= AttachmentStatus::AWAITING_UPLOAD;
            }
        });
    }

    public static function directoryFor(string $userId): string
    {
        return "attachments/{$userId}";
    }

    public function pendingPath(): string
    {
        return self::directoryFor($this->user_id)."/pending/{$this->id}";
    }

    public function contentPath(): string
    {
        return self::directoryFor($this->user_id)."/{$this->id}";
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /**
     * @return BelongsTo<Prosthesis, $this>
     */
    public function prosthesis(): BelongsTo
    {
        return $this->belongsTo(Prosthesis::class);
    }

    /**
     * @return BelongsTo<Component, $this>
     */
    public function component(): BelongsTo
    {
        return $this->belongsTo(Component::class);
    }

    /**
     * @return BelongsTo<Incident, $this>
     */
    public function incident(): BelongsTo
    {
        return $this->belongsTo(Incident::class);
    }

    /**
     * @return BelongsTo<self, $this>
     */
    public function parent(): BelongsTo
    {
        return $this->belongsTo(self::class);
    }

    /**
     * @return array{
     *     kind: 'App\\Enums\\AttachmentKind',
     *     name: 'encrypted',
     *     category: 'App\\Enums\\AttachmentCategory',
     *     size: 'integer',
     *     status: 'App\\Enums\\AttachmentStatus',
     * }
     */
    protected function casts(): array
    {
        return [
            'kind' => AttachmentKind::class,
            'name' => 'encrypted',
            'category' => AttachmentCategory::class,
            'size' => 'integer',
            'status' => AttachmentStatus::class,
        ];
    }
}
