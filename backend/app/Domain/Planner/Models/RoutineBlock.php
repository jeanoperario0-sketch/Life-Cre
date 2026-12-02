<?php

namespace App\Domain\Planner\Models;

use App\Domain\Shared\Models\OwnedModel;

/** FR-PLAN-003. `end_time` before `start_time` means the block crosses midnight into the next day. */
final class RoutineBlock extends OwnedModel
{
    protected $table = 'routine_blocks';

    protected $fillable = ['name', 'life_area', 'start_time', 'end_time', 'weekdays', 'archived_at'];

    protected function casts(): array
    {
        return ['weekdays' => 'integer', 'archived_at' => 'immutable_datetime', 'version' => 'integer'];
    }

    public function start(): string
    {
        return substr((string) $this->start_time, 0, 5);
    }

    public function end(): string
    {
        return substr((string) $this->end_time, 0, 5);
    }

    public function crossesMidnight(): bool
    {
        return $this->end() < $this->start();
    }

    /** @return list<int> ISO weekdays */
    public function isoDays(): array
    {
        return array_values(array_filter(range(1, 7), fn (int $d) => ($this->weekdays & (1 << ($d - 1))) !== 0));
    }

    public function runsOn(int $isoDay): bool
    {
        return ($this->weekdays & (1 << ($isoDay - 1))) !== 0;
    }
}
