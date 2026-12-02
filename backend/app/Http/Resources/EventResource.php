<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** Contract: docs/api/openapi.yaml → Event (the series definition; occurrences come from /calendar and /planner/day). */
final class EventResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $e = $this->resource;

        return [
            'id' => $e->id,
            'title' => $e->title,
            'is_all_day' => $e->is_all_day,
            'starts_at' => $e->starts_at?->toIso8601ZuluString(),
            'ends_at' => $e->ends_at?->toIso8601ZuluString(),
            'start_date' => $e->start_date?->toDateString(),
            'end_date' => $e->end_date?->toDateString(),
            'time_zone' => $e->time_zone,
            'recurrence' => $e->recurrence,
            'recurrence_until' => $e->recurrence_until?->toDateString(),
            'previous_event_id' => $e->previous_event_id,
            'version' => $e->version,
        ];
    }
}
