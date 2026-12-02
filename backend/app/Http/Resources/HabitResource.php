<?php

namespace App\Http\Resources;

use App\Domain\Habits\HabitViews;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** Contract: docs/api/openapi.yaml → Habit. Day fields use the `habit_date` request attribute, else today. */
final class HabitResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $views = app(HabitViews::class);

        return $views->present($request->user(), $this->resource, $views->one($request->user(), $this->resource), $request->attributes->get('habit_date'));
    }
}
