<?php

namespace App\Domain\Notifications\Reminders;

/** Registry of ReminderSource implementations, tagged `lifeos.reminder_sources`. */
final class ReminderSources
{
    /** @var array<string, ReminderSource> */
    private array $byType = [];

    /** @param iterable<ReminderSource> $sources */
    public function __construct(iterable $sources)
    {
        foreach ($sources as $source) {
            $this->byType[$source->sourceType()] = $source;
        }
    }

    public function get(string $sourceType): ?ReminderSource
    {
        return $this->byType[$sourceType] ?? null;
    }
}
