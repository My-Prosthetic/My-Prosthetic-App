<?php

namespace Tests\Feature;

use App\Enums\AttachmentStatus;
use App\Jobs\ProcessAttachmentContent;
use App\Models\Attachment;
use App\Support\ContentCipher;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class ProcessAttachmentContentTest extends TestCase
{
    use RefreshDatabase;

    private const UPDATED_AT = '2026-11-30 09:00:00.300';

    protected function setUp(): void
    {
        parent::setUp();

        Storage::fake('local');
    }

    public function test_content_is_encrypted_into_its_final_place(): void
    {
        $content = random_bytes(200 * 1024);
        $attachment = $this->pendingAttachment($content);

        (new ProcessAttachmentContent($attachment))->handle(new ContentCipher);

        $disk = Storage::disk('local');
        $this->assertNotSame($content, $disk->get($attachment->contentPath()));
        $disk->assertMissing($attachment->pendingPath());
        $this->assertDatabaseHas('attachments', [
            'id' => $attachment->id,
            'status' => AttachmentStatus::READY->value,
            'path' => $attachment->contentPath(),
            'updated_at' => self::UPDATED_AT,
            'sync_version' => 7,
        ]);
    }

    public function test_a_failed_job_keeps_the_upload_until_a_retry_processes_it(): void
    {
        $attachment = $this->pendingAttachment('gait');
        $disk = Storage::disk('local');
        $disk->makeDirectory($attachment->contentPath());
        $job = new ProcessAttachmentContent($attachment);

        $this->assertThrows(fn () => $job->handle(new ContentCipher));
        $job->failed();

        $this->assertSame(AttachmentStatus::FAILED, $attachment->fresh()->status);
        $disk->assertExists($attachment->pendingPath());

        $disk->deleteDirectory($attachment->contentPath());
        (new ProcessAttachmentContent($attachment->fresh()))->handle(new ContentCipher);

        $this->assertSame(AttachmentStatus::READY, $attachment->fresh()->status);
    }

    private function pendingAttachment(string $content): Attachment
    {
        $attachment = Attachment::factory()->create([
            'status' => AttachmentStatus::PENDING,
            'updated_at' => self::UPDATED_AT,
            'sync_version' => 7,
        ]);
        Storage::disk('local')->put($attachment->pendingPath(), $content);

        return $attachment;
    }
}
