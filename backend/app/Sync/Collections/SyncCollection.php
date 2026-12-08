<?php

namespace App\Sync\Collections;

use App\Models\User;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;

abstract class SyncCollection
{
    public const MOMENT_FORMAT = 'Y-m-d\TH:i:s.v\Z';

    public function __construct(protected readonly User $patient) {}

    /**
     * Every record of the patient, Tombstones included.
     *
     * @return Builder<covariant Model>
     */
    abstract protected function query(): Builder;

    /**
     * @return array<string, mixed>
     */
    abstract protected function toPayload(Model $record): array;

    /**
     * @return list<array<string, mixed>>
     */
    public function changedSince(?int $cursor): array
    {
        return $this->query()
            ->when($cursor !== null, fn (Builder $query) => $query->where('sync_version', '>', $cursor))
            ->get()
            ->map(fn (Model $record): array => $this->toPayload($record))
            ->values()
            ->all();
    }

    protected static function moment(?CarbonInterface $value): ?string
    {
        return $value?->copy()->utc()->format(self::MOMENT_FORMAT);
    }
}
