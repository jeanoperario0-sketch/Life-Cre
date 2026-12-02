<?php

namespace App\Domain\Planner;

use App\Domain\Habits\HabitStats;
use App\Domain\Habits\HabitViews;
use App\Domain\Habits\Models\Habit;
use App\Domain\Identity\Models\User;
use App\Domain\Planner\Models\Event;
use App\Domain\Planner\Models\EventException;
use App\Domain\Planner\Models\RoutineBlock;
use App\Domain\Planner\Models\Task;
use App\Domain\Shared\Time\LocalDate;
use Carbon\CarbonImmutable;

/** Read models for the daily planner (FR-PLAN-002) and the week/month calendar (FR-PLAN-004). */
final class PlannerViews
{
    public function __construct(private readonly HabitViews $habits) {}

    /** @return array<string, mixed> US-071: groups for one local date; overdue only when the date is today. */
    public function day(User $user, string $date): array
    {
        $today = LocalDate::today($user->time_zone);
        $tasks = Task::query()->where('due_date', $date)->orderByRaw('due_time NULLS LAST')->orderBy('id')->limit(200)->get();
        $overdue = $date === $today
            ? Task::query()->where('status', 'open')->where('due_date', '<', $today)->orderBy('due_date')->orderBy('id')->limit(200)->get()
            : collect();

        return [
            'date' => $date,
            'is_today' => $date === $today,
            'overdue' => $overdue->map(fn (Task $t) => $this->task($t))->values()->all(),
            'tasks' => $tasks->map(fn (Task $t) => $this->task($t))->values()->all(),
            'habits' => $this->habitsOn($user, $date, $today),
            'blocks' => $this->blocksOn($date),
            'events' => $this->events($user, $date, $date),
        ];
    }

    /** @return array<string, mixed> FR-PLAN-004: everything with a date in [from, to]; the client groups by day. */
    public function calendar(User $user, string $from, string $to): array
    {
        return [
            'from' => $from,
            'to' => $to,
            'tasks' => Task::query()->whereBetween('due_date', [$from, $to])->orderBy('due_date')->orderByRaw('due_time NULLS LAST')->orderBy('id')->limit(1000)->get()
                ->map(fn (Task $t) => $this->task($t))->values()->all(),
            'blocks' => RoutineBlock::query()->whereNull('archived_at')->orderBy('start_time')->orderBy('id')->get()->map(fn (RoutineBlock $b) => $this->block($b))->values()->all(),
            'events' => $this->events($user, $from, $to),
        ];
    }

    /** @return list<array<string, mixed>> */
    public function blocksOn(string $date): array
    {
        $iso = HabitStats::isoDay($date);
        $previous = $iso === 1 ? 7 : $iso - 1;
        $out = [];
        foreach (RoutineBlock::query()->whereNull('archived_at')->orderBy('start_time')->orderBy('id')->get() as $b) {
            if ($b->crossesMidnight() && $b->runsOn($previous)) {
                $out[] = [...$this->block($b), 'continues_from_previous_day' => true];
            }
            if ($b->runsOn($iso)) {
                $out[] = [...$this->block($b), 'continues_from_previous_day' => false];
            }
        }
        usort($out, fn ($a, $b) => [(int) ! $a['continues_from_previous_day'], $a['start_time']] <=> [(int) ! $b['continues_from_previous_day'], $b['start_time']]);

        return $out;
    }

