<?php

namespace App\Domain\Goals;

/**
 * FR-GOAL-002: whole-percent progress, capped at 100. Rounded down, so 100 % appears only when the goal is
 * actually reached (199 of 200 shows 99 %). Null when there is nothing to measure yet (no milestones).
 */
final class GoalProgress
{
    public static function milestones(int $done, int $total): ?int
    {
        return $total === 0 ? null : (int) min(100, intdiv($done * 100, $total));
    }

    public static function numeric(string|float $current, string|float $target): int
    {
        return (int) min(100, floor(((float) $current / (float) $target) * 100 + 1e-9));
    }
}
