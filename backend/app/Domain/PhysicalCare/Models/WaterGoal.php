<?php

namespace App\Domain\PhysicalCare\Models;

use App\Domain\Shared\Models\OwnedModel;

/** FR-PHY-001 daily water goal, effective from a date so past days keep their goal (US-021 AC2). */
final class WaterGoal extends OwnedModel
{
    protected $table = 'water_goals';

    public const UPDATED_AT = null;

    protected bool $versioned = false;

    protected function casts(): array
    {
        return ['effective_from' => 'date:Y-m-d', 'daily_goal_ml' => 'integer'];
    }

    /** Goal that applied on $localDate; the configured default (P-08) when none was set. */
    public static function forDate(string $localDate): int
    {
        $goal = self::query()->where('effective_from', '<=', $localDate)->orderByDesc('effective_from')->value('daily_goal_ml');

        return (int) ($goal ?? config('lifeos.default_water_goal_ml'));
    }
}
