<?php

namespace App\Http\Controllers\Api\V1\SelfCare;

use App\Domain\Journal\Actions\SaveGratitudeEntry;
use App\Domain\Journal\Models\JournalEntry;
use App\Http\Controllers\Controller;
use App\Http\Resources\GratitudeEntryResource;
use App\Http\Support\CursorPage;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Gate;

/** FR-EMO-002 / US-042 with optional mood link (FR-JRN-001). */
final class GratitudeController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = JournalEntry::query()->where('entry_type', 'gratitude')->orderByDesc('entry_date')->orderByDesc('id');

        return CursorPage::respond($query, GratitudeEntryResource::class, $request);
    }

    public function store(Request $request, SaveGratitudeEntry $save): JsonResponse
    {
        $data = $this->validated($request, creating: true);

        return (new GratitudeEntryResource($save->create($request->user(), $data)))->response()->setStatusCode(201);
    }

    public function update(Request $request, string $id, SaveGratitudeEntry $save): GratitudeEntryResource
    {
        $entry = $this->find($id);
        Gate::authorize('update', $entry);
        $data = $this->validated($request, creating: false);
        request()->attributes->set('version_conflict_resource', GratitudeEntryResource::class);

        return new GratitudeEntryResource($save->update($entry, $data, (int) $data['version']));
    }

    public function destroy(string $id): Response
    {
        $entry = $this->find($id);
        Gate::authorize('delete', $entry);
        $entry->delete();

        return response()->noContent();
    }

    private function find(string $id): JournalEntry
    {
        return JournalEntry::query()->where('entry_type', 'gratitude')->findOrFail($id);
    }

    /** @return array<string, mixed> */
    private function validated(Request $request, bool $creating): array
    {
        return $request->validate([
            'items' => ['required', 'array', 'min:1', 'max:3'],
            'items.*' => ['nullable', 'string', 'max:300'],
            'entry_date' => [$creating ? 'nullable' : 'prohibited', 'date_format:Y-m-d'],
            'mood_checkin_id' => ['nullable', 'uuid'],
            'version' => [$creating ? 'prohibited' : 'required', 'integer', 'min:1'],
        ], [
            'items.required' => 'Add one to three things you are grateful for.',
            'items.min' => 'Add one to three things you are grateful for.',
            'items.max' => 'Add one to three things you are grateful for.',
            'items.*.max' => 'Keep each item to 300 characters or fewer.',
        ]);
    }
}
