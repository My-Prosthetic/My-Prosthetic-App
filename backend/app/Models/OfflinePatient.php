<?php

namespace App\Models;

use App\ValueObjects\PatientExport;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Scope;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Str;

/** @property array $report The decrypted mobile report. */
#[Fillable(['specialist_id', 'name', 'search_name', 'report_digest', 'report'])]
class OfflinePatient extends Model
{
    use HasUuids;

    protected function casts(): array
    {
        return [
            'report' => 'encrypted:array',
            'private_note' => 'encrypted',
            'archived_at' => 'datetime',
        ];
    }

    /** @param Builder<self> $query */
    #[Scope]
    protected function activeFor(Builder $query, User $specialist): void
    {
        $query->where('specialist_id', $specialist->id)->whereNull('archived_at');
    }

    /** @return HasMany<OfflinePatientRecommendation, $this> */
    public function recommendations(): HasMany
    {
        return $this->hasMany(OfflinePatientRecommendation::class);
    }

    public function displayId(): string
    {
        return '#MP-'.Str::upper($this->id);
    }

    public function export(): PatientExport
    {
        return new PatientExport($this->report);
    }
}
