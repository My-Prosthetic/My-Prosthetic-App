<?php

namespace App\Models;

use App\Casts\AsEncryptedInteger;
use App\Casts\AsPainPoint;
use App\Models\Concerns\Syncable;
use Database\Factories\IncidentFactory;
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
    'type',
    'activity',
    'intensity',
    'description',
    'pain_point',
    'occurred_at',
])]
class Incident extends Model
{
    /** @use HasFactory<IncidentFactory> */
    use HasFactory, HasUuids, SoftDeletes, Syncable;

    protected static function booted(): void
    {
        static::addGlobalScope('active_prosthesis', static function (Builder $builder): void {
            $builder->whereHas('prosthesis');
        });
    }

    /**
     * @return BelongsTo<Prosthesis, $this>
     */
    public function prosthesis(): BelongsTo
    {
        return $this->belongsTo(Prosthesis::class);
    }

    /**
     * @return BelongsTo<Component, $this>
     */
    public function component(): BelongsTo
    {
        return $this->belongsTo(Component::class);
    }

    /**
     * @return HasMany<Attachment, $this>
     */
    public function attachments(): HasMany
    {
        return $this->hasMany(Attachment::class);
    }

    /** @param Builder<Incident> $query */
    public function scopeVisibleTo(Builder $query, User $actor, User $patient): void
    {
        $query->whereHas(
            'prosthesis',
            /** @param Builder<Prosthesis> $q */
            fn (Builder $q) => $q->where('user_id', $patient->getKey()),
        );

        if ($actor->is($patient)) {
            return;
        }

        // Selections are independent of prostheses: only the incidents named in the grant.
        $selected = $actor->receivedShareFrom($patient)?->permissions->incidents ?? [];

        $query->whereKey($selected);
    }

    /** @param Builder<Incident> $query */
    public function scopeOccurredFrom(Builder $query, string $date): void
    {
        $query->where('occurred_at', '>=', Carbon::createFromFormat('Y-m-d', $date, 'UTC')->startOfDay());
    }

    /** @param Builder<Incident> $query */
    public function scopeOccurredTo(Builder $query, string $date): void
    {
        $query->where('occurred_at', '<=', Carbon::createFromFormat('Y-m-d', $date, 'UTC')->endOfDay());
    }

    /**
     * The type is encrypted, so SQL cannot compare it: the incidents matched so far
     * are decrypted and compared here. Apply this after the scopes that narrow the query.
     *
     * @param  Builder<Incident>  $query
     */
    public function scopeOfType(Builder $query, string $type): void
    {
        $matching = $query->clone()
            ->pluck('type', 'id')
            ->filter(fn (string $candidate): bool => $candidate === $type)
            ->keys();

        $query->whereKey($matching);
    }

    /**
     * @return array{
     *     type: 'encrypted',
     *     activity: 'encrypted',
     *     intensity: 'App\\Casts\\AsEncryptedInteger',
     *     description: 'encrypted',
     *     pain_point: 'App\\Casts\\AsPainPoint',
     *     occurred_at: 'datetime',
     * }
     */
    protected function casts(): array
    {
        return [
            'type' => 'encrypted',
            'activity' => 'encrypted',
            'intensity' => AsEncryptedInteger::class,
            'description' => 'encrypted',
            'pain_point' => AsPainPoint::class,
            'occurred_at' => 'datetime',
        ];
    }
}
