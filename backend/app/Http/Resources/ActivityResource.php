<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** Contract: docs/api/openapi.yaml → Activity. */
final class ActivityResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'type_code' => $this->type_code,
            'custom_type_id' => $this->custom_type_id,
            'type_name' => $this->type_code !== null ? ucfirst($this->type_code) : $this->customType?->name,
            'started_at' => $this->started_at->toIso8601ZuluString(),
            'local_date' => $this->local_date->toDateString(),
            'duration_minutes' => $this->duration_minutes,
            'distance_m' => $this->distance_m,
            'intensity' => $this->intensity,
            'note' => $this->note,
            'version' => $this->version,
        ];
    }
}
