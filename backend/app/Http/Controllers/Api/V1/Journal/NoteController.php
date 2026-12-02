<?php

namespace App\Http\Controllers\Api\V1\Journal;

use App\Domain\Journal\Actions\DecryptingSearch;
use App\Domain\Journal\Actions\SaveNote;
use App\Domain\Journal\Models\Note;
use App\Http\Controllers\Controller;
use App\Http\Requests\Journal\NoteRequest;
use App\Http\Requests\Journal\SearchRequest;
use App\Http\Resources\NoteResource;
use App\Http\Resources\NoteSummaryResource;
use App\Http\Support\CursorPage;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Gate;

/** Notes (FR-JRN-007): pinned first, then most recently changed. */
final class NoteController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $f = $request->validate(['tag_id' => ['nullable', 'uuid']]);
        $query = Note::query()->with('tags')
            ->when($f['tag_id'] ?? null, fn ($q, $t) => $q->whereHas('tags', fn ($w) => $w->where('journal_tags.id', $t)))
            ->orderByDesc('is_pinned')->orderByDesc('updated_at')->orderByDesc('id');

        return CursorPage::respond($query, NoteSummaryResource::class, $request);
    }

    public function search(SearchRequest $request, DecryptingSearch $search): JsonResponse
    {
        $data = $request->validated();
        $perPage = (int) ($data['per_page'] ?? config('lifeos.page_size_default'));
        $query = Note::query()->with('tags')->when($data['tag_id'] ?? null, fn ($q, $t) => $q->whereHas('tags', fn ($w) => $w->where('journal_tags.id', $t)));
        $result = $search->run($query, 'updated_at', $data['q'], $data['cursor'] ?? null, $perPage,
            fn (Note $n) => ($n->title ?? '')."\n".$n->body."\n".$n->tags->pluck('name')->implode(' '));

        return new JsonResponse([
            'data' => NoteSummaryResource::collection($result['items'])->resolve($request),
            'meta' => ['next_cursor' => $result['next_cursor'], 'per_page' => $perPage, 'complete' => $result['complete']],
        ]);
    }

    public function store(NoteRequest $request, SaveNote $save): JsonResponse
    {
        $note = $save->create($request->user(), $request->validated())->load('tags');

        return (new NoteResource($note))->response()->setStatusCode(201);
    }

    public function show(string $id): NoteResource
    {
        $note = Note::query()->with('tags')->findOrFail($id);
        Gate::authorize('view', $note);

        return new NoteResource($note);
    }

    public function update(NoteRequest $request, string $id, SaveNote $save): NoteResource
    {
        $note = Note::query()->findOrFail($id);
        Gate::authorize('update', $note);
        $request->attributes->set('version_conflict_resource', NoteSummaryResource::class);
        $data = $request->validated();

        return new NoteResource($save->update($request->user(), $note, $data, (int) $data['version'])->load('tags'));
    }

    public function destroy(string $id): Response
    {
        $note = Note::query()->findOrFail($id);
        Gate::authorize('delete', $note);
        $note->delete();

        return response()->noContent();
    }
}
