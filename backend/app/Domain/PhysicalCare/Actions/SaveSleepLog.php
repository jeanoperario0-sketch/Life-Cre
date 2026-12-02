<?php

namespace App\Domain\PhysicalCare\Actions;

use App\Domain\Identity\Models\User;
use App\Domain\PhysicalCare\Models\SleepLog;
use App\Domain\Shared\Errors\ApiException;
use App\Domain\Shared\Time\LocalDate;
use Carbon\CarbonImmutable;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;

/**
 * FR-PHY-002 / US-022. The record belongs to the local date of waking; overlaps are rejected
 * by PostgreSQL and mapped to `sleep_overlap` (EC-13).
 */
final class SaveSleepLog
{
    /** @param array{bed_at: string, wake_at: string, quality: int, note?: string|null} $input */
    public function create(User $user, array $input): SleepLog
    {
        $log = new SleepLog;
        $log->fill($this->attributes($user, $input));

        return $this->guardOverlap(fn () => tap($log)->save());
    }

    /** @param array{bed_at: string, wake_at: string, quality: int, note?: string|null} $input */
    public function update(User $user, SleepLog $log, array $input, int $version): SleepLog
    {
        return $this->guardOverlap(fn () => $log->updateVersioned($this->attributes($user, $input), $version));
    }

    /** @return array<string, mixed> */
    private function attributes(User $user, array $input): array
    {
        $bed = CarbonImmutable::parse($input['bed_at'])->utc();
        $wake = CarbonImmutable::parse($input['wake_at'])->utc();
        if ($wake->lessThanOrEqualTo($bed)) {
            throw ApiException::field('validation_failed', 'wake_at', 'Wake-up time must be after bedtime.');
        }
        if ($wake->diffInMinutes($bed, true) > 24 * 60) {
            throw ApiException::field('validation_failed', 'wake_at', 'A sleep can be at most 24 hours long.');
        }
        if ($wake->isAfter(CarbonImmutable::now()->addMinutes(5))) {
            throw ApiException::field('future_date', 'wake_at', "You can't log sleep that hasn't happened yet.");
        }

        return [
            'bed_at' => $bed,
            'wake_at' => $wake,
            'local_date' => LocalDate::forLog(LocalDate::of($wake, $user->time_zone), $user->time_zone, 'wake_at'),
            'quality' => (int) $input['quality'],
            'note' => $input['note'] ?? null,
        ];
    }

    /** @param callable(): SleepLog $save */
    private function guardOverlap(callable $save): SleepLog
    {
        try {
            // Savepoint: a constraint error must not abort an outer transaction.
            return DB::transaction(fn () => $save());
        } catch (QueryException $e) {
            if ($e->getCode() === '23P01') {
                throw ApiException::field('sleep_overlap', 'bed_at', 'This overlaps sleep you already logged. Change the times or edit that entry.');
            }
            throw $e;
        }
    }
}
