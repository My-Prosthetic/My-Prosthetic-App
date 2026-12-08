<?php

namespace App\Sync\Collections;

use App\Models\Component;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Arr;

class ComponentCollection extends SyncCollection
{
    private const FIELDS = [
        'prosthesis_id',
        'type',
        'name',
        'manufacturer',
        'model',
        'serial_number',
        'is_test_socket',
        'is_historical',
        'description',
        'remind_exchange_email',
        'remind_exchange_app',
        'remind_exchange_push',
        'remind_warranty_email',
        'remind_warranty_app',
        'remind_warranty_push',
    ];

    private const MOMENTS = ['installed_at', 'replacement_at', 'warranty_until'];

    public function key(): string
    {
        return 'components';
    }

    /**
     * @return Builder<Component>
     */
    protected function query(): Builder
    {
        return Component::query()
            ->withoutGlobalScope('active_prosthesis')
            ->withTrashed()
            ->whereIn('prosthesis_id', $this->prosthesesOfPatient()->select('id'));
    }

    protected function withReferences(array $record, int $index): array
    {
        if (! $this->prosthesesOfPatient()->whereKey($record['prosthesis_id'])->exists()) {
            throw $this->refusal($index, 'prosthesis_id');
        }

        return $record;
    }

    protected function attributes(array $record): array
    {
        return [
            ...Arr::only($record, self::FIELDS),
            ...array_map(self::parseMoment(...), Arr::only($record, self::MOMENTS)),
        ];
    }

    /**
     * @param  Component  $record
     * @return array<string, mixed>
     */
    protected function toPayload(Model $record): array
    {
        $payload = ['id' => $record->id];

        foreach (self::FIELDS as $field) {
            $payload[$field] = $record->getAttribute($field);
        }

        foreach ([...self::MOMENTS, 'created_at', 'updated_at', 'deleted_at'] as $moment) {
            $payload[$moment] = self::moment($record->getAttribute($moment));
        }

        return [...$payload, 'type' => $record->type->value];
    }
}
