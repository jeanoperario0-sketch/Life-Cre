<?php

namespace App\Domain\Planner;

use App\Domain\Notifications\Reminders\ReminderSource;
use App\Domain\Planner\Actions\ManageRoutineBlocks;
use App\Domain\Planner\Models\RoutineBlock;

/** Routine block start reminders (FR-PLAN-003, FR-NOT-002). A block has no "done" state, so it is never satisfied early. */
final class RoutineBlockReminderSource implements ReminderSource
{
    public function sourceType(): string
    {
        return ManageRoutineBlocks::REMINDER_SOURCE;
    }

    public function category(): string
    {
        return 'routine_reminder';
    }

    public function module(): string
    {
        return 'habits';
    }

    public function messageKey(): string
    {
        return 'routine_block.starting';
    }

    public function link(string $sourceId): string
    {
        return '/plan';
    }

    public function isActive(string $sourceId): bool
    {
        return RoutineBlock::query()->whereKey($sourceId)->whereNull('archived_at')->exists();
    }

    public function isSatisfied(string $sourceId, string $localDate, string $timeZone): bool
    {
        return false;
    }
}
