<?php

namespace App\Http\Controllers\Api\V1\Finance;

use App\Domain\Finance\Actions\ManageSavings;
use App\Domain\Finance\Models\SavingsContribution;
use App\Domain\Finance\Models\SavingsGoal;
use App\Http\Controllers\Controller;
use App\Http\Requests\Finance\ContributionRequest;
use App\Http\Requests\Finance\SavingsGoalRequest;
use App\Http\Resources\SavingsGoalResource;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Gate;

/** FR-FIN-005 (US-105). */
final class SavingsController extends Controller
{
    public function __construct(private readonly ManageSavings $savings) {}

    public function index(Request $request): JsonResponse
    {
        $archived = $request->boolean('archived');
        $goals = SavingsGoal::query()->when($archived, fn ($q) => $q->whereNotNull('archived_at'), fn ($q) => $q->whereNull('archived_at'))
            ->orderByRaw('target_date NULLS LAST')->orderBy('created_at')->limit(200)->get();
        $this->withTotals($goals->all());

        return new JsonResponse(['data' => SavingsGoalResource::collection($goals)->resolve($request)]);
    }

    public function store(SavingsGoalRequest $request): JsonResponse
    {
        return (new SavingsGoalResource($this->savings->create($request->user(), $request->validated())))->response()->setStatusCode(201);
    }

    public function show(string $id): SavingsGoalResource
    {
        return $this->detail($this->goal($id, 'view'));
    }

    public function update(SavingsGoalRequest $request, string $id): SavingsGoalResource
    {
        return $this->detail($this->savings->update($request->user(), $this->goal($id, 'update'), $request->validated()));
    }

    public function archive(string $id): SavingsGoalResource
    {
        return $this->detail($this->savings->setArchived($this->goal($id, 'update'), true));
    }

    public function restore(string $id): SavingsGoalResource
    {
        return $this->detail($this->savings->setArchived($this->goal($id, 'update'), false));
    }

    public function destroy(string $id): Response
    {
        $this->goal($id, 'delete')->delete();

        return response()->noContent();
    }

    public function contribute(ContributionRequest $request, string $id): JsonResponse
    {
        $goal = $this->goal($id, 'update');
        $this->savings->contribute($request->user(), $goal, $request->validated());

        return $this->detail($goal->refresh())->response()->setStatusCode(201);
    }

    public function destroyContribution(string $id): Response
    {
        $contribution = SavingsContribution::query()->findOrFail($id);
        Gate::authorize('delete', $contribution);
        $contribution->delete();

        return response()->noContent();
    }

    private function goal(string $id, string $ability): SavingsGoal
    {
        $goal = SavingsGoal::query()->findOrFail($id);
        Gate::authorize($ability, $goal);

        return $goal;
    }

    private function detail(SavingsGoal $goal): SavingsGoalResource
    {
        $this->withTotals([$goal]);
        $goal->setAttribute('contribution_list', $goal->contributions()->orderByDesc('local_date')->orderByDesc('id')->limit(200)->get());

        return new SavingsGoalResource($goal);
    }

    /** @param list<SavingsGoal> $goals */
    private function withTotals(array $goals): void
    {
        $totals = $this->savings->totals(array_map(fn ($g) => $g->id, $goals));
        foreach ($goals as $g) {
            $g->setAttribute('saved_minor', $totals[$g->id]['saved'] ?? 0);
            $g->setAttribute('contribution_count', $totals[$g->id]['count'] ?? 0);
        }
    }
}
