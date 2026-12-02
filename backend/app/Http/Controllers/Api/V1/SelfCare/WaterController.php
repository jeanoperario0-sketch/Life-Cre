<?php

namespace App\Http\Controllers\Api\V1\SelfCare;

use App\Domain\PhysicalCare\Models\WaterEntry;
use App\Domain\PhysicalCare\Models\WaterGoal;
use App\Domain\Shared\Time\LocalDate;
use App\Http\Controllers\Controller;
use App\Http\Resources\WaterEntryResource;
use App\Http\Support\CursorPage;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Gate;

/** FR-PHY-001 / US-020, US-021. */
final class WaterController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $data = $request->validate(['from' => ['nullable', 'date_format:Y-m-d'], 'to' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:from']]);
        $query = WaterEntry::query()
            ->when($data['from'] ?? null, fn ($q, $d) => $q->where('local_date', '>=', $d))
            ->when($data['to'] ?? null, fn ($q, $d) => $q->where('local_date', '<=', $d))
            ->orderByDesc('local_date')->orderByDesc('id');

        return CursorPage::respond($query, WaterEntryResource::class, $request);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'amount_ml' => ['required', 'integer', 'between:1,5000'],
            'local_date' => ['nullable', 'date_format:Y-m-d'],
        ], ['amount_ml.between' => 'Enter an amount between 1 and 5,000 ml.']);
        $user = $request->user();
        $entry = new WaterEntry;
        $entry->fill([
            'amount_ml' => $data['amount_ml'],
            'local_date' => LocalDate::forLog($data['local_date'] ?? null, $user->time_zone),
            'occurred_at' => CarbonImmutable::now(),
        ])->save();

        return (new WaterEntryResource($entry))->response()->setStatusCode(201);
    }

    public function update(Request $request, string $id): WaterEntryResource
    {
        $entry = WaterEntry::query()->findOrFail($id);
        Gate::authorize('update', $entry);
        $data = $request->validate(['amount_ml' => ['required', 'integer', 'between:1,5000'], 'version' => ['required', 'integer', 'min:1']]);
        LocalDate::forLog($entry->local_date->toDateString(), $request->user()->time_zone);
        request()->attributes->set('version_conflict_resource', WaterEntryResource::class);

        return new WaterEntryResource($entry->updateVersioned(['amount_ml' => $data['amount_ml']], (int) $data['version']));
    }

    public function destroy(string $id): Response
    {
        $entry = WaterEntry::query()->findOrFail($id);
        Gate::authorize('delete', $entry);
        $entry->delete();

        return response()->noContent();
    }

    /** Total and goal for one local date (defaults to today). */
    public function day(Request $request): JsonResponse
    {
        $data = $request->validate(['date' => ['nullable', 'date_format:Y-m-d']]);
        $date = $data['date'] ?? LocalDate::today($request->user()->time_zone);

        return new JsonResponse(['data' => [
            'local_date' => $date,
            'total_ml' => (int) WaterEntry::query()->where('local_date', $date)->sum('amount_ml'),
            'goal_ml' => WaterGoal::forDate($date),
            'goal_is_default' => ! WaterGoal::query()->where('effective_from', '<=', $date)->exists(),
        ]]);
    }

    /** Sets the goal from today onward; earlier days keep their goal (US-021 AC2). */
    public function updateGoal(Request $request): JsonResponse
    {
        $data = $request->validate(['daily_goal_ml' => ['required', 'integer', 'between:1,20000']], ['daily_goal_ml.between' => 'Enter a goal between 1 and 20,000 ml.']);
        $today = LocalDate::today($request->user()->time_zone);
        $goal = WaterGoal::query()->firstOrNew(['effective_from' => $today]);
        $goal->forceFill(['effective_from' => $today, 'daily_goal_ml' => $data['daily_goal_ml']])->save();

        return new JsonResponse(['data' => ['effective_from' => $today, 'daily_goal_ml' => $goal->daily_goal_ml]]);
    }
}
