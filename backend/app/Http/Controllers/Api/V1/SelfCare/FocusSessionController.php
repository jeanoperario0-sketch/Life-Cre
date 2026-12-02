<?php

namespace App\Http\Controllers\Api\V1\SelfCare;

use App\Domain\MentalCare\Actions\FocusTimer;
use App\Domain\MentalCare\Models\FocusSession;
use App\Http\Controllers\Controller;
use App\Http\Resources\FocusSessionResource;
use App\Http\Support\CursorPage;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Gate;

/** FR-MEN-001 / US-030. */
final class FocusSessionController extends Controller
{
    public function __construct(private readonly FocusTimer $timer) {}

    public function index(Request $request): JsonResponse
    {
        return CursorPage::respond(FocusSession::query()->orderByDesc('started_at')->orderByDesc('id'), FocusSessionResource::class, $request);
    }

    /** The unfinished session, if any; `data: null` when none. */
    public function current(): JsonResponse
    {
        $session = FocusSession::query()->whereNull('ended_at')->first();

        return new JsonResponse(['data' => $session ? (new FocusSessionResource($session))->resolve() : null]);
    }

    public function start(Request $request): JsonResponse
    {
        $data = $request->validate([
            'label' => ['nullable', 'string', 'max:80'],
            'planned_minutes' => ['nullable', 'integer', 'between:1,480'],
        ], ['planned_minutes.between' => 'Plan between 1 and 480 minutes, or leave it empty.']);

        return (new FocusSessionResource($this->timer->start($request->user(), $data['label'] ?? null, $data['planned_minutes'] ?? null)))
            ->response()->setStatusCode(201);
    }

    public function pause(string $id): FocusSessionResource
    {
        return new FocusSessionResource($this->timer->pause($this->find($id, 'update')));
    }

    public function resume(string $id): FocusSessionResource
    {
        return new FocusSessionResource($this->timer->resume($this->find($id, 'update')));
    }

    public function stop(string $id): FocusSessionResource
    {
        return new FocusSessionResource($this->timer->stop($this->find($id, 'update')));
    }

    public function destroy(string $id): Response
    {
        $this->find($id, 'delete')->delete();

        return response()->noContent();
    }

    private function find(string $id, string $ability): FocusSession
    {
        $session = FocusSession::query()->findOrFail($id);
        Gate::authorize($ability, $session);
        request()->attributes->set('version_conflict_resource', FocusSessionResource::class);

        return $session;
    }
}
