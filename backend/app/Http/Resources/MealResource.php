<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** Contract: docs/api/openapi.yaml → Meal. */
final class MealResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'meal_type' => $this->meal_type,
            'eaten_at' => $this->eaten_at->toIso8601ZuluString(),
            'local_date' => $this->local_date->toDateString(),
            'description' => $this->description,
            'version' => $this->version,
        ];
    }
}
