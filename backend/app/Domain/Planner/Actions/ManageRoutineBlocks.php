<?php

namespace App\Domain\Planner\Actions;

use App\Domain\Identity\Models\User;
use App\Domain\Notifications\Reminders\ReminderRules;
use App\Domain\Planner\Models\RoutineBlock;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/** FR-PLAN-003 / US-072. Reminders fire at the block's start time on its days (FR-NOT-002). */
final class ManageRoutineBlocks
{
    public const REMINDER_SOURCE = 'routine_block';

    public function __construct(private readonly ReminderRules $reminders) {}

    /** @param array{name: string, life_area?: ?string, start_time: string, end_time: string, weekdays: list<int>} $input */
    public function create(array $input): RoutineBlock
    {
        $block = new RoutineBlock;
        $block->fill($this->attributes($input))->save();

        return $block;
    }

    public function update(User $user, RoutineBlock $block, array $input, int $version): RoutineBlock
    {
        return DB::transaction(function () use ($user, $block, $input, $version) {
            $block = $block->updateVersioned($this->attributes($input), $version);
            // Reminders follow the block's start time and days.
            $this->reminders->replace($user, self::REMINDER_SOURCE, $block->id, $this->reminders->times(self::REMINDER_SOURCE, $block->id) ? [$block->start()] : [], $block->weekdays, $block->archived_at === null);

            return $block;
        });
    }

    public function setReminder(User $user, RoutineBlock $block, bool $on): void
    {
        $this->reminders->replace($user, self::REMINDER_SOURCE, $block->id, $on ? [$block->start()] : [], $block->weekdays, $block->archived_at === null);
    }

    public function hasReminder(RoutineBlock $block): bool
    {
        return $this->reminders->times(self::REMINDER_SOURCE, $block->id) !== [];
    }

    public function archive(User $user, RoutineBlock $block, bool $archived): RoutineBlock
    {
        return DB::transaction(function () use ($user, $block, $archived) {
            $block->forceFill(['archived_at' => $archived ? ($block->archived_at ?? CarbonImmutable::now()) : null])->save();
            $this->reminders->reschedule($user, self::REMINDER_SOURCE, $block->id, $block->weekdays, ! $archived);

            return $block;
        });
    }

    public function delete(RoutineBlock $block): void
    {
        DB::transaction(function () use ($block) {
            $this->reminders->deleteFor(self::REMINDER_SOURCE, $block->id);
            $block->delete();
        });
    }

    /** @return array<string, mixed> */
    private function attributes(array $input): array
    {
        $area = isset($input['life_area']) ? trim((string) $input['life_area']) : '';

        return [
            'name' => trim((string) $input['name']),
            'life_area' => $area === '' ? null : $area,
            'start_time' => $input['start_time'],
            'end_time' => $input['end_time'],
            'weekdays' => array_reduce(array_unique($input['weekdays']), fn (int $m, int $d) => $m | (1 << ($d - 1)), 0),
        ];
    }
}
