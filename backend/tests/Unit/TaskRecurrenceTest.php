<?php

use App\Domain\Planner\TaskRecurrence;

/** FR-PLAN-005, 08-planning-rules §2. */
it('moves to the next occurrence after today, never into the past', function (string $due, string $rule, string $today, string $next) {
    expect(TaskRecurrence::next($due, $rule, $today))->toBe($next);
})->with([
    'daily, done on time' => ['2026-12-02', 'daily', '2026-12-02', '2026-12-03'],
    'daily, done early' => ['2026-12-05', 'daily', '2026-12-02', '2026-12-06'],
    'daily, five days overdue: no backlog' => ['2026-11-27', 'daily', '2026-12-02', '2026-12-03'],
    'weekly keeps the weekday (US-070 AC4)' => ['2026-11-30', 'weekly', '2026-12-02', '2026-12-07'],
    'weekly, three weeks overdue' => ['2026-11-09', 'weekly', '2026-12-02', '2026-12-07'],
    'monthly' => ['2026-12-15', 'monthly', '2026-12-15', '2027-01-15'],
    'monthly from the 31st clamps to February' => ['2027-01-31', 'monthly', '2027-01-31', '2027-02-28'],
    'monthly across a leap year' => ['2028-01-31', 'monthly', '2028-02-01', '2028-02-29'],
    'monthly overdue skips to the next future month' => ['2026-09-10', 'monthly', '2026-12-02', '2026-12-10'],
]);
