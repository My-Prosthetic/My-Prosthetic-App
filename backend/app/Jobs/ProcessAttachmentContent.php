<?php

namespace App\Jobs;

use App\Enums\AttachmentStatus;
use App\Models\Attachment;
use App\Support\ContentCipher;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Database\Query\Builder;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Storage;

class ProcessAttachmentContent implements ShouldQueue
{
    use Queueable;

    private const UNPROCESSED = [AttachmentStatus::PENDING, AttachmentStatus::FAILED];

    public int $tries = 3;

    /** @var list<int> */
    public array $backoff = [10, 60];

    public bool $deleteWhenMissingModels = true;

    public function __construct(public Attachment $attachment) {}

    public function handle(ContentCipher $cipher): void
    {
        $attachment = $this->attachment;

        if ($attachment->trashed() || ! in_array($attachment->status, self::UNPROCESSED, true)) {
            return;
        }

        $disk = Storage::disk('local');
        $cipher->encrypt($disk->path($attachment->pendingPath()), $disk->path($attachment->contentPath()));

        $saved = $this->unprocessed()->update(['status' => AttachmentStatus::READY, 'path' => $attachment->contentPath()]);

        if ($saved === 0) {
            $disk->delete($attachment->contentPath());
        }

        $disk->delete($attachment->pendingPath());
    }

    /**
     * Keeps the upload for queue:retry.
     */
    public function failed(): void
    {
        $this->unprocessed()->update(['status' => AttachmentStatus::FAILED]);
    }

    /**
     * A base query, so updated_at and sync_version stay unchanged.
     */
    private function unprocessed(): Builder
    {
        return Attachment::query()
            ->whereKey($this->attachment->getKey())
            ->whereIn('status', self::UNPROCESSED)
            ->toBase();
    }
}
