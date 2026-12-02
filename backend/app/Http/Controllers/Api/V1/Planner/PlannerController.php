<?php

namespace App\Http\Controllers\Api\V1\Planner;

use App\Domain\Planner\Actions\ManageEvents;
use App\Domain\Planner\Actions\ManageRoutineBlocks;
use App\Domain\Planner\Models\Event;
use App\Domain\Planner\Models\RoutineBlock;
use App\Domain\Planner\PlannerViews;
use App\Domain\Shared\Errors\ApiException;
use App\Domain\Shared\Time\LocalDate;
use App\Http\Controllers\Controller;
use App\Http\Requests\Planner\EventRequest;
use App\Http\Requests\Planner\RoutineBlockRequest;
use App\Http\Resources\EventResource;
use App\Http\Resources\RoutineBlockResource;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Gate;

/** FR-PLAN-002..004 / US-071..073: daily planner, calendar, routine blocks and events. */
final class PlannerController extends Controller
{
    public function __construct(
        private readonly PlannerViews $views,
        private readonly ManageRoutineBlocks $blocks,
        private readonly ManageEvents $events,
    ) {}

    public function day(Request $request): JsonResponse
    {
        $data = $request->validate(['date' => ['nullable', 'date_format:Y-m-d']]);

        return new JsonResponse(['data' => $this->views->day($request->user(), $data['date'] ?? LocalDate::today($request->user()->time_zone))]);
    }

    /** Up to 42 days (a 6-week month grid). */
    public function calendar(Request $request): JsonResponse
    {
        $data = $request->validate(['from' => ['required', 'date_format:Y-m-d'], 'to' => ['required', 'date_format:Y-m-d', 'after_or_equal:from']]);
        if (CarbonImmutable::parse($data['from'])->diffInDays(CarbonImmutable::parse($data['to'])) > 41) {
            throw ApiException::field('validation_failed', 'to', 'Ask for 42 days or fewer.');
        }

        return new JsonResponse(['data' => $this->views->calendar($request->user(), $data['from'], $data['to'])]);
    }

    /** Active routine blocks (or archived with `archived=1`). Member-curated: not paginated, at most 100. */
    public function blocks(Request $request): JsonResponse
    {
        $archived = $request->boolean('archived');
        $blocks = RoutineBlock::query()->when($archived, fn ($q) => $q->whereNotNull('archived_at'), fn ($q) => $q->whereNull('archived_at'))
            ->orderBy('start_time')->orderBy('id')->limit(100)->get();

        return new JsonResponse(['data' => RoutineBlockResource::collection($blocks)->resolve($request)]);
    }

    public function storeBlock(RoutineBlockRequest $request): JsonResponse
    {
        return (new RoutineBlockResource($this->blocks->create($request->validated())))->response()->setStatusCode(201);
    }

    public function updateBlock(RoutineBlockRequest $request, string $id): RoutineBlockResource
    {
        return new RoutineBlockResource($this->blocks->update($request->user(), $this->block($id, 'update'), $request->validated(), (int) $request->integer('version')));
    }

    public function archiveBlock(Request $request, string $id): RoutineBlockResource
    {
        return new RoutineBlockResource($this->blocks->archive($request->user(), $this->block($id, 'update'), true));
    }

    public function restoreBlock(Request $request, string $id): RoutineBlockResource
    {
        return new RoutineBlockResource($this->blocks->archive($request->user(), $this->block($id, 'update'), false));
    }

    /** FR-NOT-002: a reminder at the block's start time on its days. */
    public function blockReminder(Request $request, string $id): RoutineBlockResource
    {
        $data = $request->validate(['enabled' => ['required', 'boolean']]);
        $block = $this->block($id, 'update');
        $this->blocks->setReminder($request->user(), $block, (bool) $data['enabled']);

        return new RoutineBlockResource($block);
    }

    public function destroyBlock(string $id): Response
    {
        $this->blocks->delete($this->block($id, 'delete'));

        return response()->noContent();
    }

    public function storeEvent(EventRequest $request): JsonResponse
    {
        $data = $request->validated();
        $this->assertUntil($data);

        return (new EventResource($this->events->create($request->user(), $data)))->response()->setStatusCode(201);
    }

    public function showEvent(string $id): EventResource
    {
        return new EventResource($this->event($id, 'view'));
    }

    /** `scope`: all (default), this, or following (with `occurrence_date`). Returns the series that now holds the change. */
    public function updateEvent(EventRequest $request, string $id): JsonResponse
    {
        $data = $request->validated();
        $this->assertUntil($data);
        $event = $this->events->update($request->user(), $this->event($id, 'update'), $data, (int) $data['version'], $data['scope'] ?? 'all', $data['occurrence_date'] ?? null);

        // A "following" split creates a new series; this is still an update, so 200.
        return (new EventResource($event))->response()->setStatusCode(200);
    }

    public function destroyEvent(Request $request, string $id): Response
    {
        $data = $request->validate([
            'scope' => ['sometimes', 'in:all,this,following'],
            'occurrence_date' => ['required_if:scope,this,following', 'nullable', 'date_format:Y-m-d'],
        ]);
        $this->events->delete($this->event($id, 'delete'), $data['scope'] ?? 'all', $data['occurrence_date'] ?? null);

        return response()->noContent();
    }

    /** @param array<string, mixed> $data */
    private function assertUntil(array $data): void
    {
        if (empty($data['recurrence_until'])) {
            return;
        }
        $first = ($data['is_all_day'] ?? false) ? $data['start_date'] : LocalDate::of(CarbonImmutable::parse($data['starts_at']), request()->user()->time_zone);
        if ($data['recurrence_until'] < $first) {
            throw ApiException::field('validation_failed', 'recurrence_until', 'The repeat end must be on or after the first day.');
        }
    }

    private function block(string $id, string $ability): RoutineBlock
    {
        $block = RoutineBlock::query()->findOrFail($id);
        Gate::authorize($ability, $block);
        request()->attributes->set('version_conflict_resource', RoutineBlockResource::class);

        return $block;
    }

    private function event(string $id, string $ability): Event
    {
        $event = Event::query()->findOrFail($id);
        Gate::authorize($ability, $event);
        request()->attributes->set('version_conflict_resource', EventResource::class);

        return $event;
    }
}
