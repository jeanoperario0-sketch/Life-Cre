<?php

namespace App\Http\Controllers\Api\V1\Planner;

use App\Domain\Planner\Actions\ManageTasks;
use App\Domain\Planner\Models\Task;
use App\Http\Controllers\Controller;
use App\Http\Requests\Planner\TaskRequest;
use App\Http\Resources\TaskResource;
use App\Http\Support\CursorPage;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Gate;

/** FR-PLAN-001, 005 / US-070. Rules: docs/architecture/08-planning-rules.md §2. */
final class TaskController extends Controller
{
    public function __construct(private readonly ManageTasks $tasks) {}

    /**
     * Cursor-paginated lists. `view=upcoming` (default): open tasks with a due date, soonest first, optionally
     * within `from`..`to`. `view=undated`: open tasks with no date, newest first. `view=done`: newest finished first.
     */
    public function index(Request $request): JsonResponse
    {
        $data = $request->validate([
            'view' => ['nullable', 'in:upcoming,undated,done'],
            'from' => ['nullable', 'date_format:Y-m-d'],
            'to' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:from'],
        ]);
        $query = Task::query();
        match ($data['view'] ?? 'upcoming') {
            'upcoming' => $query->where('status', 'open')->whereNotNull('due_date')
                ->when($data['from'] ?? null, fn ($q, $from) => $q->where('due_date', '>=', $from))
                ->when($data['to'] ?? null, fn ($q, $to) => $q->where('due_date', '<=', $to))
                ->orderBy('due_date')->orderBy('id'),
            'undated' => $query->where('status', 'open')->whereNull('due_date')->orderByDesc('id'),
            'done' => $query->where('status', 'done')->orderByDesc('completed_at')->orderByDesc('id'),
        };

        return CursorPage::respond($query, TaskResource::class, $request);
    }

    public function store(TaskRequest $request): JsonResponse
    {
        return (new TaskResource($this->tasks->create($request->user(), $request->validated())))->response()->setStatusCode(201);
    }

    public function show(string $id): TaskResource
    {
        return new TaskResource($this->task($id, 'view'));
    }

    public function update(TaskRequest $request, string $id): TaskResource
    {
        $task = $this->task($id, 'update');

        return new TaskResource($this->tasks->update($request->user(), $task, $request->validated(), (int) $request->integer('version')));
    }

    /** Idempotent. For a repeating task, `meta.next_task` is the new open occurrence. */
    public function complete(Request $request, string $id): JsonResponse
    {
        ['task' => $task, 'next' => $next] = $this->tasks->complete($request->user(), $this->task($id, 'update'));

        return new JsonResponse([
            'data' => (new TaskResource($task))->resolve($request),
            'meta' => ['next_task' => $next ? (new TaskResource($next))->resolve($request) : null],
        ]);
    }

    public function reopen(Request $request, string $id): TaskResource
    {
        return new TaskResource($this->tasks->reopen($request->user(), $this->task($id, 'update')));
    }

    public function destroy(string $id): Response
    {
        $this->tasks->delete($this->task($id, 'delete'));

        return response()->noContent();
    }

    private function task(string $id, string $ability): Task
    {
        $task = Task::query()->findOrFail($id);
        Gate::authorize($ability, $task);
        request()->attributes->set('version_conflict_resource', TaskResource::class);

        return $task;
    }
}
