<?php

namespace App\Http\Resources;

use App\Models\MedicalProfile;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin MedicalProfile */
class MedicalProfileResource extends JsonResource
{
    /** @return array<string, mixed> */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'k_level' => $this->k_level?->value,
            'updated_at' => $this->updated_at?->toIso8601String(),
            'conditions' => ConditionResource::collection($this->whenLoaded('conditions')),
            'medications' => MedicationResource::collection($this->whenLoaded('medications')),
        ];
    }
}