    /** @return list<array<string, mixed>> */
    public function events(User $user, string $from, string $to): array
    {
        $events = Event::query()->where(function ($q) use ($to) {
            // Candidates: series that started before the range end and have not ended before it began.
            $q->where(fn ($q) => $q->where('is_all_day', true)->where('start_date', '<=', $to))
                ->orWhere(fn ($q) => $q->where('is_all_day', false)->where('starts_at', '<', CarbonImmutable::createFromFormat('!Y-m-d', $to, 'UTC')->addDays(2)));
        })->where(function ($q) use ($from) {
            // A one-off event must end on or after the range start; a series must not have ended before it.
            // Without the one-off check, every past event matched and the cap below could hide events in range.
            $q->where(fn ($q) => $q->where('recurrence', 'none')->where(fn ($q) => $q
                ->where(fn ($q) => $q->where('is_all_day', true)->where('end_date', '>=', HabitStats::addDays($from, -1)))
                ->orWhere(fn ($q) => $q->where('is_all_day', false)->where('ends_at', '>=', CarbonImmutable::createFromFormat('!Y-m-d', $from, 'UTC')->subDays(2)))))
                ->orWhere(fn ($q) => $q->where('recurrence', '<>', 'none')
                    ->where(fn ($q) => $q->whereNull('recurrence_until')->orWhere('recurrence_until', '>=', HabitStats::addDays($from, -1))));
        })->orderBy('id')->limit(1000)->get();
        $exceptions = EventException::query()->whereIn('event_id', $events->pluck('id'))->get()->groupBy('event_id');

        $out = [];
        foreach ($events as $e) {
            $ex = ($exceptions[$e->id] ?? collect())->mapWithKeys(fn (EventException $x) => [$x->occurrence_date->toDateString() => [
                'is_cancelled' => $x->is_cancelled, 'title' => $x->title, 'starts_at' => $x->starts_at, 'ends_at' => $x->ends_at,
            ]])->all();
            array_push($out, ...EventOccurrences::between([
                'id' => $e->id, 'title' => $e->title, 'is_all_day' => $e->is_all_day, 'starts_at' => $e->starts_at, 'ends_at' => $e->ends_at,
                'start_date' => $e->start_date?->toDateString(), 'end_date' => $e->end_date?->toDateString(), 'time_zone' => $e->time_zone,
                'recurrence' => $e->recurrence, 'recurrence_until' => $e->recurrence_until?->toDateString(),
            ], $ex, $from, $to, $user->time_zone));
        }
        usort($out, fn ($a, $b) => [(int) ! $a['is_all_day'], $a['start_date'] ?? $a['starts_at']] <=> [(int) ! $b['is_all_day'], $b['start_date'] ?? $b['starts_at']]);

        return $out;
    }

    /** @return array{due_count: int, items: list<array{id: string, name: string, status: string}>} */
    private function habitsOn(User $user, string $date, string $today): array
    {
        $habits = Habit::query()->whereNull('archived_at')->orderBy('position')->orderBy('id')->get();
        $stats = $this->habits->stats($user, $habits);
        $items = [];
        foreach ($habits as $h) {
            $s = $stats[$h->id];
            if ($s->scheduleOn($date) === null && $date < ($s->start() ?? $date)) {
                continue;
            }
            if ($date > $today) {
                $schedule = $s->scheduleOn($today) ?? $s->scheduleOn($date);
                $planned = $schedule !== null && ($schedule['type'] !== 'weekdays' || ($schedule['mask'] & (1 << (HabitStats::isoDay($date) - 1))) !== 0);
                if ($planned) {
                    $items[] = ['id' => $h->id, 'name' => $h->name, 'status' => 'upcoming'];
                }

                continue;
            }
            $status = $s->status($date);
            if (in_array($status, ['done', 'partial', 'skipped', 'pending', 'missed', 'open'], true)) {
                $items[] = ['id' => $h->id, 'name' => $h->name, 'status' => $status];
            }
        }

        return ['due_count' => count(array_filter($items, fn ($i) => $i['status'] !== 'skipped')), 'items' => $items];
    }

    /** @return array<string, mixed> */
    private function task(Task $t): array
    {
        return [
            'id' => $t->id, 'title' => $t->title, 'due_date' => $t->due_date?->toDateString(), 'due_time' => $t->dueTime(),
            'priority' => $t->priority, 'status' => $t->status, 'recurrence' => $t->recurrence,
        ];
    }

    /** @return array<string, mixed> */
    private function block(RoutineBlock $b): array
    {
        return [
            'id' => $b->id, 'name' => $b->name, 'life_area' => $b->life_area, 'start_time' => $b->start(), 'end_time' => $b->end(),
            'weekdays' => $b->isoDays(), 'crosses_midnight' => $b->crossesMidnight(),
        ];
    }
}
