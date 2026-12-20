<?php

namespace App\Models;

use App\Enums\KLevel;
use App\Models\Concerns\Syncable;
use Database\Factories\MedicalProfileFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/**
 * @property string $id
 * @property string $user_id
 * @property KLevel|null $k_level
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 */
#[Fillable([
    'k_level',
])]
class MedicalProfile extends Model
{
    /** @use HasFactory<MedicalProfileFactory> */
    use HasFactory, HasUuids, Syncable;

    /**
     * @return array{k_level: 'App\\Enums\\KLevel'}
     */
    protected function casts(): array
    {
        return [
            'k_level' => KLevel::class,
        ];
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function patient(): BelongsTo
    {
        return $this->belongsTo(User::class, 'user_id');
    }

    /**
     * @return HasMany<Condition, $this>
     */
    public function conditions(): HasMany
    {
        return $this->hasMany(Condition::class);
    }

    /**
     * @return HasMany<Medication, $this>
     */
    public function medications(): HasMany
    {
        return $this->hasMany(Medication::class);
    }
}
