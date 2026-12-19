<?php

namespace App\Models;

use App\Enums\LimbType;
use App\Enums\ProsthesisSide;
use App\Models\Concerns\Syncable;
use Database\Factories\MeasurementFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Support\Carbon;

#[Fillable([
    'side',
    'limb_type',
    'measured_at',
])]
class Measurement extends Model
{
    /** @use HasFactory<MeasurementFactory> */
    use HasFactory, HasUuids, SoftDeletes, Syncable;

    /**
     * @return BelongsTo<User, $this>
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /**
     * @return HasMany<MeasurementLevel, $this>
     */
    public function levels(): HasMany
    {
        return $this->hasMany(MeasurementLevel::class)->orderBy('level');
    }

    /** @param Builder<Measurement> $query */
    public function scopeVisibleTo(Builder $query, User $actor, User $patient): void
    {
        $query->where('user_id', $patient->getKey());

        if ($actor->is($patient)) {
            return;
        }

        if (! ($actor->receivedShareFrom($patient)?->permissions->medicalHistory ?? false)) {
            $query->whereRaw('1 = 0');
        }
    }

    /** @param Builder<Measurement> $query */
    public function scopeMeasuredFrom(Builder $query, string $date): void
    {
        $query->where('measured_at', '>=', Carbon::createFromFormat('Y-m-d', $date, 'UTC')->startOfDay());
    }

    /** @param Builder<Measurement> $query */
    public function scopeMeasuredTo(Builder $query, string $date): void
    {
        $query->where('measured_at', '<=', Carbon::createFromFormat('Y-m-d', $date, 'UTC')->endOfDay());
    }

    /**
     * @return array{
     *     side: 'App\\Enums\\ProsthesisSide',
     *     limb_type: 'App\\Enums\\LimbType',
     *     measured_at: 'datetime',
     * }
     */
    protected function casts(): array
    {
        return [
            'side' => ProsthesisSide::class,
            'limb_type' => LimbType::class,
            'measured_at' => 'datetime',
        ];
    }
}
