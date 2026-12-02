<?php

namespace App\Http\Resources;

use App\Domain\Planner\Actions\ManageTasks;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** Contract: docs/api/openapi.yaml → Task. */
final class TaskResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $task = $this->resource;

        return [
            'id' => $task->id,
            'title' => $task->title,
            'notes' => $task->notes,
            'due_date' => $task->due_date?->toDateString(),
            'due_time' => $task->dueTime(),
            'priority' => $task->priority,
            'status' => $task->status,
            'completed_at' => $task->completed_at?->toIso8601ZuluString(),
            'recurrence' => $task->recurrence,
            'reminder' => app(ManageTasks::class)->hasReminder($task),
            'version' => $task->version,
        ];
    }
}
