<?php

namespace App\Domain\PhysicalCare\Models;

use App\Domain\Shared\Models\OwnedModel;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** FR-PHY-004 self-care routine (skincare, hygiene…). `weekdays` is the ISO bitmask (ERD §1.5). */
final class CareRoutine extends OwnedModel
{
    protected $table = 'care_routines';

    public const TIMES_OF_DAY = ['morning', 'midday', 'evening', 'night', 'any'];

    protected $fillable = ['name', 'time_of_day', 'weekdays', 'position', 'archived_at'];

    protected function casts(): array
    {
        return ['weekdays' => 'integer', 'position' => 'integer', 'archived_at' => 'immutable_datetime', 'version' => 'integer'];
    }

    public function steps(): HasMany
    {
        return $this->hasMany(CareRoutineStep::class, 'routine_id')->orderBy('position');
    }

    /** @param list<int> $isoDays 1 = Monday … 7 = Sunday */
    public static function maskOf(array $isoDays): int
    {
        return array_reduce(array_unique($isoDays), fn (int $m, int $d) => $m | (1 << ($d - 1)), 0);
    }

    /** @return list<int> */
    public function isoDays(): array
    {
        return array_values(array_filter(range(1, 7), fn (int $d) => ($this->weekdays & (1 << ($d - 1))) !== 0));
    }

    public function scheduledOn(string $localDate): bool
    {
        $iso = (int) date('N', strtotime($localDate.' 12:00:00 UTC'));

        return ($this->weekdays & (1 << ($iso - 1))) !== 0;
    }
}
