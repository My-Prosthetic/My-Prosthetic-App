<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\Attachment;
use App\Models\Component;
use App\Models\Condition;
use App\Models\Measurement;
use App\Models\MeasurementLevel;
use App\Models\MedicalProfile;
use App\Models\Prosthesis;
use App\Models\User;
use App\Sync\Collections\SyncCollection;
use Carbon\CarbonImmutable;
use Closure;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Arr;
use Illuminate\Support\Str;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class SyncApiTest extends TestCase
{
    use RefreshDatabase;

    private const OWN_PROSTHESIS = '11111111-1111-4111-8111-111111111111';

    private const PROFILE = '22222222-2222-4222-8222-222222222222';

    private const FOLDER = ['kind' => 'folder', 'extension' => null, 'category' => null, 'mime_type' => null, 'size' => null];

    /**
     * @return array<string, array{UserRole|null, int}>
     */
    public static function refusedCallers(): array
    {
        return [
            'no token' => [null, 401],
            'prosthetist' => [UserRole::PROSTHETIST, 403],
            'administrator' => [UserRole::ADMIN, 403],
        ];
    }

    #[DataProvider('refusedCallers')]
    public function test_only_patients_can_sync(?UserRole $role, int $status): void
    {
        if ($role !== null) {
            $this->as(User::factory()->create(['role' => $role]));
        }

        $this->postJson('/api/sync', ['cursor' => null, 'changes' => []])->assertStatus($status);
    }

    /**
     * @return array<string, array{int|null, list<int>}>
     */
    public static function cursors(): array
    {
        return [
            'no cursor' => [null, [1, 2, 3]],
            'cursor 1' => [1, [2, 3]],
            'cursor above the counter' => [99, [1, 2, 3]],
        ];
    }

    /**
     * @param  list<int>  $expectedVersions
     */
    #[DataProvider('cursors')]
    public function test_pull_returns_the_patients_prostheses_changed_since_the_cursor(?int $cursor, array $expectedVersions): void
    {
        $patient = User::factory()->create(['sync_version' => 3]);
        $prostheses = collect([1, 2, 3])->mapWithKeys(fn (int $version): array => [
            $version => Prosthesis::factory()->for($patient)->create([
                'sync_version' => $version,
                'deleted_at' => $version === 3 ? '2026-11-30 10:00:00.300' : null,
            ]),
        ]);
        Prosthesis::factory()->create(['sync_version' => 2]);

        $response = $this->as($patient)
            ->postJson('/api/sync', ['cursor' => $cursor, 'changes' => []])
            ->assertOk()
            ->assertJsonPath('data.cursor', 3);

        $this->assertEqualsCanonicalizing(
            $prostheses->only($expectedVersions)->pluck('id')->all(),
            $response->json('data.changes.prostheses.*.id'),
        );
        $this->assertSame('2026-11-30T10:00:00.300Z', collect($response->json('data.changes.prostheses'))
            ->firstWhere('id', $prostheses[3]->id)['deleted_at']);
    }

    public function test_pushed_records_come_back_unchanged_in_a_full_pull(): void
    {
        $patient = User::factory()->create();
        $photoId = (string) Str::uuid();
        $prosthesis = $this->prosthesisRecord([
            'description' => 'Daily use',
            'image_ref' => "attachment:{$photoId}",
            'start_date' => '2026-01-15',
            'replacement_date' => '2030-01-15',
        ]);
        $socket = $this->componentRecord($prosthesis['id'], ['type' => 'socket']);
        $incident = $this->incidentRecord($prosthesis['id'], [
            'component_id' => $socket['id'],
            'activity' => 'walking',
            'intensity' => 7,
            'description' => 'Pressure on the front',
            'pain_point' => ['x' => 0.25, 'y' => 0.75, 'view' => 'front_back'],
        ]);
        $folder = $this->attachmentRecord([...self::FOLDER, 'prosthesis_id' => $prosthesis['id'], 'name' => 'Fitting']);
        $changes = [
            'prostheses' => [
                $prosthesis,
                $this->prosthesisRecord(['image_ref' => 'icon:leg']),
                $this->prosthesisRecord(['deleted_at' => '2026-11-30T09:00:00.300Z']),
            ],
            'components' => [
                $this->componentRecord($prosthesis['id'], [
                    'type' => 'socket',
                    'name' => 'Test socket',
                    'serial_number' => 'SN-1',
                    'is_test_socket' => true,
                    'is_historical' => true,
                    'replacement_at' => '2027-01-01T00:00:00.300Z',
                    'warranty_until' => '2028-01-01T00:00:00.300Z',
                    'description' => 'Rubs after long walks',
                    'remind_exchange_email' => true,
                    'remind_exchange_app' => false,
                    'remind_exchange_push' => true,
                    'remind_warranty_email' => false,
                    'remind_warranty_app' => true,
                    'remind_warranty_push' => false,
                ]),
                $socket,
            ],
            'incidents' => [
                $incident,
                $this->incidentRecord($prosthesis['id'], ['type' => 'mechanical_failure']),
            ],
            'attachments' => [
                $folder,
                $this->attachmentRecord(['id' => $photoId, 'prosthesis_id' => $prosthesis['id'], 'parent_id' => $folder['id']]),
                $this->attachmentRecord([
                    'prosthesis_id' => $prosthesis['id'],
                    'component_id' => $socket['id'],
                    'name' => 'Socket scan',
                    'extension' => '.stl',
                    'category' => 'model',
                    'mime_type' => 'model/stl',
                ]),
                $this->attachmentRecord([
                    'prosthesis_id' => $prosthesis['id'],
                    'incident_id' => $incident['id'],
                    'name' => 'Gait',
                    'extension' => '.mp4',
                    'category' => 'video',
                    'mime_type' => 'video/mp4',
                    'size' => 0,
                ]),
                $this->attachmentRecord(['extension' => null, 'category' => 'document', 'mime_type' => null, 'size' => null]),
                $this->attachmentRecord(['deleted_at' => '2026-11-30T09:00:00.300Z']),
            ],
            'conditions' => [$this->conditionRecord(self::PROFILE)],
            'medications' => [$this->medicationRecord(self::PROFILE)],
            'measurements' => [
                $this->measurementRecord(),
                $this->measurementRecord(['levels' => [['level' => 1, 'distance_cm' => 10, 'circumference_cm' => 30.75]]]),
            ],
        ];
        $profile = $this->profileRecord(['k_level' => 'K3']);

        $first = $this->as($patient)
            ->postJson('/api/sync', ['cursor' => null, 'changes' => [...$changes, 'medical_profile' => $profile]])
            ->assertOk()
            ->assertJsonPath('data.cursor', 1)
            ->assertJsonPath('data.changes.medical_profile', null);

        foreach (array_keys($changes) as $collection) {
            $first->assertJsonPath("data.changes.{$collection}", []);
        }

        $pulled = $this->as($patient)
            ->postJson('/api/sync', ['cursor' => null, 'changes' => []])
            ->assertOk()
            ->assertJsonPath('data.cursor', 1)
            ->json('data.changes');

        foreach ($changes as $collection => $records) {
            $this->assertSameRecords($records, $pulled[$collection]);
        }
        $this->assertSameRecords([$profile], [$pulled['medical_profile']]);
    }

    /**
     * Rows: stored and pushed [updated_at, deleted], winner, stored updated_at after, cloud version echoed.
     *
     * @return array<string, array{array{string, bool}, array{string, bool}, string, string, bool}>
     */
    public static function conflicts(): array
    {
        return [
            'edit later than cloud edit' => [['10:00', false], ['11:00', false], 'device', '11:00', false],
            'edit earlier than cloud edit' => [['11:00', false], ['10:00', false], 'cloud', '11:00', true],
            'edit equal to cloud edit' => [['10:00', false], ['10:00', false], 'cloud', '10:00', false],
            'delete later than cloud edit' => [['10:00', false], ['11:00', true], 'device', '11:00', false],
            'delete earlier than cloud edit' => [['11:00', false], ['10:00', true], 'cloud', '11:00', true],
            'edit later than cloud Tombstone' => [['10:00', true], ['11:00', false], 'device', '11:00', false],
            'edit earlier than cloud Tombstone' => [['11:00', true], ['10:00', false], 'cloud', '11:00', true],
            'edit from a clock in the future' => [['10:00', false], ['2027', false], 'device', '12:00', true],
        ];
    }

    /**
     * @param  array{string, bool}  $stored
     * @param  array{string, bool}  $pushed
     */
    #[DataProvider('conflicts')]
    public function test_conflicts_are_settled_by_last_write_wins(array $stored, array $pushed, string $winner, string $storedAfter, bool $echoed): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-11-30 12:00:00.000'));
        $moment = fn (string $time): string => $time === '2027'
            ? '2027-11-30T10:00:00.000Z'
            : "2026-11-30T{$time}:00.000Z";

        $patient = User::factory()->create();
        $prosthesis = Prosthesis::factory()->for($patient)->create([
            'name' => 'cloud',
            'updated_at' => CarbonImmutable::parse($moment($stored[0])),
            'deleted_at' => $stored[1] ? CarbonImmutable::parse($moment($stored[0])) : null,
        ]);
        $deleted = $winner === 'device' ? $pushed[1] : $stored[1];

        $response = $this->as($patient)
            ->postJson('/api/sync', ['cursor' => 0, 'changes' => ['prostheses' => [
                $this->prosthesisRecord([
                    'id' => $prosthesis->id,
                    'name' => 'device',
                    'updated_at' => $moment($pushed[0]),
                    'deleted_at' => $pushed[1] ? $moment($pushed[0]) : null,
                ]),
            ]]])
            ->assertOk()
            ->assertJsonPath('data.cursor', $winner === 'device' ? 1 : 0);

        $prosthesis = Prosthesis::withTrashed()->findOrFail($prosthesis->id);
        $this->assertSame($winner, $prosthesis->name);
        $this->assertSame($moment($storedAfter), $prosthesis->updated_at?->format(SyncCollection::MOMENT_FORMAT));
        $this->assertSame($deleted, $prosthesis->trashed());

        $this->assertSame($echoed ? [[
            'id' => $prosthesis->id,
            'name' => $winner,
            'updated_at' => $moment($storedAfter),
            'deleted' => $deleted,
        ]] : [], collect($response->json('data.changes.prostheses'))->map(fn (array $record): array => [
            'id' => $record['id'],
            'name' => $record['name'],
            'updated_at' => $record['updated_at'],
            'deleted' => $record['deleted_at'] !== null,
        ])->all());
    }

    /**
     * @return array<string, array{Closure(self): array<string, mixed>, string}>
     */
    public static function refusedPayloads(): array
    {
        return [
            'moment without milliseconds' => [
                fn (self $test): array => ['prostheses' => [$test->prosthesisRecord(['updated_at' => '2026-11-30T09:00:00Z'])]],
                'changes.prostheses.0.updated_at',
            ],
            'photo path as the prosthesis image' => [
                fn (self $test): array => ['prostheses' => [$test->prosthesisRecord(['image_ref' => 'photo:prosthesis-photos/1/a.jpg'])]],
                'changes.prostheses.0.image_ref',
            ],
            'unknown Collection' => [
                fn (self $test): array => ['goals' => []],
                'changes',
            ],
            'more records than the limit' => [
                function (self $test): array {
                    config(['sync.max_records' => 2]);

                    return ['prostheses' => [$test->prosthesisRecord(), $test->prosthesisRecord(), $test->prosthesisRecord()]];
                },
                'changes',
            ],
            'test socket flag on a liner' => [
                fn (self $test): array => ['components' => [$test->componentRecord((string) Str::uuid(), ['type' => 'liner', 'is_test_socket' => false])]],
                'changes.components.0.is_test_socket',
            ],
            'intensity on a mechanical failure' => [
                fn (self $test): array => ['incidents' => [$test->incidentRecord((string) Str::uuid(), ['type' => 'mechanical_failure', 'intensity' => 3])]],
                'changes.incidents.0.intensity',
            ],
            'pain point on phantom pain' => [
                fn (self $test): array => ['incidents' => [$test->incidentRecord((string) Str::uuid(), [
                    'type' => 'phantom_pain',
                    'pain_point' => ['x' => 0.5, 'y' => 0.5, 'view' => 'side'],
                ])]],
                'changes.incidents.0.pain_point',
            ],
            'empty pain point' => [
                fn (self $test): array => ['incidents' => [$test->incidentRecord((string) Str::uuid(), ['pain_point' => []])]],
                'changes.incidents.0.pain_point',
            ],
            'level repeated in one Measurement' => [
                fn (self $test): array => ['measurements' => [$test->measurementRecord(['levels' => [
                    ['level' => 1, 'distance_cm' => 5, 'circumference_cm' => 30.5],
                    ['level' => 1, 'distance_cm' => 10, 'circumference_cm' => 31.5],
                ]])]],
                'changes.measurements.0.levels',
            ],
            'Circumference with three decimals' => [
                fn (self $test): array => ['measurements' => [$test->measurementRecord(['levels' => [
                    ['level' => 1, 'distance_cm' => 5, 'circumference_cm' => 30.125],
                ]])]],
                'changes.measurements.0.levels.0.circumference_cm',
            ],
            'file without category' => [
                fn (self $test): array => ['attachments' => [$test->attachmentRecord(['category' => null])]],
                'changes.attachments.0.category',
            ],
            'Folder with category' => [
                fn (self $test): array => ['attachments' => [$test->attachmentRecord([...self::FOLDER, 'category' => 'image'])]],
                'changes.attachments.0.category',
            ],
            'component without prosthesis' => [
                fn (self $test): array => ['attachments' => [$test->attachmentRecord(['component_id' => (string) Str::uuid()])]],
                'changes.attachments.0.prosthesis_id',
            ],
            'component and incident together' => [
                fn (self $test): array => ['attachments' => [$test->attachmentRecord([
                    'prosthesis_id' => (string) Str::uuid(),
                    'component_id' => (string) Str::uuid(),
                    'incident_id' => (string) Str::uuid(),
                ])]],
                'changes.attachments.0.component_id',
            ],
            'component of another prosthesis of the patient' => [
                function (self $test): array {
                    [$own, $other] = [$test->prosthesisRecord(), $test->prosthesisRecord()];
                    $component = $test->componentRecord($other['id']);

                    return [
                        'prostheses' => [$own, $other],
                        'components' => [$component],
                        'attachments' => [$test->attachmentRecord(['prosthesis_id' => $own['id'], 'component_id' => $component['id']])],
                    ];
                },
                'changes.attachments.0.component_id',
            ],
            'incident of another prosthesis of the patient' => [
                function (self $test): array {
                    [$own, $other] = [$test->prosthesisRecord(), $test->prosthesisRecord()];
                    $incident = $test->incidentRecord($other['id']);

                    return [
                        'prostheses' => [$own, $other],
                        'incidents' => [$incident],
                        'attachments' => [$test->attachmentRecord(['prosthesis_id' => $own['id'], 'incident_id' => $incident['id']])],
                    ];
                },
                'changes.attachments.0.incident_id',
            ],
            'parent that is a file' => [
                function (self $test): array {
                    $file = $test->attachmentRecord();

                    return ['attachments' => [$file, $test->attachmentRecord(['parent_id' => $file['id']])]];
                },
                'changes.attachments.1.parent_id',
            ],
            'parent in another place' => [
                function (self $test): array {
                    $prosthesis = $test->prosthesisRecord();
                    $folder = $test->attachmentRecord(self::FOLDER);

                    return [
                        'prostheses' => [$prosthesis],
                        'attachments' => [$folder, $test->attachmentRecord(['prosthesis_id' => $prosthesis['id'], 'parent_id' => $folder['id']])],
                    ];
                },
                'changes.attachments.1.parent_id',
            ],
            'parent not found' => [
                fn (self $test): array => ['attachments' => [$test->attachmentRecord(['parent_id' => (string) Str::uuid()])]],
                'changes.attachments.0.parent_id',
            ],
        ];
    }

    /**
     * @param  Closure(self): array<string, mixed>  $changes
     */
    #[DataProvider('refusedPayloads')]
    public function test_invalid_payloads_are_refused_with_the_path_of_the_field(Closure $changes, string $path): void
    {
        $patient = User::factory()->create();

        $this->as($patient)
            ->postJson('/api/sync', ['cursor' => null, 'changes' => $changes($this)])
            ->assertUnprocessable()
            ->assertOnlyJsonValidationErrors([$path]);

        $this->assertSame(0, $patient->fresh()?->sync_version);
    }

    /**
     * @return array<string, array{Closure(self, Prosthesis): array<string, mixed>, string}>
     */
    public static function foreignRecords(): array
    {
        return [
            'prosthesis of another patient' => [
                fn (self $test, Prosthesis $foreign): array => ['prostheses' => [$test->prosthesisRecord(['id' => $foreign->id])]],
                'changes.prostheses.0.id',
            ],
            'component under a prosthesis of another patient' => [
                fn (self $test, Prosthesis $foreign): array => ['components' => [$test->componentRecord($foreign->id)]],
                'changes.components.0.prosthesis_id',
            ],
            'component of another patient' => [
                function (self $test, Prosthesis $foreign): array {
                    $component = Component::factory()->for($foreign)->create();

                    return ['components' => [$test->componentRecord(self::OWN_PROSTHESIS, ['id' => $component->id])]];
                },
                'changes.components.0.id',
            ],
            'medical profile of another patient' => [
                function (self $test, Prosthesis $foreign): array {
                    $profile = MedicalProfile::factory()->for($foreign->user, 'patient')->create();

                    return ['medical_profile' => $test->profileRecord(['id' => $profile->id])];
                },
                'changes.medical_profile.id',
            ],
            'attachment of another patient' => [
                function (self $test, Prosthesis $foreign): array {
                    $attachment = Attachment::factory()->for($foreign->user)->create();

                    return ['attachments' => [$test->attachmentRecord(['id' => $attachment->id])]];
                },
                'changes.attachments.0.id',
            ],
        ];
    }

    /**
     * @param  Closure(self, Prosthesis): array<string, mixed>  $changes
     */
    #[DataProvider('foreignRecords')]
    public function test_records_of_another_patient_are_refused(Closure $changes, string $path): void
    {
        $foreign = Prosthesis::factory()->create(['name' => 'foreign', 'updated_at' => now()->subYear()]);

        $patient = User::factory()->create();
        Prosthesis::factory()->for($patient)->create(['id' => self::OWN_PROSTHESIS]);

        $this->as($patient)
            ->postJson('/api/sync', ['cursor' => null, 'changes' => $changes($this, $foreign)])
            ->assertUnprocessable()
            ->assertOnlyJsonValidationErrors([$path]);

        $this->assertSame('foreign', $foreign->fresh()?->name);
        $this->assertSame(0, $patient->fresh()?->sync_version);
    }

    /**
     * @param  array<string, mixed>  $overrides
     * @return array<string, mixed>
     */
    private function prosthesisRecord(array $overrides = []): array
    {
        return [
            'id' => (string) Str::uuid(),
            'name' => 'Running leg',
            'side' => 'left',
            'limb_type' => 'lower',
            'amputation_level' => 'short_thigh',
            'description' => null,
            'image_ref' => null,
            'start_date' => null,
            'replacement_date' => null,
            'created_at' => '2026-11-30T08:00:00.300Z',
            'updated_at' => '2026-11-30T09:00:00.300Z',
            'deleted_at' => null,
            ...$overrides,
        ];
    }

    public function test_a_second_medical_profile_yields_to_the_cloud_profile(): void
    {
        $patient = User::factory()->create();
        $cloudProfile = MedicalProfile::factory()->for($patient, 'patient')->create(['k_level' => 'K1']);
        $condition = $this->conditionRecord(self::PROFILE);

        $response = $this->as($patient)
            ->postJson('/api/sync', ['cursor' => null, 'changes' => [
                'medical_profile' => $this->profileRecord(['k_level' => 'K3']),
                'conditions' => [$condition],
            ]])
            ->assertOk()
            ->assertJsonPath('data.changes.medical_profile.id', $cloudProfile->id)
            ->assertJsonPath('data.changes.medical_profile.k_level', 'K1')
            ->assertJsonPath('data.changes.conditions', [[...$condition, 'medical_profile_id' => $cloudProfile->id]]);

        $this->assertSame([$cloudProfile->id], MedicalProfile::query()->pluck('id')->all());
        $this->assertSame($cloudProfile->id, Condition::query()->findOrFail($condition['id'])->medical_profile_id);
    }

    public function test_a_winning_measurement_replaces_its_levels(): void
    {
        $patient = User::factory()->create();
        $measurement = Measurement::factory()->withLevels(3)->for($patient)->create(['updated_at' => '2026-11-29 09:00:00.000']);
        $levels = [
            ['level' => 1, 'distance_cm' => 5, 'circumference_cm' => 28.5],
            ['level' => 2, 'distance_cm' => 15, 'circumference_cm' => 33.25],
        ];

        $this->as($patient)
            ->postJson('/api/sync', ['cursor' => null, 'changes' => [
                'measurements' => [$this->measurementRecord(['id' => $measurement->id, 'levels' => $levels])],
            ]])
            ->assertOk();

        $this->assertSame($levels, $measurement->levels()->get()
            ->map(fn (MeasurementLevel $level): array => $level->only('level', 'distance_cm', 'circumference_cm'))
            ->all());
    }

    public function test_a_stored_attachment_keeps_its_kind(): void
    {
        $patient = User::factory()->create();
        $file = Attachment::factory()->for($patient)->create(['updated_at' => '2026-11-29 09:00:00.000']);

        $this->as($patient)
            ->postJson('/api/sync', ['cursor' => null, 'changes' => [
                'attachments' => [$this->attachmentRecord([...self::FOLDER, 'id' => $file->id])],
            ]])
            ->assertUnprocessable()
            ->assertOnlyJsonValidationErrors(['changes.attachments.0.kind']);
    }

    public function test_one_refused_record_rolls_back_the_whole_sync(): void
    {
        $patient = User::factory()->create(['sync_version' => 4]);
        $otherComponent = Component::factory()->for(Prosthesis::factory()->for($patient))->create();
        $prosthesis = $this->prosthesisRecord();

        $this->as($patient)
            ->postJson('/api/sync', ['cursor' => 4, 'changes' => [
                'prostheses' => [$prosthesis],
                'incidents' => [$this->incidentRecord($prosthesis['id'], ['component_id' => $otherComponent->id])],
            ]])
            ->assertUnprocessable()
            ->assertOnlyJsonValidationErrors(['changes.incidents.0.component_id']);

        $this->assertDatabaseMissing('prostheses', ['id' => $prosthesis['id']]);
        $this->assertSame(4, $patient->fresh()?->sync_version);
    }

    /**
     * @param  array<string, mixed>  $overrides
     * @return array<string, mixed>
     */
    private function measurementRecord(array $overrides = []): array
    {
        return [
            'id' => (string) Str::uuid(),
            'side' => 'right',
            'limb_type' => 'lower',
            'measured_at' => '2026-11-29T18:00:00.300Z',
            'levels' => [
                ['level' => 1, 'distance_cm' => 5, 'circumference_cm' => 72.5],
                ['level' => 2, 'distance_cm' => 10, 'circumference_cm' => 70.25],
                ['level' => 3, 'distance_cm' => 15, 'circumference_cm' => 66.75],
            ],
            'updated_at' => '2026-11-30T09:00:00.300Z',
            'deleted_at' => null,
            ...$overrides,
        ];
    }

    /**
     * @param  array<string, mixed>  $overrides
     * @return array<string, mixed>
     */
    private function profileRecord(array $overrides = []): array
    {
        return [
            'id' => self::PROFILE,
            'k_level' => null,
            'created_at' => '2026-11-30T08:00:00.300Z',
            'updated_at' => '2026-11-30T09:00:00.300Z',
            ...$overrides,
        ];
    }

    /**
     * @param  array<string, mixed>  $overrides
     * @return array<string, mixed>
     */
    private function conditionRecord(string $profileId, array $overrides = []): array
    {
        return [
            'id' => (string) Str::uuid(),
            'medical_profile_id' => $profileId,
            'name' => 'Diabetes',
            'created_at' => '2026-11-30T08:00:00.300Z',
            'updated_at' => '2026-11-30T09:00:00.300Z',
            'deleted_at' => null,
            ...$overrides,
        ];
    }

    /**
     * @param  array<string, mixed>  $overrides
     * @return array<string, mixed>
     */
    private function medicationRecord(string $profileId, array $overrides = []): array
    {
        return [
            ...$this->conditionRecord($profileId, ['name' => 'Metformin']),
            'usage' => 'Twice a day',
            ...$overrides,
        ];
    }

    /**
     * @param  array<string, mixed>  $overrides
     * @return array<string, mixed>
     */
    private function incidentRecord(string $prosthesisId, array $overrides = []): array
    {
        return [
            'id' => (string) Str::uuid(),
            'prosthesis_id' => $prosthesisId,
            'component_id' => null,
            'type' => 'pain',
            'activity' => null,
            'intensity' => null,
            'description' => null,
            'pain_point' => null,
            'occurred_at' => '2026-11-29T18:00:00.300Z',
            'created_at' => '2026-11-30T08:00:00.300Z',
            'updated_at' => '2026-11-30T09:00:00.300Z',
            'deleted_at' => null,
            ...$overrides,
        ];
    }

    /**
     * @param  array<string, mixed>  $overrides
     * @return array<string, mixed>
     */
    private function attachmentRecord(array $overrides = []): array
    {
        return [
            'id' => (string) Str::uuid(),
            'prosthesis_id' => null,
            'component_id' => null,
            'incident_id' => null,
            'parent_id' => null,
            'kind' => 'file',
            'name' => 'Stump photo',
            'extension' => '.jpg',
            'category' => 'image',
            'mime_type' => 'image/jpeg',
            'size' => 245_760,
            'created_at' => '2026-11-30T08:00:00.300Z',
            'updated_at' => '2026-11-30T09:00:00.300Z',
            'deleted_at' => null,
            ...$overrides,
        ];
    }

    /**
     * @param  array<string, mixed>  $overrides
     * @return array<string, mixed>
     */
    private function componentRecord(string $prosthesisId, array $overrides = []): array
    {
        return [
            'id' => (string) Str::uuid(),
            'prosthesis_id' => $prosthesisId,
            'type' => 'foot',
            'name' => null,
            'manufacturer' => 'Ottobock',
            'model' => 'Triton',
            'serial_number' => null,
            'is_test_socket' => null,
            'is_historical' => false,
            'installed_at' => '2026-02-01T00:00:00.300Z',
            'replacement_at' => null,
            'warranty_until' => null,
            'description' => null,
            'remind_exchange_email' => null,
            'remind_exchange_app' => null,
            'remind_exchange_push' => null,
            'remind_warranty_email' => null,
            'remind_warranty_app' => null,
            'remind_warranty_push' => null,
            'created_at' => '2026-11-30T08:00:00.300Z',
            'updated_at' => '2026-11-30T09:00:00.300Z',
            'deleted_at' => null,
            ...$overrides,
        ];
    }

    /**
     * @param  list<array<string, mixed>>  $expected
     * @param  list<array<string, mixed>>  $actual
     */
    private function assertSameRecords(array $expected, array $actual): void
    {
        $canonical = fn (array $records): array => collect($records)
            ->map(fn (array $record): array => Arr::sortRecursive($record))
            ->sortBy('id')
            ->values()
            ->all();

        $this->assertSame($canonical($expected), $canonical($actual));
    }

    private function as(User $user): static
    {
        $this->forgetAuthenticatedUser();

        return $this->withToken($user->createToken('sync-test')->plainTextToken);
    }
}
