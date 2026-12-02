<?php

namespace App\Http\Resources;

use App\Domain\Goals\GoalViews;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** Contract: docs/api/openapi.yaml → Goal. Lists omit milestones and links (null); single-goal responses include them. */
final class GoalResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return app(GoalViews::class)->present($request->user(), $this->resource, (bool) $request->attributes->get('goal_detail', true));
    }
}
