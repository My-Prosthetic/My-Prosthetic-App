<?php

namespace App\Sync\Collections;

use App\Models\MedicalProfile;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Arr;

/**
 * The patient's single profile. A profile pushed with another id yields to the cloud's one.
 */
class MedicalProfileCollection extends SyncCollection
{
    public function key(): string
    {
        return 'medical_profile';
    }

    public function push(array $changes): void
    {
        $record = $changes['medical_profile'] ?? null;

        if ($record === null) {
            return;
        }

        $this->find($record['id'], 0);
        $profile = $this->query()->first();

        if ($profile !== null && $profile->id !== $record['id']) {
            $this->echo($profile);

            return;
        }

        $this->pushRecord($record, 0);
    }

    /**
     * @return array<string, mixed>|null
     */
    public function pull(?int $cursor): ?array
    {
        return parent::pull($cursor)[0] ?? null;
    }

    /**
     * @return Builder<MedicalProfile>
     */
    protected function query(): Builder
    {
        return $this->profileOfPatient();
    }

    protected function attributes(array $record): array
    {
        return [
            'user_id' => $this->run->patient->id,
            ...Arr::only($record, ['k_level']),
        ];
    }

    /**
     * @param  MedicalProfile  $record
     * @return array<string, mixed>
     */
    protected function toPayload(Model $record): array
    {
        return [
            'id' => $record->id,
            'k_level' => $record->k_level?->value,
            'created_at' => self::moment($record->created_at),
            'updated_at' => self::moment($record->updated_at),
        ];
    }

    protected function path(int $index, string $field): string
    {
        return "changes.medical_profile.{$field}";
    }
}
