<?php

namespace Tests\Feature;

use App\Enums\UserRole;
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
        $changes = [
            'prostheses' => [
                $this->prosthesis(['description' => 'Daily use', 'start_date' => '2026-01-15', 'replacement_date' => '2030-01-15']),
                $this->prosthesis(['deleted_at' => '2026-11-30T09:00:00.300Z']),
            ],
        ];

        $this->as($patient)
            ->postJson('/api/sync', ['cursor' => null, 'changes' => $changes])
            ->assertOk()
            ->assertJsonPath('data.cursor', 1)
            ->assertJsonPath('data.changes.prostheses', []);

        $pulled = $this->as($patient)
            ->postJson('/api/sync', ['cursor' => null, 'changes' => []])
            ->assertOk()
            ->assertJsonPath('data.cursor', 1)
            ->json('data.changes');

        foreach ($changes as $collection => $records) {
            $this->assertSameRecords($records, $pulled[$collection]);
        }
    }

    /**
     * Stored and pushed versions as [updated_at, deleted], then the winner, the stored
     * updated_at afterwards and whether the response returns the cloud's version.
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
                $this->prosthesis([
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
                fn (self $test): array => ['prostheses' => [$test->prosthesis(['updated_at' => '2026-11-30T09:00:00Z'])]],
                'changes.prostheses.0.updated_at',
            ],
            'unknown Collection' => [
                fn (self $test): array => ['goals' => []],
                'changes',
            ],
            'more records than the limit' => [
                function (self $test): array {
                    config(['sync.max_records' => 2]);

                    return ['prostheses' => [$test->prosthesis(), $test->prosthesis(), $test->prosthesis()]];
                },
                'changes',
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
                fn (self $test, Prosthesis $foreign): array => ['prostheses' => [$test->prosthesis(['id' => $foreign->id])]],
                'changes.prostheses.0.id',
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

        $this->as(User::factory()->create())
            ->postJson('/api/sync', ['cursor' => null, 'changes' => $changes($this, $foreign)])
            ->assertUnprocessable()
            ->assertOnlyJsonValidationErrors([$path]);

        $this->assertSame('foreign', $foreign->fresh()?->name);
        $this->assertDatabaseCount('prostheses', 1);
    }

    /**
     * @param  array<string, mixed>  $overrides
     * @return array<string, mixed>
     */
    private function prosthesis(array $overrides = []): array
    {
        return [
            'id' => (string) Str::uuid(),
            'name' => 'Running leg',
            'side' => 'left',
            'limb_type' => 'lower',
            'amputation_level' => 'short_thigh',
            'description' => null,
            'start_date' => null,
            'replacement_date' => null,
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
