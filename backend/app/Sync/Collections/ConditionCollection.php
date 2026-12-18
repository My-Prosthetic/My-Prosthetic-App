<?php

namespace App\Sync\Collections;

use App\Models\Condition;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Arr;

class ConditionCollection extends ProfileListCollection
{
    public function key(): string
    {
        return 'conditions';
    }

    /**
     * @return Builder<Condition>
     */
    protected function query(): Builder
    {
        return Condition::query()->withTrashed()->whereIn('medical_profile_id', $this->profileOfPatient()->select('id'));
    }

    protected function attributes(array $record): array
    {
        return Arr::only($record, ['medical_profile_id', 'name']);
    }

    /**
     * @param  Condition  $record
     * @return array<string, mixed>
     */
    protected function toPayload(Model $record): array
    {
        return [
            'id' => $record->id,
            'medical_profile_id' => $record->medical_profile_id,
            'name' => $record->name,
            'created_at' => self::moment($record->created_at),
            'updated_at' => self::moment($record->updated_at),
            'deleted_at' => self::moment($record->deleted_at),
        ];
    }
}
