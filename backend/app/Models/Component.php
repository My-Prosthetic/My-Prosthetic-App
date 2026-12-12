<?php

namespace App\Models;

use App\Enums\ComponentType;
use App\Models\Concerns\Syncable;
use Database\Factories\ComponentFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

#[Fillable([
    'prosthesis_id',
    'type',
    'name',
    'manufacturer',
    'model',
    'serial_number',
    'is_test_socket',
    'installed_at',
    'replacement_at',
    'warranty_until',
    'is_historical',
    'description',
    'remind_exchange_email',
    'remind_exchange_app',
    'remind_exchange_push',
    'remind_warranty_email',
    'remind_warranty_app',
    'remind_warranty_push',
])]
class Component extends Model
{
    /** @use HasFactory<ComponentFactory> */
    use HasFactory, HasUuids, SoftDeletes, Syncable;

    public $incrementing = false;

    protected $keyType = 'string';

    protected static function booted(): void
    {
        static::addGlobalScope('active_prosthesis', static function (Builder $builder): void {
            $builder->whereHas('prosthesis');
        });
    }

    public function prosthesis(): BelongsTo
    {
        return $this->belongsTo(Prosthesis::class);
    }

    /**
     * @return HasMany<Incident, $this>
     */
    public function incidents(): HasMany
    {
        return $this->hasMany(Incident::class);
    }

    /**
     * @return array{
     *     type: 'App\\Enums\\ComponentType',
     *     is_test_socket: 'boolean',
     *     installed_at: 'datetime',
     *     replacement_at: 'datetime',
     *     warranty_until: 'datetime',
     *     is_historical: 'boolean',
     *     description: 'encrypted',
     *     remind_exchange_email: 'boolean',
     *     remind_exchange_app: 'boolean',
     *     remind_exchange_push: 'boolean',
     *     remind_warranty_email: 'boolean',
     *     remind_warranty_app: 'boolean',
     *     remind_warranty_push: 'boolean',
     * }
     */
    protected function casts(): array
    {
        return [
            'type' => ComponentType::class,
            'is_test_socket' => 'boolean',
            'installed_at' => 'datetime',
            'replacement_at' => 'datetime',
            'warranty_until' => 'datetime',
            'is_historical' => 'boolean',
            'description' => 'encrypted',
            'remind_exchange_email' => 'boolean',
            'remind_exchange_app' => 'boolean',
            'remind_exchange_push' => 'boolean',
            'remind_warranty_email' => 'boolean',
            'remind_warranty_app' => 'boolean',
            'remind_warranty_push' => 'boolean',
        ];
    }
}
