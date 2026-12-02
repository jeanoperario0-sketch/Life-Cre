<?php

namespace App\Domain\MentalCare\Models;

use App\Domain\Shared\Models\OwnedModel;
use Carbon\CarbonImmutable;

/**
 * FR-MEN-001. Timing lives on the server (started_at, paused_at, paused_seconds, ended_at),
 * so a reload or another device shows the same elapsed time. Elapsed time is computed, not stored.
 */
final class FocusSession extends OwnedModel
{
    protected $table = 'focus_sessions';

    protected $fillable = ['label', 'planned_minutes', 'started_at', 'paused_at', 'paused_seconds', 'ended_at', 'local_date'];

    /** Mirrors the DB default so create responses are complete (contract: non-null). */
    protected $attributes = ['paused_seconds' => 0];

    protected function casts(): array
    {
        return [
            'started_at' => 'immutable_datetime',
            'paused_at' => 'immutable_datetime',
            'ended_at' => 'immutable_datetime',
            'local_date' => 'date:Y-m-d',
            'planned_minutes' => 'integer',
            'paused_seconds' => 'integer',
            'version' => 'integer',
        ];
    }

    public function state(): string
    {
        return match (true) {
            $this->ended_at !== null => 'ended',
            $this->paused_at !== null => 'paused',
            default => 'running',
        };
    }

    /** Focused time so far: wall time minus pauses. */
    public function elapsedSeconds(?CarbonImmutable $now = null): int
    {
        $end = $this->ended_at ?? $this->paused_at ?? ($now ?? CarbonImmutable::now());

        return max(0, $end->getTimestamp() - $this->started_at->getTimestamp() - $this->paused_seconds);
    }
}
