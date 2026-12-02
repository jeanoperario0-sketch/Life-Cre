<?php

namespace App\Http\Controllers\Api\V1\SelfCare;

use App\Domain\PhysicalCare\Actions\SaveMeal;
use App\Domain\PhysicalCare\Models\Meal;
use App\Http\Controllers\Controller;
use App\Http\Requests\SelfCare\MealRequest;
use App\Http\Resources\MealResource;
use App\Http\Support\CursorPage;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Gate;

/** FR-PHY-005 / US-025. */
final class MealController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $data = $request->validate(['from' => ['nullable', 'date_format:Y-m-d'], 'to' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:from']]);
        $query = Meal::query()
            ->when($data['from'] ?? null, fn ($q, $d) => $q->where('local_date', '>=', $d))
            ->when($data['to'] ?? null, fn ($q, $d) => $q->where('local_date', '<=', $d))
            ->orderByDesc('local_date')->orderByDesc('eaten_at')->orderByDesc('id');

        return CursorPage::respond($query, MealResource::class, $request);
    }

    public function store(MealRequest $request, SaveMeal $save): JsonResponse
    {
        return (new MealResource($save->create($request->user(), $request->validated())))->response()->setStatusCode(201);
    }

    public function update(MealRequest $request, string $id, SaveMeal $save): MealResource
    {
        $meal = Meal::query()->findOrFail($id);
        Gate::authorize('update', $meal);
        request()->attributes->set('version_conflict_resource', MealResource::class);

        return new MealResource($save->update($request->user(), $meal, $request->validated(), (int) $request->integer('version')));
    }

    public function destroy(string $id): Response
    {
        $meal = Meal::query()->findOrFail($id);
        Gate::authorize('delete', $meal);
        $meal->delete();

        return response()->noContent();
    }
}
