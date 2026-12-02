<?php

namespace App\Domain\Planner;

use Carbon\CarbonImmutable;

/**
 * Next due date of a recurring task (FR-PLAN-005, 08-planning-rules §2): the first occurrence after today,
 * so finishing an overdue task never creates a backlog of past copies. Monthly steps keep the day of month
 * where it exists and use the month's last day where it does not (31 Jan → 28 Feb).
 */
final class TaskRecurrence
{
    public static function next(string $dueDate, string $recurrence, string $today): string
    {
        $due = CarbonImmutable::createFromFormat('!Y-m-d', $dueDate, 'UTC');
        $limit = CarbonImmutable::createFromFormat('!Y-m-d', $today, 'UTC');
        $step = 1;
        do {
            $next = match ($recurrence) {
                'daily' => $due->addDays($step),
                'weekly' => $due->addWeeks($step),
                'monthly' => $due->addMonthsNoOverflow($step),
            };
            $step++;
        } while ($next->lessThanOrEqualTo($limit));

        return $next->toDateString();
    }
}
