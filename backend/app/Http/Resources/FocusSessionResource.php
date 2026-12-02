<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** Contract: docs/api/openapi.yaml → FocusSession. `elapsed_seconds` is computed at response time. */
final class FocusSessionResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'label' => $this->label,
            'planned_minutes' => $this->planned_minutes,
            'state' => $this->state(),
            'started_at' => $this->started_at->toIso8601ZuluString(),
            'paused_at' => $this->paused_at?->toIso8601ZuluString(),
            'ended_at' => $this->ended_at?->toIso8601ZuluString(),
            'paused_seconds' => $this->paused_seconds,
            'elapsed_seconds' => $this->elapsedSeconds(),
            'local_date' => $this->local_date->toDateString(),
            'version' => $this->version,
        ];
    }
}
