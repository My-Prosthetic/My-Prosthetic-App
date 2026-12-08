<?php

namespace App\Sync\Collections;

use App\Models\Prosthesis;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Arr;

class ProsthesisCollection extends SyncCollection
{
    public function key(): string
    {
        return 'prostheses';
    }

    /**
     * @return Builder<Prosthesis>
     */
    protected function query(): Builder
    {
        return Prosthesis::query()->withTrashed()->whereBelongsTo($this->run->patient, 'user');
    }

    protected function attributes(array $record): array
    {
        return [
            'user_id' => $this->run->patient->id,
            ...Arr::only($record, [
                'name',
                'side',
                'limb_type',
                'amputation_level',
                'description',
                'start_date',
                'replacement_date',
            ]),
        ];
    }

    /**
     * @param  Prosthesis  $record
     * @return array<string, mixed>
     */
    protected function toPayload(Model $record): array
    {
        return [
            'id' => $record->id,
            'name' => $record->name,
            'side' => $record->side->value,
            'limb_type' => $record->limb_type->value,
            'amputation_level' => $record->amputation_level,
            'description' => $record->description,
            'start_date' => $record->start_date?->format('Y-m-d'),
            'replacement_date' => $record->replacement_date?->format('Y-m-d'),
            'created_at' => self::moment($record->created_at),
            'updated_at' => self::moment($record->updated_at),
            'deleted_at' => self::moment($record->deleted_at),
        ];
    }
}
