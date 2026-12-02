<?php

namespace App\Http\Controllers\Api\V1\Goals;

use App\Domain\Goals\Actions\ManageGoals;
use App\Domain\Goals\Models\Goal;
use App\Domain\Goals\Models\GoalLink;
use App\Domain\Goals\Models\GoalMilestone;
use App\Domain\Shared\Errors\ApiException;
use App\Http\Controllers\Controller;
use App\Http\Requests\Goals\GoalRequest;
use App\Http\Resources\GoalResource;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Gate;

/** FR-GOAL-001..004 / US-060..062. Rules: docs/architecture/08-planning-rules.md §3. */
final class GoalController extends Controller
{
    public function __construct(private readonly ManageGoals $goals) {}

    /** Goals with one status (default active). Member-curated: not paginated, at most 200. */
    public function index(Request $request): JsonResponse
    {
        $data = $request->validate(['status' => ['nullable', 'in:active,completed,abandoned,archived']]);
        $status = $data['status'] ?? 'active';
        $goals = Goal::query()->where('status', $status)
            ->when($status === 'completed', fn ($q) => $q->orderByDesc('completed_at'), fn ($q) => $q->orderByRaw('target_date NULLS LAST')->orderBy('created_at'))
            ->orderBy('id')->limit(200)->get();
        $request->attributes->set('goal_detail', false);

        return new JsonResponse(['data' => GoalResource::collection($goals)->resolve($request)]);
    }

    public function store(GoalRequest $request): JsonResponse
    {
        return (new GoalResource($this->goals->create($request->validated())))->response()->setStatusCode(201);
    }

    public function show(string $id): GoalResource
    {
        return new GoalResource($this->goal($id, 'view'));
    }

    /** Numeric goals must keep a target and unit; `current_value` is the member's latest progress. */
    public function update(GoalRequest $request, string $id): GoalResource
    {
        $goal = $this->goal($id, 'update');
        $data = $request->validated();
        if ($goal->progress_method === 'numeric') {
            foreach (['target_value' => 'Set a target greater than 0, like 10.', 'unit' => 'Add a unit, like km or books.'] as $field => $message) {
                if (! isset($data[$field])) {
                    throw ApiException::field('validation_failed', $field, $message);
                }
            }
        }

        return new GoalResource($this->goals->update($goal, $data, (int) $data['version']));
    }

    /** US-062: complete, abandon, archive, or make active again. */
    public function status(Request $request, string $id): GoalResource
    {
        $data = $request->validate(['status' => ['required', 'in:active,completed,abandoned,archived']]);

        return new GoalResource($this->goals->setStatus($this->goal($id, 'update'), $data['status']));
    }

    /** Linked habits and tasks are kept; only the links go (FR-GOAL-004). */
    public function destroy(string $id): Response
    {
        $this->goals->delete($this->goal($id, 'delete'));

        return response()->noContent();
    }

    public function addMilestone(Request $request, string $id): JsonResponse
    {
        $data = $request->validate(['title' => ['required', 'string', 'max:120', 'regex:/\S/']], ['title.*' => 'Milestones need a title of up to 120 characters.']);
        $goal = $this->goal($id, 'update');
        $this->goals->addMilestone($goal, $data['title']);

        return (new GoalResource($goal))->response()->setStatusCode(201);
    }

    public function reorderMilestones(Request $request, string $id): GoalResource
    {
        $data = $request->validate(['milestone_ids' => ['required', 'array', 'min:1', 'max:50'], 'milestone_ids.*' => ['uuid']]);
        $goal = $this->goal($id, 'update');
        $this->goals->reorderMilestones($goal, $data['milestone_ids']);

        return new GoalResource($goal);
    }

    public function updateMilestone(Request $request, string $id): GoalResource
    {
        $data = $request->validate(
            ['title' => ['required', 'string', 'max:120', 'regex:/\S/'], 'version' => ['required', 'integer', 'min:1']],
            ['title.*' => 'Milestones need a title of up to 120 characters.'],
        );
        $m = $this->milestone($id);
        $this->goals->renameMilestone($m, $data['title'], (int) $data['version']);

        return new GoalResource(Goal::query()->findOrFail($m->goal_id));
    }

    public function checkMilestone(string $id): GoalResource
    {
        $m = $this->milestone($id);
        $this->goals->checkMilestone($m, true);

        return new GoalResource(Goal::query()->findOrFail($m->goal_id));
    }

    public function uncheckMilestone(string $id): GoalResource
    {
        $m = $this->milestone($id);
        $this->goals->checkMilestone($m, false);

        return new GoalResource(Goal::query()->findOrFail($m->goal_id));
    }

    public function deleteMilestone(string $id): GoalResource
    {
        $m = $this->milestone($id);
        $this->goals->deleteMilestone($m);

        return new GoalResource(Goal::query()->findOrFail($m->goal_id));
    }

    /** FR-GOAL-003. Send exactly one of habit_id or task_id. */
    public function link(Request $request, string $id): JsonResponse
    {
        $data = $request->validate([
            'habit_id' => ['nullable', 'uuid', 'required_without:task_id', 'prohibits:task_id'],
            'task_id' => ['nullable', 'uuid', 'required_without:habit_id'],
        ], ['habit_id.required_without' => 'Choose a habit or a task to link.', 'task_id.required_without' => 'Choose a habit or a task to link.']);
        $goal = $this->goal($id, 'update');
        $this->goals->link($goal, $data['habit_id'] ?? null, $data['task_id'] ?? null);

        return (new GoalResource($goal))->response()->setStatusCode(201);
    }

    public function unlink(string $id): GoalResource
    {
        $link = GoalLink::query()->findOrFail($id);
        Gate::authorize('delete', $link);
        $link->delete();

        return new GoalResource(Goal::query()->findOrFail($link->goal_id));
    }

    private function goal(string $id, string $ability): Goal
    {
        $goal = Goal::query()->findOrFail($id);
        Gate::authorize($ability, $goal);
        request()->attributes->set('version_conflict_resource', GoalResource::class);

        return $goal;
    }

    private function milestone(string $id): GoalMilestone
    {
        $m = GoalMilestone::query()->findOrFail($id);
        Gate::authorize('update', $m);

        return $m;
    }
}
