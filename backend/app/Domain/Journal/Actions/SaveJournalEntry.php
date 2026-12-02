<?php

namespace App\Domain\Journal\Actions;

use App\Domain\EmotionalCare\Models\MoodCheckin;
use App\Domain\Identity\Models\User;
use App\Domain\Journal\Models\JournalDraft;
use App\Domain\Journal\Models\JournalEntry;
use App\Domain\Shared\Errors\ApiException;
use App\Domain\Shared\Time\LocalDate;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/**
 * FR-JRN-001, 005, 006; ADR-0020. One action for the three entry types:
 * - free: title + body (rich_text_v1, a Markdown subset: bold, italic, lists, links), body up to P-10;
 * - gratitude: one to three items (FR-EMO-002);
 * - reflection: question and answer pairs copied from a template or written ad hoc.
 * Saving deletes the matching draft (FR-JRN-006). The type of an existing entry never changes.
 */
final class SaveJournalEntry
{
    public function __construct(private readonly JournalTags $tags) {}

    /** @param array<string, mixed> $input */
    public function create(User $user, array $input): JournalEntry
    {
        $type = (string) $input['entry_type'];

        return DB::transaction(function () use ($user, $input, $type) {
            $entry = new JournalEntry;
            $entry->fill([
                'entry_type' => $type,
                'body_format' => self::FORMATS[$type],
                'entry_date' => $this->entryDate($user, $input['entry_date'] ?? null),
                'title' => $type === 'free' ? $this->title($input['title'] ?? null) : null,
                'body' => $this->body($type, $input),
                'mood_checkin_id' => $this->moodLink($input['mood_checkin_id'] ?? null),
            ])->save();
            $this->tags->sync($user->id, 'journal_entry_tags', 'journal_entry_id', $entry->id, $this->tags->resolve($user->id, $input['tags'] ?? []));
            JournalDraft::query()->whereNull('journal_entry_id')->delete();

            return $entry;
        });
    }

    /** @param array<string, mixed> $input */
    public function update(User $user, JournalEntry $entry, array $input, int $version): JournalEntry
    {
        return DB::transaction(function () use ($user, $entry, $input, $version) {
            $changes = [];
            if (array_key_exists('entry_date', $input)) {
                $changes['entry_date'] = $this->entryDate($user, $input['entry_date']);
            }
            if ($entry->entry_type === 'free' && array_key_exists('title', $input)) {
                $changes['title'] = $this->title($input['title']);
            }
            if (array_key_exists(self::CONTENT_FIELD[$entry->entry_type], $input)) {
                $changes['body'] = $this->body($entry->entry_type, $input);
            }
            if (array_key_exists('mood_checkin_id', $input)) {
                $changes['mood_checkin_id'] = $this->moodLink($input['mood_checkin_id']);
            }
            $entry = $entry->updateVersioned($changes, $version);
            if (array_key_exists('tags', $input)) {
                $this->tags->sync($user->id, 'journal_entry_tags', 'journal_entry_id', $entry->id, $this->tags->resolve($user->id, $input['tags'] ?? []));
            }
            JournalDraft::query()->where('journal_entry_id', $entry->id)->delete();

            return $entry;
        });
    }

    public const FORMATS = ['free' => 'rich_text_v1', 'gratitude' => 'gratitude_items_v1', 'reflection' => 'reflection_answers_v1'];

    private const CONTENT_FIELD = ['free' => 'body', 'gratitude' => 'items', 'reflection' => 'answers'];

    /** @param array<string, mixed> $input */
    private function body(string $type, array $input): string
    {
        $max = (int) config('lifeos.journal_body_max');

        if ($type === 'gratitude') {
            $items = array_values(array_filter(array_map(fn ($i) => trim((string) $i), (array) ($input['items'] ?? [])), fn ($i) => $i !== ''));
            if ($items === [] || count($items) > 3) {
                throw ApiException::field('validation_failed', 'items', 'Add one to three things you are grateful for.');
            }

            return (string) json_encode($items, JSON_UNESCAPED_UNICODE);
        }

        if ($type === 'reflection') {
            $answers = [];
            $total = 0;
            foreach ((array) ($input['answers'] ?? []) as $row) {
                $question = trim((string) ($row['question'] ?? ''));
                $answer = rtrim((string) ($row['answer'] ?? ''));
                if ($question === '') {
                    continue;
                }
                $total += mb_strlen($question) + mb_strlen($answer);
                $answers[] = ['question' => $question, 'answer' => $answer];
            }
            if ($answers === [] || ! array_filter($answers, fn ($a) => trim($a['answer']) !== '')) {
                throw ApiException::field('validation_failed', 'answers', 'Answer at least one question.');
            }
            if ($total > $max) {
                throw ApiException::field('too_long', 'answers', "Keep your answers to {$max} characters in total.");
            }

            return (string) json_encode($answers, JSON_UNESCAPED_UNICODE);
        }

        $body = rtrim((string) ($input['body'] ?? ''));
        if (trim($body) === '') {
            throw ApiException::field('validation_failed', 'body', 'Write something before you save.');
        }
        if (mb_strlen($body) > $max) {
            $over = mb_strlen($body) - $max;
            throw ApiException::field('too_long', 'body', "This entry is {$over} characters over the {$max}-character limit.");
        }

        return $body;
    }

    private function title(mixed $title): ?string
    {
        $title = trim((string) $title);

        return $title === '' ? null : $title;
    }

    /** Any past date (FR-JRN-001); one day ahead is allowed for members near midnight in another zone. */
    private function entryDate(User $user, ?string $date): string
    {
        $today = CarbonImmutable::now($user->time_zone)->startOfDay();
        if ($date === null) {
            return $today->toDateString();
        }
        $parsed = CarbonImmutable::createFromFormat('!Y-m-d', $date, $user->time_zone);
        if ($parsed->greaterThan($today->addDay())) {
            throw ApiException::field('future_date', 'entry_date', "You can't write an entry for a future date.");
        }

        return LocalDate::of($parsed, $user->time_zone);
    }

    private function moodLink(?string $moodId): ?string
    {
        if ($moodId === null) {
            return null;
        }
        if (! MoodCheckin::query()->whereKey($moodId)->exists()) {
            throw ApiException::field('validation_failed', 'mood_checkin_id', "We couldn't find that mood check-in.");
        }

        return $moodId;
    }
}
