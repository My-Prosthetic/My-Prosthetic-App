<?php

namespace Tests\Feature;

use App\Enums\AttachmentKind;
use App\Enums\AttachmentStatus;
use App\Models\Attachment;
use App\Models\Component;
use App\Models\Incident;
use App\Models\Prosthesis;
use App\Models\User;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class AttachmentTest extends TestCase
{
    use RefreshDatabase;

    public function test_name_is_encrypted_at_rest(): void
    {
        $attachment = Attachment::factory()->create(['name' => 'Stump abrasion']);

        $storedName = DB::table('attachments')->where('id', $attachment->id)->value('name');

        $this->assertNotSame('Stump abrasion', $storedName);
        $this->assertSame('Stump abrasion', Crypt::decryptString($storedName));
        $this->assertSame('Stump abrasion', $attachment->refresh()->name);
    }

    #[DataProvider('initialStatuses')]
    public function test_new_file_awaits_its_content_and_folder_has_none(AttachmentKind $kind, ?AttachmentStatus $status): void
    {
        $attachment = User::factory()->create()->attachments()->create([
            'kind' => $kind,
            'name' => 'Gait',
        ]);

        $this->assertSame($status, $attachment->refresh()->status);
    }

    public static function initialStatuses(): iterable
    {
        yield 'file' => [AttachmentKind::FILE, AttachmentStatus::AWAITING_UPLOAD];
        yield 'folder' => [AttachmentKind::FOLDER, null];
    }

    /**
     * @param  list<string>  $references
     */
    #[DataProvider('impossiblePlaces')]
    public function test_postgresql_rejects_an_impossible_place(array $references): void
    {
        if (DB::getDriverName() !== 'pgsql') {
            $this->markTestSkipped('The place CHECK constraint exists only on PostgreSQL.');
        }

        $prosthesis = Prosthesis::factory()->create();
        $place = [
            'prosthesis_id' => $prosthesis->id,
            'component_id' => Component::factory()->for($prosthesis)->create()->id,
            'incident_id' => Incident::factory()->for($prosthesis)->create()->id,
        ];

        $this->expectException(QueryException::class);
        $this->expectExceptionMessage('attachments_place');

        DB::table('attachments')->insert([
            'id' => (string) Str::uuid7(),
            'user_id' => $prosthesis->user_id,
            'kind' => AttachmentKind::FILE->value,
            'name' => 'Gait',
            ...Arr::only($place, $references),
        ]);
    }

    public static function impossiblePlaces(): iterable
    {
        yield 'component without prosthesis' => [['component_id']];
        yield 'incident without prosthesis' => [['incident_id']];
        yield 'component and incident' => [['prosthesis_id', 'component_id', 'incident_id']];
    }
}
