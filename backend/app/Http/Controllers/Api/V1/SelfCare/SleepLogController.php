<?php

namespace App\Http\Controllers\Api\V1\SelfCare;

use App\Domain\PhysicalCare\Actions\SaveSleepLog;
use App\Domain\PhysicalCare\Models\SleepLog;
use App\Http\Controllers\Controller;
use App\Http\Requests\SelfCare\SleepLogRequest;
use App\Http\Resources\SleepLogResource;
use App\Http\Support\CursorPage;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Gate;

/** FR-PHY-002 / US-022. */
final class SleepLogController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        return CursorPage::respond(SleepLog::query()->orderByDesc('local_date')->orderByDesc('id'), SleepLogResource::class, $request);
    }

    public function store(SleepLogRequest $request, SaveSleepLog $save): JsonResponse
    {
        return (new SleepLogResource($save->create($request->user(), $request->validated())))->response()->setStatusCode(201);
    }

    public function update(SleepLogRequest $request, string $id, SaveSleepLog $save): SleepLogResource
    {
        $log = SleepLog::query()->findOrFail($id);
        Gate::authorize('update', $log);
        request()->attributes->set('version_conflict_resource', SleepLogResource::class);

        return new SleepLogResource($save->update($request->user(), $log, $request->validated(), (int) $request->integer('version')));
    }

    public function destroy(string $id): Response
    {
        $log = SleepLog::query()->findOrFail($id);
        Gate::authorize('delete', $log);
        $log->delete();

        return response()->noContent();
    }
}
