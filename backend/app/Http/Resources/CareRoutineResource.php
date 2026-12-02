<?php

namespace App\Http\Resources;

use App\Domain\PhysicalCare\Actions\ManageCareRoutines;
use App\Domain\PhysicalCare\Models\CareRoutineStep;
use App\Domain\Shared\Time\LocalDate;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Contract: docs/api/openapi.yaml → CareRoutine. Shows the routine on one local date
 * (the `routine_date` request attribute, else the member's today) with its computed completion.
 */
final class CareRoutineResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $tz = $request->user()->time_zone;
        $date = $request->attributes->get('routine_date') ?? LocalDate::today($tz);
        $routines = app(ManageCareRoutines::class);
        $day = $routines->day($this->resource, $date, $tz);

        return [
            'id' => $this->id,
            'name' => $this->name,
            'time_of_day' => $this->time_of_day,
            'weekdays' => $this->isoDays(),
            'version' => $this->version,
            'date' => $date,
            'scheduled' => $this->scheduledOn($date),
            'reminder_times' => $routines->reminderTimes($this->resource),
            'steps' => $day['steps']->map(fn (CareRoutineStep $s) => [
                'id' => $s->id,
                'name' => $s->name,
                'position' => $s->position,
                'version' => $s->version,
                'checked' => in_array($s->id, $day['checked'], true),
            ])->all(),
            'completion' => ['checked' => $day['checked_count'], 'total' => $day['total'], 'percent' => $day['percent']],
        ];
    }
}
