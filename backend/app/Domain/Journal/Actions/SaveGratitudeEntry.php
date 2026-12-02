<?php

namespace App\Domain\Journal\Actions;

use App\Domain\EmotionalCare\Models\MoodCheckin;
use App\Domain\Identity\Models\User;
use App\Domain\Journal\Models\JournalEntry;
use App\Domain\Shared\Errors\ApiException;
use App\Domain\Shared\Time\LocalDate;
use Carbon\CarbonImmutable;

/**
 * FR-EMO-002 / US-042: one to three gratitude items, stored as a journal entry of type `gratitude` (A-09).
 * Optional link to the member's own mood check-in (FR-JRN-001; Journal → EmotionalCare edge, ADR-0002).
 */
final class SaveGratitudeEntry
{
    /** @param array{items: list<string>, entry_date?: ?string, mood_checkin_id?: ?string} $input */
    public function create(User $user, array $input): JournalEntry
    {
        $entry = new JournalEntry;
        $entry->fill([
            'entry_type' => 'gratitude',
            'body_format' => 'gratitude_items_v1',
            'entry_date' => $this->entryDate($user, $input['entry_date'] ?? null),
            'body' => $this->body($input['items']),
            'mood_checkin_id' => $this->moodLink($input['mood_checkin_id'] ?? null),
        ])->save();

        return $entry;
    }

    /** @param array{items: list<string>, mood_checkin_id?: ?string} $input */
    public function update(JournalEntry $entry, array $input, int $version): JournalEntry
    {
        $changes = ['body' => $this->body($input['items'])];
        if (array_key_exists('mood_checkin_id', $input)) {
            $changes['mood_checkin_id'] = $this->moodLink($input['mood_checkin_id']);
        }

        return $entry->updateVersioned($changes, $version);
    }

    /** @param list<string> $items */
    private function body(array $items): string
    {
        $clean = array_values(array_filter(array_map(fn ($i) => trim((string) $i), $items), fn ($i) => $i !== ''));
        if ($clean === [] || count($clean) > 3) {
            throw ApiException::field('validation_failed', 'items', 'Add one to three things you are grateful for.');
        }

        return (string) json_encode($clean, JSON_UNESCAPED_UNICODE);
    }

    /** Journal dates may be any past date (FR-JRN-001); future dates are rejected beyond today + 1. */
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
