<?php

namespace App\Sync\Collections;

use App\Models\Measurement;
use App\Models\MeasurementLevel;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Arr;

/**
 * A Measurement travels with its full list of levels; a winning change replaces the stored list.
 */
class MeasurementCollection extends SyncCollection
{
    private const LEVEL_FIELDS = ['level', 'distance_cm', 'circumference_cm'];

    public function key(): string
    {
        return 'measurements';
    }

    /**
     * @return Builder<Measurement>
     */
    protected function query(): Builder
    {
        return Measurement::query()->withTrashed()->whereBelongsTo($this->run->patient, 'user')->with('levels');
    }

    protected function attributes(array $record): array
    {
        return [
            'user_id' => $this->run->patient->id,
            ...Arr::only($record, ['side', 'limb_type']),
            'measured_at' => self::parseMoment($record['measured_at']),
        ];
    }

    /**
     * A Tombstone pushed without levels keeps the stored ones.
     *
     * @param  Measurement  $model
     */
    protected function afterWrite(Model $model, array $record): void
    {
        if (! is_array($record['levels'] ?? null)) {
            return;
        }

        $model->levels()->delete();
        $model->levels()->createMany(array_map(
            fn (array $level): array => Arr::only($level, self::LEVEL_FIELDS),
            $record['levels'],
        ));
        $model->unsetRelation('levels');
    }

    /**
     * @param  Measurement  $record
     * @return array<string, mixed>
     */
    protected function toPayload(Model $record): array
    {
        return [
            'id' => $record->id,
            'side' => $record->side->value,
            'limb_type' => $record->limb_type->value,
            'measured_at' => self::moment($record->measured_at),
            'levels' => $record->levels
                ->map(fn (MeasurementLevel $level): array => $level->only(self::LEVEL_FIELDS))
                ->all(),
            'updated_at' => self::moment($record->updated_at),
            'deleted_at' => self::moment($record->deleted_at),
        ];
    }
}
