<?php

namespace App\Domain\Journal\Actions;

use App\Domain\Identity\Models\User;
use App\Domain\Journal\Models\Note;
use App\Domain\Shared\Errors\ApiException;
use Illuminate\Support\Facades\DB;

/** Notes (FR-JRN-007): title, body (rich_text_v1 subset, up to P-10), tags, pinned. */
final class SaveNote
{
    public function __construct(private readonly JournalTags $tags) {}

    /** @param array<string, mixed> $input */
    public function create(User $user, array $input): Note
    {
        return DB::transaction(function () use ($user, $input) {
            $note = new Note;
            $note->fill(['title' => $this->title($input['title'] ?? null), 'body' => $this->body($input['body'] ?? ''), 'is_pinned' => (bool) ($input['is_pinned'] ?? false)])->save();
            $this->tags->sync($user->id, 'note_tags', 'note_id', $note->id, $this->tags->resolve($user->id, $input['tags'] ?? []));

            return $note;
        });
    }

    /** @param array<string, mixed> $input */
    public function update(User $user, Note $note, array $input, int $version): Note
    {
        return DB::transaction(function () use ($user, $note, $input, $version) {
            $changes = [];
            if (array_key_exists('title', $input)) {
                $changes['title'] = $this->title($input['title']);
            }
            if (array_key_exists('body', $input)) {
                $changes['body'] = $this->body($input['body']);
            }
            if (array_key_exists('is_pinned', $input)) {
                $changes['is_pinned'] = (bool) $input['is_pinned'];
            }
            $note = $note->updateVersioned($changes, $version);
            if (array_key_exists('tags', $input)) {
                $this->tags->sync($user->id, 'note_tags', 'note_id', $note->id, $this->tags->resolve($user->id, $input['tags'] ?? []));
            }

            return $note;
        });
    }

    private function title(mixed $title): ?string
    {
        $title = trim((string) $title);

        return $title === '' ? null : $title;
    }

    private function body(mixed $body): string
    {
        $body = rtrim((string) $body);
        $max = (int) config('lifeos.journal_body_max');
        if (trim($body) === '') {
            throw ApiException::field('validation_failed', 'body', 'Write something before you save.');
        }
        if (mb_strlen($body) > $max) {
            $over = mb_strlen($body) - $max;
            throw ApiException::field('too_long', 'body', "This note is {$over} characters over the {$max}-character limit.");
        }

        return $body;
    }
}
