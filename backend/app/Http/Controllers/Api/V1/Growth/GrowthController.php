<?php

namespace App\Http\Controllers\Api\V1\Growth;

use App\Domain\PersonalDevelopment\Actions\ManageGrowth;
use App\Domain\PersonalDevelopment\Models\LearningSession;
use App\Domain\PersonalDevelopment\Models\Skill;
use App\Domain\Shared\Models\OwnedModel;
use App\Http\Controllers\Controller;
use App\Http\Requests\Growth\GrowthRequest;
use App\Http\Resources\GrowthItemResource;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Gate;

/** Growth: skills, courses, library (FR-DEV-001..003) and learning sessions. `kind` is a fixed route segment. */
final class GrowthController extends Controller
{
    public function index(Request $request, string $kind): JsonResponse
    {
        $class = ManageGrowth::MODELS[$kind] ?? abort(404);
        $query = $class::query()->orderByDesc('updated_at')->orderByDesc('id')->limit(200);
        if ($kind === 'skills') {
            $query->when($request->boolean('archived'), fn ($q) => $q->whereNotNull('archived_at'), fn ($q) => $q->whereNull('archived_at'));
        }
        $items = $query->get();
        $minutes = $this->minutes($kind, $items->pluck('id')->all());

        return new JsonResponse(['data' => $items->map(fn ($m) => $this->present($m, $minutes))->values()]);
    }

    public function store(GrowthRequest $request, string $kind, ManageGrowth $growth): JsonResponse
    {
        $model = $growth->save($kind, null, $request->validated());

        return new JsonResponse(['data' => $this->present($model->refresh(), [])], 201);
    }

    public function update(GrowthRequest $request, string $kind, string $id, ManageGrowth $growth): JsonResponse
    {
        $record = $this->find($kind, $id);
        Gate::authorize('update', $record);
        $model = $growth->save($kind, $record, $request->validated());

        return new JsonResponse(['data' => $this->present($model, $this->minutes($kind, [$model->id]))]);
    }

    public function archiveSkill(string $id, ManageGrowth $growth): JsonResponse
    {
        return $this->setArchived($id, true, $growth);
    }

    public function restoreSkill(string $id, ManageGrowth $growth): JsonResponse
    {
        return $this->setArchived($id, false, $growth);
    }

    private function setArchived(string $id, bool $archived, ManageGrowth $growth): JsonResponse
    {
        $skill = Skill::query()->findOrFail($id);
        Gate::authorize('update', $skill);

        return new JsonResponse(['data' => $this->present($growth->archiveSkill($skill, $archived), $this->minutes('skills', [$id]))]);
    }

    public function destroy(string $kind, string $id): Response
    {
        $record = $this->find($kind, $id);
        Gate::authorize('delete', $record);
        $record->delete();

        return response()->noContent();
    }

    public function sessions(Request $request): JsonResponse
    {
        $f = $request->validate(['skill_id' => ['nullable', 'uuid'], 'course_id' => ['nullable', 'uuid'], 'library_item_id' => ['nullable', 'uuid']]);
        $list = LearningSession::query()
            ->when($f['skill_id'] ?? null, fn ($q, $v) => $q->where('skill_id', $v))
            ->when($f['course_id'] ?? null, fn ($q, $v) => $q->where('course_id', $v))
            ->when($f['library_item_id'] ?? null, fn ($q, $v) => $q->where('library_item_id', $v))
            ->orderByDesc('local_date')->orderByDesc('id')->limit(100)->get();

        return new JsonResponse(['data' => $list->map(fn ($s) => $this->session($s))->values()]);
    }

    public function storeSession(GrowthRequest $request, ManageGrowth $growth): JsonResponse
    {
        return new JsonResponse(['data' => $this->session($growth->logSession($request->user(), $request->validated()))], 201);
    }

    public function destroySession(string $id): Response
    {
        $session = LearningSession::query()->findOrFail($id);
        Gate::authorize('delete', $session);
        $session->delete();

        return response()->noContent();
    }

    private function find(string $kind, string $id): OwnedModel
    {
        $class = ManageGrowth::MODELS[$kind] ?? abort(404);

        return $class::query()->findOrFail($id);
    }

    /** @param list<string> $ids @return array<string, array{minutes: int, last: ?string}> */
    private function minutes(string $kind, array $ids): array
    {
        $column = ['skills' => 'skill_id', 'courses' => 'course_id', 'library-items' => 'library_item_id'][$kind];

        return LearningSession::query()->whereIn($column, $ids)
            ->selectRaw("{$column} as target, sum(duration_minutes) as minutes, max(local_date) as last")->groupBy($column)
            ->toBase()->get()->mapWithKeys(fn ($r) => [$r->target => ['minutes' => (int) $r->minutes, 'last' => $r->last]])->all();
    }

    /** @param array<string, array{minutes: int, last: ?string}> $minutes @return array<string, mixed> */
    private function present(OwnedModel $m, array $minutes): array
    {
        return GrowthItemResource::fields($m, $minutes[$m->id] ?? null);
    }

    /** @return array<string, mixed> */
    private function session(LearningSession $s): array
    {
        return [
            'id' => $s->id, 'skill_id' => $s->skill_id, 'course_id' => $s->course_id, 'library_item_id' => $s->library_item_id,
            'local_date' => $s->local_date->toDateString(), 'duration_minutes' => $s->duration_minutes, 'note' => $s->note,
            'created_at' => $s->created_at->toIso8601ZuluString(), 'version' => $s->version,
        ];
    }
}
