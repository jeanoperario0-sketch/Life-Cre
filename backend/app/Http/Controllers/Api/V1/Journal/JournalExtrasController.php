<?php

namespace App\Http\Controllers\Api\V1\Journal;

use App\Domain\Journal\Actions\JournalAttachments;
use App\Domain\Journal\Models\JournalDraft;
use App\Domain\Journal\Models\JournalEntry;
use App\Domain\Journal\Models\JournalTag;
use App\Domain\Journal\Models\ReflectionTemplate;
use App\Http\Controllers\Controller;
use App\Http\Requests\Journal\DraftRequest;
use App\Http\Requests\Journal\ReflectionTemplateRequest;
use App\Http\Resources\JournalDraftResource;
use App\Http\Resources\ReflectionTemplateResource;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\Response as BaseResponse;

/** Drafts (FR-JRN-006), attachments (FR-JRN-008), tags, reflection templates (ADR-0020). Owner-scoped throughout. */
final class JournalExtrasController extends Controller
{
    /* ----------------------------------------------------------------- drafts: {entry} is "new" or an entry id */

    public function draft(string $entry): JsonResponse
    {
        $draft = $this->draftQuery($entry)->first();

        return new JsonResponse(['data' => $draft ? (new JournalDraftResource($draft))->resolve() : null]);
    }

    public function saveDraft(DraftRequest $request, string $entry): JsonResponse
    {
        $entryId = $entry === 'new' ? null : JournalEntry::query()->findOrFail($entry)->id;
        $data = $request->validated();
        $draft = $this->draftQuery($entry)->first() ?? new JournalDraft(['journal_entry_id' => $entryId]);
        $draft->fill([
            'journal_entry_id' => $entryId,
            'entry_type' => $data['entry_type'],
            'entry_date' => $data['entry_date'],
            'title' => $data['title'] ?? null,
            'body' => $data['body'] ?? '',
        ]);
        $draft->updated_at = now();
        $draft->save();

        return new JsonResponse(['data' => (new JournalDraftResource($draft->refresh()))->resolve()]);
    }

    public function discardDraft(string $entry): Response
    {
        $this->draftQuery($entry)->delete();

        return response()->noContent();
    }

    private function draftQuery(string $entry): Builder
    {
        abort_unless($entry === 'new' || preg_match('/^[0-9a-f-]{36}$/', $entry), 404);

        return $entry === 'new' ? JournalDraft::query()->whereNull('journal_entry_id') : JournalDraft::query()->where('journal_entry_id', $entry);
    }

    /* ----------------------------------------------------------------- attachments */

    public function attach(Request $request, string $id, JournalAttachments $files): JsonResponse
    {
        $entry = JournalEntry::query()->findOrFail($id);
        Gate::authorize('update', $entry);
        $request->validate(['file' => ['required', 'file']], ['file.required' => 'Choose an image to add.', 'file.file' => 'Choose an image to add.']);
        $file = $files->attach($entry, $request->file('file'));

        return new JsonResponse(['data' => [
            'id' => $file->id, 'mime_type' => $file->mime_type, 'byte_size' => $file->byte_size,
            'width_px' => $file->width_px, 'height_px' => $file->height_px, 'url' => "/api/v1/journal-attachments/{$file->id}",
        ]], 201);
    }

    /**
     * Owner-checked download (ADR-0012 §3, amended by ADR-0024 §6). The file streams through the API from
     * any disk, object storage included: the app's CSP allows images from its own origin only, the bucket
     * stays on the private network, and no bearer link to the image reaches browser history. Never cached
     * by shared caches.
     */
    public function download(string $fileId, JournalAttachments $files): BaseResponse
    {
        $file = $files->find($fileId);
        $disk = Storage::disk('files');
        $stream = $disk->readStream($file->storage_key);
        abort_if($stream === null, 404);

        return response()->stream(function () use ($stream): void {
            fpassthru($stream);
            fclose($stream);
        }, 200, [
            'Content-Type' => $file->mime_type,
            'Content-Length' => (string) $disk->size($file->storage_key),
            'Content-Disposition' => "inline; filename=\"image.{$file->extension()}\"",
            'Cache-Control' => 'private, no-store',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    public function detach(string $id, string $fileId, JournalAttachments $files): Response
    {
        $entry = JournalEntry::query()->findOrFail($id);
        Gate::authorize('update', $entry);
        $files->detach($entry, $fileId);

        return response()->noContent();
    }

    /* ----------------------------------------------------------------- tags */

    public function tags(): JsonResponse
    {
        $tags = JournalTag::query()->orderByRaw('lower(name)')->limit(500)->get();
        $entries = DB::table('journal_entry_tags')->whereIn('tag_id', $tags->pluck('id'))->selectRaw('tag_id, count(*) n')->groupBy('tag_id')->pluck('n', 'tag_id');
        $notes = DB::table('note_tags')->whereIn('tag_id', $tags->pluck('id'))->selectRaw('tag_id, count(*) n')->groupBy('tag_id')->pluck('n', 'tag_id');

        return new JsonResponse(['data' => $tags->map(fn ($t) => [
            'id' => $t->id, 'name' => $t->name, 'entry_count' => (int) ($entries[$t->id] ?? 0), 'note_count' => (int) ($notes[$t->id] ?? 0),
        ])->values()]);
    }

    /** Removes the tag from every entry and note; the entries and notes stay. */
    public function destroyTag(string $id): Response
    {
        $tag = JournalTag::query()->findOrFail($id);
        Gate::authorize('delete', $tag);
        $tag->delete();

        return response()->noContent();
    }

    /* ----------------------------------------------------------------- reflection templates */

    public function templates(): JsonResponse
    {
        $list = ReflectionTemplate::query()->orderBy('created_at')->limit(100)->get();

        return new JsonResponse(['data' => ReflectionTemplateResource::collection($list)->resolve()]);
    }

    public function storeTemplate(ReflectionTemplateRequest $request): JsonResponse
    {
        $template = new ReflectionTemplate;
        $template->fill($this->templateFields($request->validated()))->save();

        return (new ReflectionTemplateResource($template))->response()->setStatusCode(201);
    }

    public function updateTemplate(ReflectionTemplateRequest $request, string $id): ReflectionTemplateResource
    {
        $template = ReflectionTemplate::query()->findOrFail($id);
        Gate::authorize('update', $template);
        $request->attributes->set('version_conflict_resource', ReflectionTemplateResource::class);
        $data = $request->validated();

        return new ReflectionTemplateResource($template->updateVersioned($this->templateFields($data), (int) $data['version']));
    }

    /** Entries written from a template keep their own copy of the questions, so they are unaffected. */
    public function destroyTemplate(string $id): Response
    {
        $template = ReflectionTemplate::query()->findOrFail($id);
        Gate::authorize('delete', $template);
        $template->delete();

        return response()->noContent();
    }

    /** @param array<string, mixed> $data @return array<string, string> */
    private function templateFields(array $data): array
    {
        return [
            'name' => trim($data['name']),
            'questions' => (string) json_encode(array_values(array_map('trim', $data['questions'])), JSON_UNESCAPED_UNICODE),
        ];
    }
}
