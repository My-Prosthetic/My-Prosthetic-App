<?php

namespace App\Sync\Collections;

use App\Models\Medication;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Arr;

class MedicationCollection extends ProfileListCollection
{
    public function key(): string
    {
        return 'medications';
    }

    /**
     * @return Builder<Medication>
     */
    protected function query(): Builder
    {
        return Medication::query()->withTrashed()->whereIn('medical_profile_id', $this->profileOfPatient()->select('id'));
    }

    protected function attributes(array $record): array
    {
        return Arr::only($record, ['medical_profile_id', 'name', 'usage']);
    }

    /**
     * @param  Medication  $record
     * @return array<string, mixed>
     */
    protected function toPayload(Model $record): array
    {
        return [
            'id' => $record->id,
            'medical_profile_id' => $record->medical_profile_id,
            'name' => $record->name,
            'usage' => $record->usage,
            'created_at' => self::moment($record->created_at),
            'updated_at' => self::moment($record->updated_at),
            'deleted_at' => self::moment($record->deleted_at),
        ];
    }
}
