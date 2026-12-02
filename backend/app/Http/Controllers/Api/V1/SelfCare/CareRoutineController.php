<?php

namespace App\Http\Controllers\Api\V1\SelfCare;

use App\Domain\PhysicalCare\Actions\ManageCareRoutines;
use App\Domain\PhysicalCare\Models\CareRoutine;
use App\Domain\PhysicalCare\Models\CareRoutineStep;
use App\Domain\Shared\Time\LocalDate;
use App\Http\Controllers\Controller;
use App\Http\Requests\SelfCare\CareRoutineRequest;
use App\Http\Resources\CareRoutineResource;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Gate;

/** FR-PHY-004 / US-024. */
final class CareRoutineController extends Controller
{
    public function __construct(private readonly ManageCareRoutines $routines) {}

    /** Active routines on one local date (default today). A short, member-curated list: not paginated. */
    public function index(Request $request): JsonResponse
    {
        $data = $request->validate(['date' => ['nullable', 'date_format:Y-m-d']]);
        $request->attributes->set('routine_date', LocalDate::forLog($data['date'] ?? null, $request->user()->time_zone, 'date'));
        $routines = CareRoutine::query()->whereNull('archived_at')->orderBy('position')->orderBy('id')->get();

        return new JsonResponse(['data' => CareRoutineResource::collection($routines)->resolve($request)]);
    }

    public function store(CareRoutineRequest $request): JsonResponse
    {
        return (new CareRoutineResource($this->routines->create($request->validated())))->response()->setStatusCode(201);
    }

    public function update(CareRoutineRequest $request, string $id): CareRoutineResource
    {
        $routine = $this->routine($id, 'update');

        return new CareRoutineResource($this->routines->update($request->user(), $routine, $request->validated(), (int) $request->integer('version')));
    }

    /** Hides the routine and keeps its history. */
    public function archive(Request $request, string $id): Response
    {
        $this->routines->archive($request->user(), $this->routine($id, 'update'));

        return response()->noContent();
    }

    /** Permanent: removes the routine, its steps and all of its check history. */
    public function destroy(string $id): Response
    {
        $this->routines->delete($this->routine($id, 'delete'));

        return response()->noContent();
    }

    /** FR-NOT-002. Replaces the routine's reminder times; an empty list turns reminders off. */
    public function reminders(Request $request, string $id): CareRoutineResource
    {
        $data = $request->validate([
            'times' => ['present', 'array', 'max:5'],
            'times.*' => ['date_format:H:i', 'distinct'],
        ], ['times.max' => 'Set up to 5 reminder times.', 'times.*.date_format' => 'Use a time like 07:30.', 'times.*.distinct' => 'Each reminder time can be used once.']);
        $routine = $this->routine($id, 'update');
        $this->routines->setReminders($request->user(), $routine, $data['times']);

        return new CareRoutineResource($routine);
    }

    public function reorder(Request $request, string $id): CareRoutineResource
    {
        $data = $request->validate([
            'step_ids' => ['required', 'array', 'min:1', 'max:30'],
            'step_ids.*' => ['uuid'],
            'version' => ['required', 'integer', 'min:1'],
        ]);
        $routine = $this->routine($id, 'update');

        return new CareRoutineResource($this->routines->reorder($routine, $data['step_ids'], (int) $data['version']));
    }

    public function addStep(Request $request, string $id): JsonResponse
    {
        $data = $request->validate(['name' => ['required', 'string', 'max:80', 'regex:/\S/']], ['name.*' => 'Steps need a name of up to 80 characters.']);
        $routine = $this->routine($id, 'update');
        $this->routines->addStep($routine, $data['name']);

        return (new CareRoutineResource($routine->refresh()))->response()->setStatusCode(201);
    }

    public function updateStep(Request $request, string $id): CareRoutineResource
    {
        $data = $request->validate(
            ['name' => ['required', 'string', 'max:80', 'regex:/\S/'], 'version' => ['required', 'integer', 'min:1']],
            ['name.*' => 'Steps need a name of up to 80 characters.'],
        );
        $step = $this->step($id, 'update');
        $this->routines->renameStep($step, $data['name'], (int) $data['version']);

        return new CareRoutineResource(CareRoutine::query()->findOrFail($step->routine_id));
    }

    /** Removing a step archives it, so past completion stays true. */
    public function archiveStep(string $id): CareRoutineResource
    {
        $step = $this->step($id, 'update');
        $this->routines->archiveStep($step);

        return new CareRoutineResource(CareRoutine::query()->findOrFail($step->routine_id));
    }

    public function check(Request $request, string $id, string $date): CareRoutineResource
    {
        $step = $this->step($id, 'update');
        $request->attributes->set('routine_date', $this->routines->check($request->user(), $step, $date));

        return new CareRoutineResource(CareRoutine::query()->findOrFail($step->routine_id));
    }

    public function uncheck(Request $request, string $id, string $date): CareRoutineResource
    {
        $step = $this->step($id, 'update');
        $request->attributes->set('routine_date', $this->routines->uncheck($request->user(), $step, $date));

        return new CareRoutineResource(CareRoutine::query()->findOrFail($step->routine_id));
    }

    private function routine(string $id, string $ability): CareRoutine
    {
        $routine = CareRoutine::query()->findOrFail($id);
        Gate::authorize($ability, $routine);
        request()->attributes->set('version_conflict_resource', CareRoutineResource::class);

        return $routine;
    }

    private function step(string $id, string $ability): CareRoutineStep
    {
        $step = CareRoutineStep::query()->findOrFail($id);
        Gate::authorize($ability, $step);

        return $step;
    }
}
