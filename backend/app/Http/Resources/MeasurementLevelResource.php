<?php

namespace App\Http\Resources;

use App\Models\MeasurementLevel;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin MeasurementLevel
 */
class MeasurementLevelResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'level' => $this->level,
            'distance_cm' => $this->distance_cm,
            'circumference_cm' => $this->circumference_cm,
        ];
    }
}
