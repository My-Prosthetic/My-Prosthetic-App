<?php

namespace App\Jobs;

use App\Enums\AttachmentStatus;
use App\Models\Attachment;
use Illuminate\Contracts\Queue\ShouldQueueAfterCommit;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Storage;

class DeleteAttachmentContent implements ShouldQueueAfterCommit
{
    use Queueable;

    public bool $deleteWhenMissingModels = true;

    public function __construct(public Attachment $attachment) {}

    /**
     * Resets the status, so a revived file can be uploaded again.
     */
    public function handle(): void
    {
        $attachment = $this->attachment;

        if (! $attachment->trashed()) {
            return;
        }

        Storage::disk('local')->delete([$attachment->pendingPath(), $attachment->contentPath()]);

        Attachment::withTrashed()
            ->whereKey($attachment->getKey())
            ->toBase()
            ->update(['status' => AttachmentStatus::AWAITING_UPLOAD, 'path' => null]);
    }
}
