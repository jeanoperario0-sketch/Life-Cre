<?php

namespace App\Domain\Dashboard;

use App\Domain\EmotionalCare\Models\MoodCheckin;
use App\Domain\Finance\MonthlySummary;
use App\Domain\Habits\HabitStats;
use App\Domain\Habits\HabitViews;
use App\Domain\Habits\Models\Habit;
use App\Domain\Habits\Models\HabitCompletion;
use App\Domain\Identity\Models\User;
use App\Domain\Journal\Models\JournalEntry;
use App\Domain\PhysicalCare\Models\WaterEntry;
use App\Domain\PhysicalCare\Models\WaterGoal;
use App\Domain\Planner\Models\Task;
use App\Domain\Planner\PlannerViews;
use App\Domain\Shared\Money\Month;
use App\Domain\Shared\Time\LocalDate;
use Illuminate\Support\Facades\DB;

/**
 * FR-CORE-012 read model (contract: TodaySummary). Computed per request from PostgreSQL; never cached (ADR-0010).
 * A section is null when its area is hidden (FR-CORE-011).
 */
final class TodaySummary
{
    public function __construct(private readonly HabitViews $views, private readonly PlannerViews $planner, private readonly MonthlySummary $finance) {}

    /** Spent this calendar month in the member's time zone (wireframe §6.1, US-102). */
    private function money(User $user): array
    {
        $month = Month::current($user->time_zone);

        return ['month' => $month->key, 'spent' => ['amount_minor' => $this->finance->spent($user, $month), 'currency' => $user->currency]];
    }

    /** @return array<string, mixed> */
    public function for(User $user): array
    {
        $today = LocalDate::today($user->time_zone);
        $visible = $user->visibleModules();
        $selfCare = in_array('self_care', $visible, true);

        return [
            'local_date' => $today,
            'time_zone' => $user->time_zone,
            'habits' => in_array('habits', $visible, true) ? $this->habits($user, $today) : null,
            'plan' => in_array('habits', $visible, true) ? $this->plan($today) : null,
            'mood' => $selfCare ? ['latest' => $this->latestMood($today)] : null,
            'water' => $selfCare ? [
                'total_ml' => (int) WaterEntry::query()->where('local_date', $today)->sum('amount_ml'),
                'goal_ml' => WaterGoal::forDate($today),
            ] : null,
            'journal' => in_array('journal', $visible, true) ? [
                'entry_written' => JournalEntry::query()->where('entry_date', $today)->exists(),
                'prompt' => $this->prompt($today),
            ] : null,
            'money' => in_array('money', $visible, true) ? $this->money($user) : null,
        ];
    }

    /**
     * Habits due today (docs/architecture/08-planning-rules.md §1): scheduled day-based habits, and week-based habits
     * whose week is not met yet or that were done today. Skipped habits stay listed but do not count as due.
     *
     * @return array{due_count: int, completed_count: int, items: list<array<string, mixed>>}
     */
    private function habits(User $user, string $today): array
    {
        $habits = Habit::query()->whereNull('archived_at')->orderBy('position')->orderBy('id')->get();
        $stats = $this->views->stats($user, $habits);
        $completions = HabitCompletion::query()->where('local_date', $today)->get(['habit_id', 'count', 'completed_at'])->keyBy('habit_id');
        // Raw table read, so the owner filter is explicit (ADR-0004; Phase 13 fix: it read every account's rules).
        $times = DB::table('reminder_rules')->where('owner_id', $user->id)->where('source_type', HabitViews::REMINDER_SOURCE)->where('is_enabled', true)
            ->groupBy('source_id')->selectRaw("source_id, to_char(min(local_time), 'HH24:MI') as first_time")->pluck('first_time', 'source_id');

        $items = [];
        foreach ($habits as $habit) {
            $s = $stats[$habit->id];
            $status = $s->status($today);
            if (! in_array($status, ['done', 'partial', 'pending', 'skipped'], true)) {
                continue;
            }
            if (HabitStats::isWeekBased($s->scheduleOn($today)) && $status === 'pending') {
                $week = $s->week($today);
                if ($week['done'] >= $week['target']) {
                    continue; // week already met: nothing due today
                }
            }
            $completion = $completions[$habit->id] ?? null;
            $items[] = [
                'id' => $habit->id,
                'name' => $habit->name,
                'completion_type' => $habit->completion_type,
                'daily_target' => $habit->daily_target,
                'count' => (int) ($completion->count ?? 0),
                'status' => $status === 'pending' ? 'open' : $status,
                'scheduled_time' => $times[$habit->id] ?? null,
                'completed_at' => $completion?->completed_at?->toIso8601ZuluString(),
            ];
        }
        $due = array_filter($items, fn ($i) => $i['status'] !== 'skipped');

        return [
            'due_count' => count($due),
            'completed_count' => count(array_filter($due, fn ($i) => $i['status'] === 'done')),
            'items' => $items,
        ];
    }

    /**
     * FR-CORE-012 (R2): open tasks due today (up to 5, soonest time first), how many are overdue, and today's routine blocks.
     *
     * @return array<string, mixed>
     */
    private function plan(string $today): array
    {
        $open = Task::query()->where('status', 'open');

        return [
            'tasks' => (clone $open)->where('due_date', $today)->orderByRaw('due_time NULLS LAST')->orderBy('id')->limit(5)->get()
                ->map(fn (Task $t) => ['id' => $t->id, 'title' => $t->title, 'due_time' => $t->dueTime(), 'priority' => $t->priority])->values()->all(),
            'tasks_due_count' => (clone $open)->where('due_date', $today)->count(),
            'overdue_count' => (clone $open)->where('due_date', '<', $today)->count(),
            'blocks' => array_map(fn (array $b) => [
                'id' => $b['id'], 'name' => $b['name'], 'start_time' => $b['start_time'], 'end_time' => $b['end_time'],
                'continues_from_previous_day' => $b['continues_from_previous_day'],
            ], $this->planner->blocksOn($today)),
        ];
    }

    /** @return array{mood: int, occurred_at: string}|null */
    private function latestMood(string $today): ?array
    {
        $latest = MoodCheckin::query()->where('local_date', $today)->orderByDesc('occurred_at')->first();

        return $latest ? ['mood' => $latest->mood, 'occurred_at' => $latest->occurred_at->toIso8601ZuluString()] : null;
    }

    /** One approved prompt per local date; none until prompts are approved (OQ-13). @return array{code: string, text: string}|null */
    private function prompt(string $today): ?array
    {
        $prompts = DB::table('journal_prompts')->where('kind', 'daily')->where('is_active', true)->orderBy('code')->get(['code', 'text']);
        if ($prompts->isEmpty()) {
            return null;
        }
        $pick = $prompts[crc32($today) % $prompts->count()];

        return ['code' => $pick->code, 'text' => $pick->text];
    }
}
