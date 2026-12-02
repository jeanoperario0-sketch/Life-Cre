<?php

namespace App\Domain\PhysicalCare\Actions;

use App\Domain\Identity\Models\User;
use App\Domain\Notifications\Reminders\ReminderRules;
use App\Domain\PhysicalCare\Models\CareRoutine;
use App\Domain\PhysicalCare\Models\CareRoutineCheck;
use App\Domain\PhysicalCare\Models\CareRoutineStep;
use App\Domain\Shared\Errors\ApiException;
use App\Domain\Shared\Time\LocalDate;
use Carbon\CarbonImmutable;
use Illuminate\Database\QueryException;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * FR-PHY-004 / US-024. Routine structure changes, ordering and daily checks.
 * Completion for a date counts the steps that existed on that date (created on or before it and not
 * archived before its end), so archiving or adding a step never rewrites past days (AC3).
 */
final class ManageCareRoutines
{
    public const REMINDER_SOURCE = 'care_routine';

    public function __construct(private readonly ReminderRules $reminders) {}

    /** @param array{name: string, time_of_day: string, weekdays: list<int>, steps: list<string>} $input */
    public function create(array $input): CareRoutine
    {
        return DB::transaction(function () use ($input) {
            $routine = new CareRoutine;
            $routine->fill([
                'name' => trim($input['name']),
                'time_of_day' => $input['time_of_day'],
                'weekdays' => CareRoutine::maskOf($input['weekdays']),
                'position' => (int) CareRoutine::query()->whereNull('archived_at')->max('position') + 1,
            ])->save();
            foreach (array_values($input['steps']) as $i => $name) {
                (new CareRoutineStep)->fill(['routine_id' => $routine->id, 'name' => trim($name), 'position' => $i])->save();
            }

            return $routine;
        });
    }

    /** @param array{name: string, time_of_day: string, weekdays: list<int>} $input */
    public function update(User $user, CareRoutine $routine, array $input, int $version): CareRoutine
    {
        $this->assertActive($routine);

        return DB::transaction(function () use ($user, $routine, $input, $version) {
            $routine = $routine->updateVersioned([
                'name' => trim($input['name']),
                'time_of_day' => $input['time_of_day'],
                'weekdays' => CareRoutine::maskOf($input['weekdays']),
            ], $version);
            $this->reminders->reschedule($user, self::REMINDER_SOURCE, $routine->id, $routine->weekdays, true);

            return $routine;
        });
    }

    /** Archived routines keep their history and stop reminding (as FR-HAB-005 does for habits). */
    public function archive(User $user, CareRoutine $routine): void
    {
        if ($routine->archived_at === null) {
            DB::transaction(function () use ($user, $routine) {
                $routine->forceFill(['archived_at' => CarbonImmutable::now()])->save();
                $this->reminders->reschedule($user, self::REMINDER_SOURCE, $routine->id, $routine->weekdays, false);
            });
        }
    }

    /** Permanent: the routine, its steps, checks and reminder rules. */
    public function delete(CareRoutine $routine): void
    {
        DB::transaction(function () use ($routine) {
            $this->reminders->deleteFor(self::REMINDER_SOURCE, $routine->id);
            $routine->delete();
        });
    }

    /**
     * FR-NOT-002: reminder times follow the routine's days, in the member's time zone.
     *
     * @param  list<string>  $times  'HH:MM'
     */
    public function setReminders(User $user, CareRoutine $routine, array $times): void
    {
        $this->assertActive($routine);
        $this->reminders->replace($user, self::REMINDER_SOURCE, $routine->id, $times, $routine->weekdays);
    }

    /** @return list<string> */
    public function reminderTimes(CareRoutine $routine): array
    {
        return $this->reminders->times(self::REMINDER_SOURCE, $routine->id);
    }

    public function addStep(CareRoutine $routine, string $name): CareRoutineStep
    {
        $this->assertActive($routine);
        $last = CareRoutineStep::query()->where('routine_id', $routine->id)->whereNull('archived_at')->max('position');
        $step = new CareRoutineStep;
        $step->fill(['routine_id' => $routine->id, 'name' => trim($name), 'position' => $last === null ? 0 : (int) $last + 1])->save();

        return $step;
    }

    public function renameStep(CareRoutineStep $step, string $name, int $version): CareRoutineStep
    {
        $this->assertStepActive($step);

        return $step->updateVersioned(['name' => trim($name)], $version);
    }

