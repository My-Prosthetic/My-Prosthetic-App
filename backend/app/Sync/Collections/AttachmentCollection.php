<?php

namespace App\Sync\Collections;

use App\Enums\AttachmentKind;
use App\Jobs\DeleteAttachmentContent;
use App\Models\Attachment;
use App\Models\Component;
use App\Models\Incident;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Arr;

/**
 * A Folder must come before its contents in the list, so they find it as their parent.
 */
class AttachmentCollection extends SyncCollection
{
    private const FIELDS = [
        'prosthesis_id',
        'component_id',
        'incident_id',
        'parent_id',
        'kind',
        'name',
        'extension',
        'category',
        'mime_type',
        'size',
    ];

    public function key(): string
    {
        return 'attachments';
    }

    /**
     * @return Builder<Attachment>
     */
    protected function query(): Builder
    {
        return Attachment::query()->withTrashed()->whereBelongsTo($this->run->patient, 'user');
    }

    protected function checkReferences(array $record, int $index): void
    {
        if ($this->query()->whereKey($record['id'])->where('kind', '!=', $record['kind'])->exists()) {
            throw $this->refusal($index, 'kind');
        }

        if (($record['prosthesis_id'] ?? null) !== null) {
            $this->checkOwnProsthesis($record, $index);
            $this->checkSameProsthesis(Component::class, 'component_id', $record, $index);
            $this->checkSameProsthesis(Incident::class, 'incident_id', $record, $index);
        }

        $parentId = $record['parent_id'] ?? null;
        $parentInPlace = $parentId === null || $this->query()
            ->whereKey($parentId)
            ->where('kind', AttachmentKind::FOLDER)
            ->where('prosthesis_id', $record['prosthesis_id'] ?? null)
            ->where('component_id', $record['component_id'] ?? null)
            ->where('incident_id', $record['incident_id'] ?? null)
            ->exists();

        if (! $parentInPlace) {
            throw $this->refusal($index, 'parent_id');
        }
    }

    protected function attributes(array $record): array
    {
        return [
            'user_id' => $this->run->patient->id,
            ...Arr::only($record, self::FIELDS),
        ];
    }

    /**
     * @param  Attachment  $model
     */
    protected function afterWrite(Model $model, array $record): void
    {
        if ($model->kind === AttachmentKind::FILE && $model->trashed()) {
            DeleteAttachmentContent::dispatch($model);
        }
    }

    /**
     * @param  Attachment  $record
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
            'kind' => $record->kind->value,
            'category' => $record->category?->value,
            'created_at' => self::moment($record->created_at),
            'updated_at' => self::moment($record->updated_at),
            'deleted_at' => self::moment($record->deleted_at),
        ];
    }

    /**
     * @param  class-string<Component|Incident>  $model
     * @param  array<string, mixed>  $record
     */
    private function checkSameProsthesis(string $model, string $field, array $record, int $index): void
    {
        $id = $record[$field] ?? null;
        $sameProsthesis = $id === null || $model::query()
            ->withoutGlobalScope('active_prosthesis')
            ->withTrashed()
            ->whereKey($id)
            ->where('prosthesis_id', $record['prosthesis_id'])
            ->exists();

        if (! $sameProsthesis) {
            throw $this->refusal($index, $field);
        }
    }
}
