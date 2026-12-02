<?php

namespace App\Http\Controllers\Api\V1\Habits;

use App\Domain\Habits\Actions\ManageHabits;
use App\Domain\Habits\HabitStats;
use App\Domain\Habits\HabitViews;
use App\Domain\Habits\Models\Habit;
use App\Domain\Habits\Models\HabitCompletion;
use App\Domain\Shared\Time\LocalDate;
use App\Http\Controllers\Controller;
use App\Http\Requests\Habits\HabitRequest;
use App\Http\Resources\HabitResource;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Gate;

/** FR-HAB-001..006, ADR-0018. Rules: docs/architecture/08-planning-rules.md §1. */
final class HabitController extends Controller
{
    public function __construct(private readonly ManageHabits $habits) {}

    /** Active habits (or archived with `archived=1`) with the day status for `date` (default today). Member-curated: not paginated. */
    public function index(Request $request): JsonResponse
    {
        $data = $request->validate(['date' => ['nullable', 'date_format:Y-m-d'], 'archived' => ['nullable', 'boolean']]);
        $request->attributes->set('habit_date', LocalDate::forLog($data['date'] ?? null, $request->user()->time_zone, 'date'));
        $query = Habit::query();
        $request->boolean('archived') ? $query->whereNotNull('archived_at')->orderByDesc('archived_at') : $query->whereNull('archived_at')->orderBy('position');
        $habits = $query->orderBy('id')->limit(200)->get();

        // One batch for stats and reminder times (Phase 13: was several queries per habit).
        return new JsonResponse(['data' => app(HabitViews::class)->presentMany($request->user(), $habits, $request->attributes->get('habit_date'))]);
    }

    public function show(string $id): HabitResource
    {
        return new HabitResource($this->habit($id, 'view'));
    }

    public function store(HabitRequest $request): JsonResponse
    {
        return (new HabitResource($this->habits->create($request->user(), $request->validated())))->response()->setStatusCode(201);
    }

    public function update(HabitRequest $request, string $id): HabitResource
    {
        return new HabitResource($this->habits->update($this->habit($id, 'update'), $request->validated(), (int) $request->integer('version')));
    }

    /** FR-HAB-004: the new schedule applies from today; past days keep the schedule they had. */
    public function schedule(Request $request, string $id): HabitResource
    {
        $data = $request->validate(HabitRequest::scheduleRules(), HabitRequest::scheduleMessages());
        $habit = $this->habit($id, 'update');
        $this->habits->changeSchedule($request->user(), $habit, $data);

        return new HabitResource($habit);
    }

    public function archive(Request $request, string $id): HabitResource
    {
        $habit = $this->habit($id, 'update');
        $this->habits->archive($request->user(), $habit);

        return new HabitResource($habit->refresh());
    }

    public function restore(Request $request, string $id): HabitResource
    {
        $habit = $this->habit($id, 'update');
        $this->habits->restore($request->user(), $habit);

        return new HabitResource($habit->refresh());
    }

    /** Permanent: the habit and all of its history. */
    public function destroy(string $id): Response
    {
        $this->habits->delete($this->habit($id, 'delete'));

        return response()->noContent();
    }

    /** FR-HAB-006. */
    public function reorder(Request $request): Response
    {
        $data = $request->validate(['habit_ids' => ['required', 'array', 'min:1', 'max:200'], 'habit_ids.*' => ['uuid']]);
        $this->habits->reorder($data['habit_ids']);

        return response()->noContent();
    }

    /** FR-NOT-002. Replaces the habit's reminder times; an empty list turns reminders off. */
    public function reminders(Request $request, string $id): HabitResource
    {
        $data = $request->validate([
            'times' => ['present', 'array', 'max:5'],
            'times.*' => ['date_format:H:i', 'distinct'],
        ], ['times.max' => 'Set up to 5 reminder times.', 'times.*.date_format' => 'Use a time like 07:30.', 'times.*.distinct' => 'Each reminder time can be used once.']);
        $habit = $this->habit($id, 'update');
        $this->habits->setReminders($request->user(), $habit, $data['times']);

        return new HabitResource($habit);
    }

    /** FR-HAB-002: sets the day's count. Repeating the same request changes nothing. */
    public function complete(Request $request, string $id, string $date): HabitResource
    {
        $data = $request->validate(['count' => ['nullable', 'integer', 'between:1,99']], ['count.between' => 'Use a count from 1 to 99.']);
        $habit = $this->habit($id, 'update');
        $request->attributes->set('habit_date', $this->habits->complete($request->user(), $habit, $date, isset($data['count']) ? (int) $data['count'] : null));

        return new HabitResource($habit);
    }

    public function uncomplete(Request $request, string $id, string $date): HabitResource
    {
        $habit = $this->habit($id, 'update');
        $request->attributes->set('habit_date', $this->habits->uncomplete($request->user(), $habit, $date));

        return new HabitResource($habit);
    }

    /** ADR-0018: neutral skip. */
    public function skip(Request $request, string $id, string $date): HabitResource
    {
        $habit = $this->habit($id, 'update');
        $request->attributes->set('habit_date', $this->habits->skip($request->user(), $habit, $date));

        return new HabitResource($habit);
    }

    public function unskip(Request $request, string $id, string $date): HabitResource
    {
        $habit = $this->habit($id, 'update');
        $request->attributes->set('habit_date', $this->habits->unskip($request->user(), $habit, $date));

        return new HabitResource($habit);
    }

    /** Day-by-day history for the habit detail screen (FR-HAB-003): up to 92 days ending on `to`. */
    public function history(Request $request, string $id): JsonResponse
    {
        $data = $request->validate([
            'to' => ['nullable', 'date_format:Y-m-d'],
            'days' => ['nullable', 'integer', 'between:7,92'],
        ]);
        $habit = $this->habit($id, 'view');
        $views = app(HabitViews::class);
        $stats = $views->one($request->user(), $habit);
        $to = $data['to'] ?? LocalDate::today($request->user()->time_zone);
        $counts = HabitCompletion::query()->where('habit_id', $habit->id)
            ->whereBetween('local_date', [HabitStats::addDays($to, -((int) ($data['days'] ?? 28)) + 1), $to])
            ->pluck('count', 'local_date');
        $days = [];
        for ($i = ((int) ($data['days'] ?? 28)) - 1; $i >= 0; $i--) {
            $d = HabitStats::addDays($to, -$i);
            $days[] = ['date' => $d, 'status' => $stats->status($d), 'count' => (int) ($counts[$d] ?? 0)];
        }

        return new JsonResponse(['data' => $days]);
    }

    private function habit(string $id, string $ability): Habit
    {
        $habit = Habit::query()->findOrFail($id);
        Gate::authorize($ability, $habit);
        request()->attributes->set('version_conflict_resource', HabitResource::class);

        return $habit;
    }
}