    public function archiveStep(CareRoutineStep $step): void
    {
        $this->assertStepActive($step);
        $others = CareRoutineStep::query()->where('routine_id', $step->routine_id)->whereNull('archived_at')->whereKeyNot($step->id)->count();
        if ($others === 0) {
            throw new ApiException('routine_needs_step', 'A routine needs at least one step. Archive the routine instead.', 409);
        }
        $step->forceFill(['archived_at' => CarbonImmutable::now()])->save();
    }

    /**
     * Saves a new step order (AC2). The routine's version guards against two devices reordering at once.
     *
     * @param  list<string>  $stepIds
     */
    public function reorder(CareRoutine $routine, array $stepIds, int $version): CareRoutine
    {
        $this->assertActive($routine);
        $active = CareRoutineStep::query()->where('routine_id', $routine->id)->whereNull('archived_at')->pluck('id')->all();
        if (count($stepIds) !== count(array_unique($stepIds)) || array_diff($active, $stepIds) !== [] || array_diff($stepIds, $active) !== []) {
            throw ApiException::field('invalid_step_order', 'step_ids', 'Send every current step of this routine exactly once.');
        }

        return DB::transaction(function () use ($routine, $stepIds, $version) {
            $routine = $routine->updateVersioned([], $version);
            // Two passes keep the partial unique index on (routine_id, position) satisfied mid-update.
            $offset = count($stepIds) + 1000;
            CareRoutineStep::query()->whereIn('id', $stepIds)->update(['position' => DB::raw("position + {$offset}")]);
            foreach ($stepIds as $i => $id) {
                CareRoutineStep::query()->whereKey($id)->update(['position' => $i, 'version' => DB::raw('version + 1'), 'updated_at' => now()]);
            }

            return $routine;
        });
    }

    public function check(User $user, CareRoutineStep $step, string $localDate): string
    {
        $date = LocalDate::forLog($localDate, $user->time_zone, 'local_date');
        $this->assertActive(CareRoutine::query()->findOrFail($step->routine_id));
        if (! $this->stepCountsOn($step, $date, $user->time_zone)) {
            throw ApiException::field('step_not_on_date', 'local_date', 'This step was not part of the routine on that day.');
        }
        try {
            DB::transaction(fn () => CareRoutineCheck::query()->firstOrCreate(
                ['step_id' => $step->id, 'local_date' => $date],
                ['checked_at' => CarbonImmutable::now()],
            ));
        } catch (QueryException $e) {
            if ($e->getCode() !== '23505') { // 23505: a concurrent identical check won; the result is the same
                throw $e;
            }
        }

        return $date;
    }

    public function uncheck(User $user, CareRoutineStep $step, string $localDate): string
    {
        $date = LocalDate::forLog($localDate, $user->time_zone, 'local_date');
        CareRoutineCheck::query()->where('step_id', $step->id)->where('local_date', $date)->delete();

        return $date;
    }

    /**
     * The routine as it stood on $date: its steps, which are checked, and the completion.
     *
     * @return array{steps: Collection<int, CareRoutineStep>, checked: list<string>, checked_count: int, total: int, percent: int}
     */
    public function day(CareRoutine $routine, string $date, string $timeZone): array
    {
        $steps = CareRoutineStep::query()->where('routine_id', $routine->id)->orderBy('position')->get()
            ->filter(fn (CareRoutineStep $s) => $this->stepCountsOn($s, $date, $timeZone))->values();
        $checked = CareRoutineCheck::query()->whereIn('step_id', $steps->pluck('id'))->where('local_date', $date)->pluck('step_id')->all();
        $total = $steps->count();

        return [
            'steps' => $steps,
            'checked' => $checked,
            'checked_count' => count($checked),
            'total' => $total,
            'percent' => $total === 0 ? 0 : (int) round(count($checked) * 100 / $total),
        ];
    }

    private function stepCountsOn(CareRoutineStep $step, string $date, string $timeZone): bool
    {
        if (LocalDate::of($step->created_at, $timeZone) > $date) {
            return false;
        }

        return $step->archived_at === null || LocalDate::of($step->archived_at, $timeZone) > $date;
    }

    private function assertActive(CareRoutine $routine): void
    {
        if ($routine->archived_at !== null) {
            throw new ApiException('routine_archived', 'This routine is archived.', 409);
        }
    }

    private function assertStepActive(CareRoutineStep $step): void
    {
        if ($step->archived_at !== null) {
            throw new ApiException('step_archived', 'This step has been removed.', 409);
        }
    }
}
