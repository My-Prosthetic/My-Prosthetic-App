<?php

namespace App\Sync\Collections;

use App\Models\MedicalProfile;
use App\Models\Prosthesis;
use App\Sync\LastWriteWins;
use App\Sync\SyncRun;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Validation\ValidationException;

abstract class SyncCollection
{
    public const MOMENT_FORMAT = 'Y-m-d\TH:i:s.v\Z';

    /** @var array<string, Model> */
    private array $echoed = [];

    public function __construct(protected readonly SyncRun $run) {}

    abstract public function key(): string;

    /**
     * Every record of the patient, Tombstones included.
     *
     * @return Builder<covariant Model>
     */
    abstract protected function query(): Builder;

    /**
     * @param  array<string, mixed>  $record
     * @return array<string, mixed>
     */
    abstract protected function attributes(array $record): array;

    /**
     * @return array<string, mixed>
     */
    abstract protected function toPayload(Model $record): array;

    /**
     * @param  array<string, mixed>  $changes
     */
    public function push(array $changes): void
    {
        foreach ($changes[$this->key()] ?? [] as $index => $record) {
            $this->pushRecord($record, $index);
        }
    }

    /**
     * Records changed since the cursor by other Syncs, plus the ones this Sync echoes.
     *
     * @return array<array-key, mixed>|null
     */
    public function pull(?int $cursor): ?array
    {
        return $this->query()
            ->where('sync_version', '<', $this->run->version)
            ->when($cursor !== null, fn (Builder $query) => $query->where('sync_version', '>', $cursor))
            ->get()
            ->merge(array_values($this->echoed))
            ->map(fn (Model $record): array => $this->toPayload($record))
            ->values()
            ->all();
    }

    /**
     * @param  array<string, mixed>  $record
     */
    protected function pushRecord(array $record, int $index): void
    {
        $stored = $this->find($record['id'], $index);
        $corrected = $this->corrected($record);
        $device = self::parseMoment($record['updated_at']);
        $storedTime = $stored?->getAttribute('updated_at');
        $time = LastWriteWins::timeToStore($storedTime, $device, $this->run->now);

        if ($stored !== null && $time === null) {
            // A tie is a retry of the version the device already has.
            if (! $device->equalTo($storedTime) || $corrected !== $record) {
                $this->echo($stored);
            }

            return;
        }

        // Only a winning change is checked, so a stale one with an outdated reference is echoed, not refused.
        $this->checkReferences($corrected, $index);

        $model = $stored ?? $this->newRecord($record);
        $model->forceFill([
            ...$this->attributes($corrected),
            'updated_at' => $time,
            'sync_version' => $this->run->version,
        ]);

        if ($model::isSoftDeletable()) {
            $model->forceFill(['deleted_at' => self::parseMoment($record['deleted_at'] ?? null)]);
        }

        $model->save();
        $this->afterWrite($model, $corrected);
        $this->run->wrote = true;

        if (! $device->equalTo($time) || $corrected !== $record) {
            $this->echo($model);
        }
    }

    /**
     * The record with the references the cloud corrects.
     *
     * @param  array<string, mixed>  $record
     * @return array<string, mixed>
     */
    protected function corrected(array $record): array
    {
        return $record;
    }

    /**
     * @param  array<string, mixed>  $record
     */
    protected function checkReferences(array $record, int $index): void {}

    /**
     * @param  array<string, mixed>  $record
     */
    protected function checkOwnProsthesis(array $record, int $index): void
    {
        if (! $this->prosthesesOfPatient()->whereKey($record['prosthesis_id'])->exists()) {
            throw $this->refusal($index, 'prosthesis_id');
        }
    }

    /**
     * @param  array<string, mixed>  $record
     */
    protected function afterWrite(Model $model, array $record): void {}

    protected function echo(Model $record): void
    {
        $this->echoed[$record->getKey()] = $record;
    }

    /**
     * @return Builder<Prosthesis>
     */
    protected function prosthesesOfPatient(): Builder
    {
        return Prosthesis::query()->withTrashed()->whereBelongsTo($this->run->patient, 'user');
    }

    /**
     * @return Builder<MedicalProfile>
     */
    protected function profileOfPatient(): Builder
    {
        return MedicalProfile::query()->whereBelongsTo($this->run->patient, 'patient');
    }

    protected function refusal(int $index, string $field): ValidationException
    {
        $path = $this->path($index, $field);

        return ValidationException::withMessages([$path => __('validation.exists', ['attribute' => $path])]);
    }

    protected function path(int $index, string $field): string
    {
        return "changes.{$this->key()}.{$index}.{$field}";
    }

    protected static function moment(?CarbonInterface $value): ?string
    {
        return $value?->copy()->utc()->format(self::MOMENT_FORMAT);
    }

    /**
     * An id stored under another patient is refused like an unknown parent.
     */
    protected function find(string $id, int $index): ?Model
    {
        $record = $this->query()->find($id);

        if ($record === null && $this->query()->getModel()->newQueryWithoutScopes()->whereKey($id)->exists()) {
            throw $this->refusal($index, 'id');
        }

        return $record;
    }

    /**
     * @param  array<string, mixed>  $record
     */
    private function newRecord(array $record): Model
    {
        $model = $this->query()->newModelInstance()->forceFill(['id' => $record['id']]);

        if (isset($record['created_at'])) {
            $model->forceFill(['created_at' => self::parseMoment($record['created_at'])]);
        }

        return $model;
    }

    protected static function parseMoment(?string $value): ?CarbonImmutable
    {
        return $value === null ? null : CarbonImmutable::createFromFormat(self::MOMENT_FORMAT, $value, 'UTC');
    }
}
