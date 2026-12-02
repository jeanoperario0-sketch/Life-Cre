<?php

namespace App\Domain\Planner\Actions;

use App\Domain\Identity\Models\User;
use App\Domain\Planner\EventOccurrences;
use App\Domain\Planner\Models\Event;
use App\Domain\Planner\Models\EventException;
use App\Domain\Shared\Concurrency\VersionConflict;
use App\Domain\Shared\Errors\ApiException;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/**
 * FR-PLAN-004 / US-073. Scopes for a recurring event (08-planning-rules §5):
 * `all` edits the series; `this` writes an exception for one occurrence; `following` ends the series the day
 * before the occurrence and starts a new series from it (`previous_event_id` links them).
 */
final class ManageEvents
{
    /** @param array<string, mixed> $input */
    public function create(User $user, array $input): Event
    {
        $event = new Event;
        $event->fill([...$this->attributes($input), 'time_zone' => $user->time_zone])->save();

        return $event;
    }

    /** @param array<string, mixed> $input */
    public function update(User $user, Event $event, array $input, int $version, string $scope, ?string $occurrence): Event
    {
        if ($scope === 'all' || $event->recurrence === 'none') {
            return $event->updateVersioned($this->attributes($input), $version);
        }
        $date = $this->assertOccurrence($event, $occurrence);
        $this->assertVersion($event, $version);

        if ($scope === 'this') {
            if ($event->is_all_day || ($input['is_all_day'] ?? false)) {
                $this->exception($event, $date, ['title' => trim((string) $input['title']), 'starts_at' => null, 'ends_at' => null]);
            } else {
                $this->exception($event, $date, ['title' => trim((string) $input['title']), 'starts_at' => $input['starts_at'], 'ends_at' => $input['ends_at']]);
            }

            return $event->refresh();
        }

        // following
        if ($date === $this->firstDate($event)) {
            return $event->updateVersioned($this->attributes($input), $version);
        }

        return DB::transaction(function () use ($user, $event, $input, $date) {
            $until = $event->recurrence_until?->toDateString();
            $this->endBefore($event, $date);
            $next = new Event;
            $attributes = $this->attributes($input);
            if (! array_key_exists('recurrence_until', $input) && $attributes['recurrence'] !== 'none') {
                $attributes['recurrence_until'] = $until;
            }
            $next->fill([...$attributes, 'time_zone' => $user->time_zone, 'previous_event_id' => $event->id])->save();

            return $next;
        });
    }

    public function delete(Event $event, string $scope, ?string $occurrence): void
    {
        if ($scope === 'all' || $event->recurrence === 'none') {
            $event->delete();

            return;
        }
        $date = $this->assertOccurrence($event, $occurrence);
        if ($scope === 'this') {
            $this->exception($event, $date, ['is_cancelled' => true, 'title' => null, 'starts_at' => null, 'ends_at' => null]);

            return;
        }
        $date === $this->firstDate($event) ? $event->delete() : DB::transaction(fn () => $this->endBefore($event, $date));
    }

    public function firstDate(Event $event): string
    {
        return $event->is_all_day ? $event->start_date->toDateString() : $event->starts_at->setTimezone($event->time_zone)->toDateString();
    }

    private function endBefore(Event $event, string $date): void
    {
        $before = CarbonImmutable::createFromFormat('!Y-m-d', $date, 'UTC')->subDay()->toDateString();
        EventException::query()->where('event_id', $event->id)->where('occurrence_date', '>=', $date)->delete();
        $event->forceFill(['recurrence_until' => $before, 'version' => $event->version + 1])->save();
    }

    /** @param array<string, mixed> $values */
    private function exception(Event $event, string $date, array $values): void
    {
        DB::transaction(function () use ($event, $date, $values) {
            $row = EventException::query()->where('event_id', $event->id)->where('occurrence_date', $date)->lockForUpdate()->first() ?? new EventException;
            $row->fill(['event_id' => $event->id, 'occurrence_date' => $date, 'is_cancelled' => false, ...$values]);
            if ($row->exists) {
                $row->version += 1;
            }
            $row->save();
            $event->forceFill(['version' => $event->version + 1])->save();
        });
    }

    private function assertOccurrence(Event $event, ?string $date): string
    {
        $until = $event->recurrence_until?->toDateString();
        if ($date === null || ! EventOccurrences::isOccurrence($event->recurrence, $this->firstDate($event), $date) || ($until !== null && $date > $until)) {
            throw ApiException::field('not_an_occurrence', 'occurrence_date', 'Choose a date this event happens on.');
        }

        return $date;
    }

    private function assertVersion(Event $event, int $version): void
    {
        if ($event->version !== $version) {
            throw new VersionConflict($event);
        }
    }

    /** @param array<string, mixed> $input @return array<string, mixed> */
    private function attributes(array $input): array
    {
        $allDay = (bool) ($input['is_all_day'] ?? false);
        $recurrence = $input['recurrence'] ?? 'none';

        return [
            'title' => trim((string) $input['title']),
            'is_all_day' => $allDay,
            'start_date' => $allDay ? $input['start_date'] : null,
            'end_date' => $allDay ? ($input['end_date'] ?? $input['start_date']) : null,
            'starts_at' => $allDay ? null : CarbonImmutable::parse($input['starts_at'])->utc(),
            'ends_at' => $allDay ? null : CarbonImmutable::parse($input['ends_at'])->utc(),
            'recurrence' => $recurrence,
            'recurrence_until' => $recurrence === 'none' ? null : ($input['recurrence_until'] ?? null),
        ];
    }
}
