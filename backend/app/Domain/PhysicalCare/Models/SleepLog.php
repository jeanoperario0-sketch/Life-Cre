<?php

namespace App\Domain\PhysicalCare\Models;

use App\Domain\Shared\Models\OwnedModel;

/**
 * FR-PHY-002. Duration is computed from bed_at/wake_at; overlaps are rejected by an exclusion
 * constraint in PostgreSQL (`sleep_logs_no_overlap_ex`).
 */
final class SleepLog extends OwnedModel
{
    protected $table = 'sleep_logs';

    protected $fillable = ['bed_at', 'wake_at', 'local_date', 'quality', 'note'];

    protected function casts(): array
    {
        return [
            'bed_at' => 'immutable_datetime',
            'wake_at' => 'immutable_datetime',
            'local_date' => 'date:Y-m-d',
            'quality' => 'integer',
            'version' => 'integer',
        ];
    }

    public function durationMinutes(): int
    {
        return intdiv($this->wake_at->getTimestamp() - $this->bed_at->getTimestamp(), 60);
    }
}
