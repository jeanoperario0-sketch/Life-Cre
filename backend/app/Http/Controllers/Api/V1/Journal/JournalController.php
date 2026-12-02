<?php

namespace App\Http\Controllers\Api\V1\Journal;

use App\Domain\Journal\Actions\DecryptingSearch;
use App\Domain\Journal\Actions\JournalAttachments;
use App\Domain\Journal\Actions\SaveJournalEntry;
use App\Domain\Journal\Models\JournalEntry;
use App\Http\Controllers\Controller;
use App\Http\Requests\Journal\JournalEntryRequest;
use App\Http\Requests\Journal\SearchRequest;
use App\Http\Resources\JournalEntryResource;
use App\Http\Resources\JournalEntrySummaryResource;
use App\Http\Support\CursorPage;
use Illuminate\Contracts\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Gate;

/** Journal entries (FR-JRN-001, 003, 004, 005). Every query runs on the owner-scoped model (ADR-0004). */
final class JournalController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $filters = $request->validate([
            'type' => ['nullable', 'in:free,gratitude,reflection'],
            'tag_id' => ['nullable', 'uuid'],
            'from' => ['nullable', 'date_format:Y-m-d'],
            'to' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:from'],
        ]);
        $query = $this->filtered($filters)->orderByDesc('entry_date')->orderByDesc('id');

        return CursorPage::respond($query, JournalEntrySummaryResource::class, $request);
    }

    /** FR-JRN-004 via ADR-0008 decrypt-and-match. POST keeps the words out of URLs and access logs. */
    public function search(SearchRequest $request, DecryptingSearch $search): JsonResponse
    {
        $data = $request->validated();
        $perPage = (int) ($data['per_page'] ?? config('lifeos.page_size_default'));
        $result = $search->run($this->filtered($data), 'entry_date', $data['q'], $data['cursor'] ?? null, $perPage,
            fn (JournalEntry $e) => ($e->title ?? '')."\n".$e->plainText()."\n".$e->tags->pluck('name')->implode(' '));

        return new JsonResponse([
            'data' => JournalEntrySummaryResource::collection($result['items'])->resolve($request),
            'meta' => ['next_cursor' => $result['next_cursor'], 'per_page' => $perPage, 'complete' => $result['complete']],
        ]);
    }

    public function store(JournalEntryRequest $request, SaveJournalEntry $save, JournalAttachments $files): JsonResponse
    {
        $entry = $save->create($request->user(), $request->validated());

        return $this->full($entry, $files)->response()->setStatusCode(201);
    }

    public function show(string $id, JournalAttachments $files): JournalEntryResource
    {
        $entry = JournalEntry::query()->findOrFail($id);
        Gate::authorize('view', $entry);

        return $this->full($entry, $files);
    }

    public function update(JournalEntryRequest $request, string $id, SaveJournalEntry $save, JournalAttachments $files): JournalEntryResource
    {
        $entry = JournalEntry::query()->findOrFail($id);
        Gate::authorize('update', $entry);
        $request->attributes->set('version_conflict_resource', JournalEntrySummaryResource::class);
        $data = $request->validated();

        return $this->full($save->update($request->user(), $entry, $data, (int) $data['version']), $files);
    }

    public function destroy(string $id, JournalAttachments $files): Response
    {
        $entry = JournalEntry::query()->findOrFail($id);
        Gate::authorize('delete', $entry);
        $files->deleteEntry($entry);

        return response()->noContent();
    }

    /** @param array<string, mixed> $f */
    private function filtered(array $f): Builder
    {
        return JournalEntry::query()
            ->with('tags')
            ->withCount('attachments as attachment_count')
            ->when($f['type'] ?? null, fn ($q, $t) => $q->where('entry_type', $t))
            ->when($f['tag_id'] ?? null, fn ($q, $t) => $q->whereHas('tags', fn ($w) => $w->where('journal_tags.id', $t)))
            ->when($f['from'] ?? null, fn ($q, $d) => $q->where('entry_date', '>=', $d))
            ->when($f['to'] ?? null, fn ($q, $d) => $q->where('entry_date', '<=', $d));
    }

    private function full(JournalEntry $entry, JournalAttachments $files): JournalEntryResource
    {
        $entry->load('tags');
        $list = $files->for($entry);
        $entry->setAttribute('attachment_list', $list);
        $entry->setAttribute('attachment_count', $list->count());

        return new JournalEntryResource($entry);
    }
}
