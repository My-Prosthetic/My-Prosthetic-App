<?php

namespace Tests\Feature;

use App\Enums\AttachmentStatus;
use App\Jobs\ProcessAttachmentContent;
use App\Models\Attachment;
use App\Models\User;
use Closure;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class AttachmentContentTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        Storage::fake('local');
    }

    public function test_an_accepted_upload_waits_in_the_temporary_folder_for_its_job(): void
    {
        Queue::fake();
        $attachment = Attachment::factory()->create();

        $this->as($attachment->user)
            ->postJson("/api/attachments/{$attachment->id}/file", ['file' => UploadedFile::fake()->create('gait.mp4', 100)])
            ->assertNoContent(202);

        Storage::disk('local')->assertExists($attachment->pendingPath());
        $this->assertDatabaseHas('attachments', [
            'id' => $attachment->id,
            'status' => AttachmentStatus::PENDING->value,
            'path' => $attachment->pendingPath(),
        ]);
        Queue::assertPushed(ProcessAttachmentContent::class, fn (ProcessAttachmentContent $job): bool => $job->attachment->is($attachment));
    }

    /**
     * @param  Closure(User): array{User, string}  $target
     */
    #[DataProvider('refusedUploads')]
    public function test_a_refused_upload_queues_nothing(Closure $target, int $kilobytes, int $status): void
    {
        Queue::fake();
        config(['attachments.max_size_mb' => 1]);
        [$caller, $attachmentId] = $target(User::factory()->create());

        $this->as($caller)
            ->postJson("/api/attachments/{$attachmentId}/file", ['file' => UploadedFile::fake()->create('gait.mp4', $kilobytes)])
            ->assertStatus($status);

        Queue::assertNothingPushed();
    }

    public static function refusedUploads(): iterable
    {
        yield 'a folder' => [
            fn (User $patient): array => [$patient, Attachment::factory()->folder()->for($patient)->create()->id],
            100,
            409,
        ];
        yield 'a deleted file' => [
            fn (User $patient): array => [$patient, Attachment::factory()->for($patient)->trashed()->create()->id],
            100,
            409,
        ];
        yield 'content already received' => [
            fn (User $patient): array => [$patient, Attachment::factory()->for($patient)->create(['status' => AttachmentStatus::READY])->id],
            100,
            409,
        ];
        yield 'another patient\'s file' => [
            fn (User $patient): array => [$patient, Attachment::factory()->create()->id],
            100,
            403,
        ];
        yield 'a prosthetist' => [
            fn (User $patient): array => [User::factory()->prosthetist()->create(), Attachment::factory()->for($patient)->create()->id],
            100,
            403,
        ];
        yield 'an unknown id' => [
            fn (User $patient): array => [$patient, (string) Str::uuid()],
            100,
            403,
        ];
        yield 'a file over the limit' => [
            fn (User $patient): array => [$patient, Attachment::factory()->for($patient)->create()->id],
            2048,
            422,
        ];
    }

    public function test_uploaded_content_downloads_unchanged_under_its_name(): void
    {
        $content = random_bytes(200 * 1024);
        $attachment = Attachment::factory()->create(['name' => 'Gait 1/2', 'extension' => '.mp4', 'mime_type' => 'video/mp4']);
        $this->upload($attachment, $content);

        $response = $this->as($attachment->user)
            ->get("/api/attachments/{$attachment->id}/file")
            ->assertOk()
            ->assertDownload('Gait 1_2.mp4')
            ->assertHeader('Content-Type', 'video/mp4')
            ->assertHeader('X-Content-Type-Options', 'nosniff');

        $this->assertSame($content, $response->streamedContent());
    }

    /**
     * @param  Closure(User): array{User, string}  $target
     */
    #[DataProvider('refusedDownloads')]
    public function test_only_the_owner_downloads_ready_content(Closure $target, int $status): void
    {
        [$caller, $attachmentId] = $target(User::factory()->create());

        $this->as($caller)->getJson("/api/attachments/{$attachmentId}/file")->assertStatus($status);
    }

    public static function refusedDownloads(): iterable
    {
        foreach ([AttachmentStatus::AWAITING_UPLOAD, AttachmentStatus::PENDING, AttachmentStatus::FAILED] as $status) {
            yield $status->value => [
                fn (User $patient): array => [$patient, Attachment::factory()->for($patient)->create(['status' => $status])->id],
                409,
            ];
        }
        yield 'a folder' => [
            fn (User $patient): array => [$patient, Attachment::factory()->folder()->for($patient)->create()->id],
            409,
        ];
        yield 'a deleted file' => [
            fn (User $patient): array => [$patient, Attachment::factory()->for($patient)->trashed()->create(['status' => AttachmentStatus::READY])->id],
            409,
        ];
        yield 'another patient\'s file' => [
            fn (User $patient): array => [$patient, Attachment::factory()->create(['status' => AttachmentStatus::READY])->id],
            403,
        ];
        yield 'a prosthetist' => [
            fn (User $patient): array => [
                User::factory()->prosthetist()->create(),
                Attachment::factory()->for($patient)->create(['status' => AttachmentStatus::READY])->id,
            ],
            403,
        ];
    }

    public function test_content_encrypted_before_a_key_rotation_still_downloads(): void
    {
        $content = random_bytes(1024);
        $attachment = Attachment::factory()->create();
        $this->upload($attachment, $content);
        $previousKey = config('app.key');

        config(['app.key' => 'base64:'.base64_encode(random_bytes(32)), 'app.previous_keys' => [$previousKey]]);

        $response = $this->as($attachment->user)->get("/api/attachments/{$attachment->id}/file")->assertOk();
        $this->assertSame($content, $response->streamedContent());
    }

    public function test_a_file_tombstone_deletes_its_content(): void
    {
        $attachment = Attachment::factory()->create(['updated_at' => '2026-11-30 09:00:00.300']);
        $this->upload($attachment, 'gait');

        $this->as($attachment->user)->postJson('/api/sync', ['cursor' => null, 'changes' => ['attachments' => [[
            'id' => $attachment->id,
            'kind' => 'file',
            'name' => $attachment->name,
            'category' => 'image',
            'created_at' => '2026-11-30T08:00:00.300Z',
            'updated_at' => '2026-12-01T09:00:00.300Z',
            'deleted_at' => '2026-12-01T09:00:00.300Z',
        ]]]])->assertOk();

        Storage::disk('local')->assertMissing($attachment->contentPath());
        $this->assertSoftDeleted('attachments', [
            'id' => $attachment->id,
            'status' => AttachmentStatus::AWAITING_UPLOAD->value,
            'path' => null,
        ]);
    }

    private function upload(Attachment $attachment, string $content): void
    {
        $this->as($attachment->user)
            ->postJson("/api/attachments/{$attachment->id}/file", ['file' => UploadedFile::fake()->createWithContent('upload', $content)])
            ->assertNoContent(202);
    }

    private function as(User $user): static
    {
        $this->forgetAuthenticatedUser();

        return $this->withToken($user->createToken('attachment-content-test')->plainTextToken);
    }
}
