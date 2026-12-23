<?php

namespace App\Http\Resources;

use App\Models\Incident;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin Incident
 */
class IncidentResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'prosthesis_id' => $this->prosthesis_id,
            'component_id' => $this->component_id,
            'type' => $this->type,
            'activity' => $this->activity,
            'intensity' => $this->intensity,
            'description' => $this->description,
            'pain_point' => $this->pain_point?->toArray(),
            'occurred_at' => $this->occurred_at->toISOString(),
            'created_at' => $this->created_at?->toISOString(),
            'updated_at' => $this->updated_at?->toISOString(),
        ];
    }
}
