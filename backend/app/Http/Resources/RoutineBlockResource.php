<?php

namespace App\Http\Resources;

use App\Domain\Planner\Actions\ManageRoutineBlocks;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** Contract: docs/api/openapi.yaml → RoutineBlock. */
final class RoutineBlockResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $b = $this->resource;

        return [
            'id' => $b->id,
            'name' => $b->name,
            'life_area' => $b->life_area,
            'start_time' => $b->start(),
            'end_time' => $b->end(),
            'weekdays' => $b->isoDays(),
            'crosses_midnight' => $b->crossesMidnight(),
            'reminder' => app(ManageRoutineBlocks::class)->hasReminder($b),
            'archived_at' => $b->archived_at?->toIso8601ZuluString(),
            'version' => $b->version,
        ];
    }
}
