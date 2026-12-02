<?php

namespace App\Domain\Notifications\Reminders;

/**
 * Implemented by a feature module that owns remindable records (ADR-0002 dependency inversion).
 * Methods run inside the owner's context, so scoped queries only see that member's records.
 */
interface ReminderSource
{
    /** `reminder_rules.source_type` value. */
    public function sourceType(): string;

    /** Notification category checked against preferences (FR-NOT-003). */
    public function category(): string;

    /** `user_module_settings.module` whose visibility gates the reminder. */
    public function module(): string;

    /** Generic text key (FR-NOT-006): never member content. */
    public function messageKey(): string;

    /** In-app path to open; ids only. */
    public function link(string $sourceId): string;

    /** False once the source is archived or deleted. */
    public function isActive(string $sourceId): bool;

    /** True when there is nothing left to remind about on $localDate (FR-NOT-007). */
    public function isSatisfied(string $sourceId, string $localDate, string $timeZone): bool;
}
