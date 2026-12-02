<?php

namespace App\Http\Controllers\Api\V1\SelfCare;

use App\Domain\PhysicalCare\Actions\SaveActivity;
use App\Domain\PhysicalCare\Models\Activity;
use App\Domain\PhysicalCare\Models\ActivityType;
use App\Domain\Shared\Errors\ApiException;
use App\Http\Controllers\Controller;
use App\Http\Requests\SelfCare\ActivityRequest;
use App\Http\Resources\ActivityResource;
use App\Http\Resources\EmotionTagResource;
use App\Http\Support\CursorPage;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;

/** FR-PHY-003 / US-023. */
final class ActivityController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $data = $request->validate(['from' => ['nullable', 'date_format:Y-m-d'], 'to' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:from']]);
        $query = Activity::query()->with('customType')
            ->when($data['from'] ?? null, fn ($q, $d) => $q->where('local_date', '>=', $d))
            ->when($data['to'] ?? null, fn ($q, $d) => $q->where('local_date', '<=', $d))
            ->orderByDesc('local_date')->orderByDesc('id');

        return CursorPage::respond($query, ActivityResource::class, $request);
    }

    public function store(ActivityRequest $request, SaveActivity $save): JsonResponse
    {
        return (new ActivityResource($save->create($request->user(), $request->validated())))->response()->setStatusCode(201);
    }

    public function update(ActivityRequest $request, string $id, SaveActivity $save): ActivityResource
    {
        $activity = Activity::query()->findOrFail($id);
        Gate::authorize('update', $activity);
        request()->attributes->set('version_conflict_resource', ActivityResource::class);

        return new ActivityResource($save->update($request->user(), $activity, $request->validated(), (int) $request->integer('version')));
    }

    public function destroy(string $id): Response
    {
        $activity = Activity::query()->findOrFail($id);
        Gate::authorize('delete', $activity);
        $activity->delete();

        return response()->noContent();
    }

    public function types(): JsonResponse
    {
        return new JsonResponse(['data' => [
            'predefined' => array_map(fn ($c) => ['code' => $c, 'name' => ucfirst($c)], Activity::TYPE_CODES),
            'custom' => EmotionTagResource::collection(ActivityType::query()->orderBy('name')->get())->resolve(),
        ]]);
    }

    public function storeType(Request $request): JsonResponse
    {
        $data = $request->validate(['name' => ['required', 'string', 'max:60']]);
        $type = new ActivityType;
        $type->fill(['name' => trim($data['name'])]);
        try {
            DB::transaction(fn () => $type->save());
        } catch (QueryException $e) {
            if ($e->getCode() === '23505') {
                throw ApiException::field('validation_failed', 'name', 'You already have a type with that name.');
            }
            throw $e;
        }

        return new JsonResponse(['data' => ['id' => $type->id, 'name' => $type->name]], 201);
    }

    /** A type still used by activities cannot be deleted (ERD §6: RESTRICT). */
    public function destroyType(string $id): Response
    {
        $type = ActivityType::query()->findOrFail($id);
        Gate::authorize('delete', $type);
        if (Activity::query()->where('custom_type_id', $type->id)->exists()) {
            throw new ApiException('type_in_use', 'This type is used by activities. Change or delete those activities first.', 409);
        }
        $type->delete();

        return response()->noContent();
    }
}
