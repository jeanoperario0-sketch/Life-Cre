<?php

namespace App\Domain\Journal;

use App\Domain\Files\Models\FileObject;
use App\Domain\Journal\Models\JournalDraft;
use App\Domain\Journal\Models\JournalEntry;
use App\Domain\Journal\Models\JournalTag;
use App\Domain\Journal\Models\Note;
use App\Domain\Journal\Models\ReflectionTemplate;
use App\Domain\Privacy\Csv;
use App\Domain\Shared\Contracts\UserDataExporter;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

/**
 * Journal section of the account export (FR-CORE-013, ADR-0013). Runs as the owner. Text is decrypted
 * so the member receives readable data; images are included as files. Nothing here is logged.
 */
final class JournalExporter implements UserDataExporter
{
    public function section(): string
    {
        return 'journal';
    }

    public function tables(): array
    {
        return ['journal_entries', 'journal_drafts', 'journal_tags', 'journal_entry_tags', 'notes', 'note_tags', 'reflection_templates', 'journal_entry_attachments', 'file_objects'];
    }

    public function export(string $ownerId): array
    {
        $entryTags = DB::table('journal_entry_tags')->join('journal_tags', 'journal_tags.id', '=', 'journal_entry_tags.tag_id')
            ->where('journal_entry_tags.owner_id', $ownerId)->get(['journal_entry_id', 'name'])->groupBy('journal_entry_id');
        $noteTags = DB::table('note_tags')->join('journal_tags', 'journal_tags.id', '=', 'note_tags.tag_id')
            ->where('note_tags.owner_id', $ownerId)->get(['note_id', 'name'])->groupBy('note_id');
        $links = DB::table('journal_entry_attachments')->where('owner_id', $ownerId)->orderBy('position')->get()->groupBy('journal_entry_id');
        $files = FileObject::query()->where('purpose', 'journal_attachment')->get()->keyBy('id');

        $entries = JournalEntry::query()->orderBy('entry_date')->orderBy('id')->get()->map(fn (JournalEntry $e) => [
            'id' => $e->id,
            'entry_type' => $e->entry_type,
            'entry_date' => $e->entry_date->toDateString(),
            'title' => $e->title,
            'body' => $e->entry_type === 'free' ? $e->body : null,
            'items' => $e->entry_type === 'gratitude' ? $e->gratitudeItems() : null,
            'answers' => $e->entry_type === 'reflection' ? $e->reflectionAnswers() : null,
            'mood_checkin_id' => $e->mood_checkin_id,
            'tags' => ($entryTags[$e->id] ?? collect())->pluck('name')->all(),
            'attachments' => ($links[$e->id] ?? collect())->map(fn ($l) => isset($files[$l->file_object_id]) ? "attachments/{$l->file_object_id}.{$files[$l->file_object_id]->extension()}" : null)->filter()->values()->all(),
            'created_at' => $e->created_at->toIso8601ZuluString(),
            'updated_at' => $e->updated_at->toIso8601ZuluString(),
        ])->all();

        $notes = Note::query()->orderBy('created_at')->get()->map(fn (Note $n) => [
            'id' => $n->id, 'title' => $n->title, 'body' => $n->body, 'is_pinned' => $n->is_pinned,
            'tags' => ($noteTags[$n->id] ?? collect())->pluck('name')->all(),
            'created_at' => $n->created_at->toIso8601ZuluString(), 'updated_at' => $n->updated_at->toIso8601ZuluString(),
        ])->all();

        $out = [
            'journal_entries.json' => self::json($entries),
            'journal_entries.csv' => self::csv(array_map(fn ($e) => [
                'id' => $e['id'], 'entry_type' => $e['entry_type'], 'entry_date' => $e['entry_date'], 'title' => $e['title'],
                'text' => $e['body'] ?? implode("\n", $e['items'] ?? array_map(fn ($a) => $a['question'].': '.$a['answer'], $e['answers'] ?? [])),
                'tags' => implode(', ', $e['tags']), 'mood_checkin_id' => $e['mood_checkin_id'], 'created_at' => $e['created_at'],
            ], $entries)),
            'notes.json' => self::json($notes),
            'notes.csv' => self::csv(array_map(fn ($n) => [...$n, 'tags' => implode(', ', $n['tags'])], $notes)),
            'reflection_templates.json' => self::json(ReflectionTemplate::query()->orderBy('created_at')->get()
                ->map(fn (ReflectionTemplate $t) => ['id' => $t->id, 'name' => $t->name, 'questions' => $t->questionList()])->all()),
            'journal_drafts.json' => self::json(JournalDraft::query()->get()
                ->map(fn (JournalDraft $d) => ['journal_entry_id' => $d->journal_entry_id, 'entry_type' => $d->entry_type, 'entry_date' => $d->entry_date->toDateString(), 'title' => $d->title, 'body' => $d->body, 'updated_at' => $d->updated_at->toIso8601ZuluString()])->all()),
            'journal_tags.json' => self::json(JournalTag::query()->orderBy('name')->pluck('name')->all()),
        ];
        foreach ($files as $file) {
            $bytes = Storage::disk('files')->get($file->storage_key);
            if ($bytes !== null) {
                $out["attachments/{$file->id}.{$file->extension()}"] = $bytes;
            }
        }

        return $out;
    }

    private static function json(mixed $data): string
    {
        return (string) json_encode($data, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    }

    /** @param list<array<string, mixed>> $rows */
    private static function csv(array $rows): string
    {
        // Phase 13: one writer with formula escaping for every export file.
        return Csv::write($rows, fn ($v) => is_bool($v) ? ($v ? 'true' : 'false') : $v);
    }
}
