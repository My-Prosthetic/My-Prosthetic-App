<?php

namespace App\Sync\Collections;

use App\Models\Component;
use App\Models\Incident;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Arr;

class IncidentCollection extends SyncCollection
{
    private const FIELDS = ['prosthesis_id', 'component_id', 'type', 'activity', 'intensity', 'description'];

    public function key(): string
    {
        return 'incidents';
    }

    /**
     * @return Builder<Incident>
     */
    protected function query(): Builder
    {
        return Incident::query()
            ->withoutGlobalScope('active_prosthesis')
            ->withTrashed()
            ->whereIn('prosthesis_id', $this->prosthesesOfPatient()->select('id'));
    }

    protected function withReferences(array $record, int $index): array
    {
        if (! $this->prosthesesOfPatient()->whereKey($record['prosthesis_id'])->exists()) {
            throw $this->refusal($index, 'prosthesis_id');
        }

        $componentId = $record['component_id'] ?? null;
        $sameProsthesis = $componentId === null || Component::query()
            ->withoutGlobalScope('active_prosthesis')
            ->withTrashed()
            ->whereKey($componentId)
            ->where('prosthesis_id', $record['prosthesis_id'])
            ->exists();

        if (! $sameProsthesis) {
            throw $this->refusal($index, 'component_id');
        }

        return $record;
    }

    protected function attributes(array $record): array
    {
        $painPoint = $record['pain_point'] ?? null;

        return [
            ...Arr::only($record, self::FIELDS),
            'pain_point' => $painPoint === null ? null : [
                'x' => (float) $painPoint['x'],
                'y' => (float) $painPoint['y'],
                'view' => $painPoint['view'],
            ],
            'occurred_at' => self::parseMoment($record['occurred_at']),
        ];
    }

    /**
     * @param  Incident  $record
     * @return array<string, mixed>
     */
    protected function toPayload(Model $record): array
    {
        $payload = ['id' => $record->id];

        foreach (self::FIELDS as $field) {
            $payload[$field] = $record->getAttribute($field);
        }

        return [
            ...$payload,
            'pain_point' => $record->pain_point?->toArray(),
            'occurred_at' => self::moment($record->occurred_at),
            'created_at' => self::moment($record->created_at),
            'updated_at' => self::moment($record->updated_at),
            'deleted_at' => self::moment($record->deleted_at),
        ];
    }
}
