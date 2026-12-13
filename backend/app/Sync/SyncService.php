<?php

namespace App\Sync;

use App\Models\User;
use App\Sync\Collections\AttachmentCollection;
use App\Sync\Collections\ComponentCollection;
use App\Sync\Collections\ConditionCollection;
use App\Sync\Collections\IncidentCollection;
use App\Sync\Collections\MeasurementCollection;
use App\Sync\Collections\MedicalProfileCollection;
use App\Sync\Collections\MedicationCollection;
use App\Sync\Collections\ProsthesisCollection;
use App\Sync\Collections\SyncCollection;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

class SyncService
{
    /**
     * @param  array<string, mixed>  $changes
     * @return array{cursor: int, changes: array<string, mixed>}
     */
    public function sync(User $patient, ?int $cursor, array $changes): array
    {
        return DB::transaction(function () use ($patient, $cursor, $changes): array {
            $patient = User::query()->whereKey($patient->getKey())->lockForUpdate()->firstOrFail();

            if ($cursor !== null && $cursor > $patient->sync_version) {
                $cursor = null;
            }

            $run = new SyncRun($patient, CarbonImmutable::now()->startOfMillisecond(), $patient->sync_version + 1);
            $collections = $this->collections($run);

            foreach ($collections as $collection) {
                $collection->push($changes);
            }

            if ($run->wrote) {
                $patient->timestamps = false;
                $patient->sync_version = $run->version;
                $patient->save();
            }

            $pulled = [];

            foreach ($collections as $collection) {
                $pulled[$collection->key()] = $collection->pull($cursor);
            }

            return ['cursor' => $patient->sync_version, 'changes' => $pulled];
        });
    }

    /**
     * Parents come first, so a parent pushed in the same request exists when its children are checked.
     *
     * @return list<SyncCollection>
     */
    private function collections(SyncRun $run): array
    {
        return [
            new ProsthesisCollection($run),
            new ComponentCollection($run),
            new IncidentCollection($run),
            new AttachmentCollection($run),
            new MedicalProfileCollection($run),
            new ConditionCollection($run),
            new MedicationCollection($run),
            new MeasurementCollection($run),
        ];
    }
}
