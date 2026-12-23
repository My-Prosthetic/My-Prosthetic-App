<?php

namespace App\Http\Resources;

use App\Models\Measurement;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin Measurement
 */
class MeasurementResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'side' => $this->side->value,
            'limb_type' => $this->limb_type->value,
            'measured_at' => $this->measured_at->toISOString(),
            'levels' => MeasurementLevelResource::collection($this->whenLoaded('levels')),
            'created_at' => $this->created_at?->toISOString(),
            'updated_at' => $this->updated_at?->toISOString(),
        ];
    }
}
