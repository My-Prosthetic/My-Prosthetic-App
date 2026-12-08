<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\Prosthesis;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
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

    private function as(User $user): static
    {
        $this->forgetAuthenticatedUser();

        return $this->withToken($user->createToken('sync-test')->plainTextToken);
    }
}
