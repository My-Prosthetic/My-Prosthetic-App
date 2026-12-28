<?php

namespace App\Http\Resources;

use App\Models\OfflinePatientRecommendation;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin OfflinePatientRecommendation */
class OfflineRecommendationResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'content' => $this->content,
            'author' => $this->author === null ? null : SpecialistResource::make($this->author),
            'created_at' => $this->created_at?->toISOString(),
        ];
    }
}
