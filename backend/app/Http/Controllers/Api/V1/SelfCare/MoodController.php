<?php

namespace App\Http\Controllers\Api\V1\SelfCare;

use App\Domain\EmotionalCare\Actions\SaveMoodCheckin;
use App\Domain\EmotionalCare\Models\EmotionTag;
use App\Domain\EmotionalCare\Models\MoodCheckin;
use App\Domain\Shared\Errors\ApiException;
use App\Http\Controllers\Controller;
use App\Http\Requests\SelfCare\MoodCheckinRequest;
use App\Http\Resources\EmotionTagResource;
use App\Http\Resources\MoodCheckinResource;
use App\Http\Support\CursorPage;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;

/** FR-EMO-001 / US-040, US-041. */
final class MoodController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = MoodCheckin::query()->with('tags.emotionTag')
            ->orderByDesc('local_date')->orderByDesc('occurred_at')->orderByDesc('id');

        return CursorPage::respond($query, MoodCheckinResource::class, $request);
    }

    public function store(MoodCheckinRequest $request, SaveMoodCheckin $save): JsonResponse
    {
        return (new MoodCheckinResource($save->create($request->user(), $request->validated())))->response()->setStatusCode(201);
    }

    public function update(MoodCheckinRequest $request, string $id, SaveMoodCheckin $save): MoodCheckinResource
    {
        $checkin = MoodCheckin::query()->findOrFail($id);
        Gate::authorize('update', $checkin);
        request()->attributes->set('version_conflict_resource', MoodCheckinResource::class);

        return new MoodCheckinResource($save->update($checkin, $request->validated(), (int) $request->integer('version')));
    }

    public function destroy(string $id): Response
    {
        $checkin = MoodCheckin::query()->findOrFail($id);
        Gate::authorize('delete', $checkin);
        $checkin->delete(); // linked journal entries keep existing; their link is cleared by the FK (ON DELETE SET NULL)

        return response()->noContent();
    }

    /** Predefined codes (placeholder content, OQ-13) plus the member's own tags. */
    public function tags(): JsonResponse
    {
        return new JsonResponse(['data' => [
            'predefined' => array_map(fn ($c) => ['code' => $c, 'name' => ucfirst($c)], MoodCheckin::TAG_CODES),
            'custom' => EmotionTagResource::collection(EmotionTag::query()->orderBy('name')->get())->resolve(),
        ]]);
    }

    public function storeTag(Request $request): JsonResponse
    {
        $data = $request->validate(['name' => ['required', 'string', 'max:40']]);
        $tag = new EmotionTag;
        $tag->fill(['name' => trim($data['name'])]);
        try {
            DB::transaction(fn () => $tag->save());
        } catch (QueryException $e) {
            if ($e->getCode() === '23505') {
                throw ApiException::field('validation_failed', 'name', 'You already have a tag with that name.');
            }
            throw $e;
        }

        return (new EmotionTagResource($tag))->response()->setStatusCode(201);
    }

    public function destroyTag(string $id): Response
    {
        $tag = EmotionTag::query()->findOrFail($id);
        Gate::authorize('delete', $tag);
        $tag->delete();

        return response()->noContent();
    }
}
