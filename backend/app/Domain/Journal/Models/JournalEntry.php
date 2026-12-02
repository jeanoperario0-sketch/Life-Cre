<?php

namespace App\Domain\Journal\Models;

use App\Domain\Files\Models\FileObject;
use App\Domain\Shared\Crypto\Encrypted;
use App\Domain\Shared\Models\OwnedModel;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;

/**
 * Journal entry (FR-JRN-001): `free` (rich_text_v1), `gratitude` (gratitude_items_v1, FR-EMO-002, A-09)
 * or `reflection` (reflection_answers_v1, ADR-0020). Title and body are encrypted (ADR-0008).
 */
final class JournalEntry extends OwnedModel
{
    protected $table = 'journal_entries';

    protected $fillable = ['entry_type', 'body_format', 'entry_date', 'title', 'body', 'mood_checkin_id', 'prompt_code'];

    protected function casts(): array
    {
        return ['entry_date' => 'date:Y-m-d', 'version' => 'integer', 'title' => Encrypted::class, 'body' => Encrypted::class];
    }

    /** @return BelongsToMany<JournalTag, $this> */
    public function tags(): BelongsToMany
    {
        return $this->belongsToMany(JournalTag::class, 'journal_entry_tags', 'journal_entry_id', 'tag_id')->orderBy('name');
    }

    /** @return BelongsToMany<FileObject, $this> */
    public function attachments(): BelongsToMany
    {
        return $this->belongsToMany(FileObject::class, 'journal_entry_attachments', 'journal_entry_id', 'file_object_id');
    }

    /** @return list<string> */
    public function gratitudeItems(): array
    {
        $items = json_decode((string) $this->body, true);

        return is_array($items) ? array_values(array_filter($items, 'is_string')) : [];
    }

    /** @return list<array{question: string, answer: string}> */
    public function reflectionAnswers(): array
    {
        $rows = json_decode((string) $this->body, true);

        return is_array($rows) ? array_values(array_map(
            fn ($r) => ['question' => (string) ($r['question'] ?? ''), 'answer' => (string) ($r['answer'] ?? '')],
            array_filter($rows, 'is_array'),
        )) : [];
    }

    /** Readable text for search and previews: never stored, never logged. */
    public function plainText(): string
    {
        return match ($this->entry_type) {
            'gratitude' => implode("\n", $this->gratitudeItems()),
            'reflection' => implode("\n", array_map(fn ($a) => $a['question']."\n".$a['answer'], $this->reflectionAnswers())),
            default => (string) $this->body,
        };
    }
}
