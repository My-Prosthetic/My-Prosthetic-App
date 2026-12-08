<?php

namespace App\Sync;

use App\Models\User;
use App\Sync\Collections\ProsthesisCollection;
use Illuminate\Support\Facades\DB;

class SyncService
{
    /**
     * @param  array<string, mixed>  $changes
     * @return array{cursor: int, changes: array<string, mixed>}
     */
    public function sync(User $patient, ?int $cursor, array $changes): array
    {
        return DB::transaction(function () use ($patient, $cursor): array {
            $patient = User::query()->whereKey($patient->getKey())->lockForUpdate()->firstOrFail();
            $counter = $patient->sync_version;

            if ($cursor !== null && $cursor > $counter) {
                $cursor = null;
            }

            return [
                'cursor' => $counter,
                'changes' => [
                    'prostheses' => (new ProsthesisCollection($patient))->changedSince($cursor),
                ],
            ];
        });
    }
}
