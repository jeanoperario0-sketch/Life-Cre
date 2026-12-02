<?php

namespace App\Domain\Finance\Actions;

use App\Domain\Finance\Models\SavingsContribution;
use App\Domain\Finance\Models\SavingsGoal;
use App\Domain\Identity\Models\User;
use App\Domain\Shared\Errors\ApiException;
use App\Domain\Shared\Money\Amount;
use App\Domain\Shared\Time\LocalDate;
use Illuminate\Support\Facades\DB;

/** Savings goals and contributions (FR-FIN-005, US-105). Progress is computed on read. */
final class ManageSavings
{
    /** @param array<string, mixed> $input */
    public function create(User $user, array $input): SavingsGoal
    {
        return SavingsGoal::query()->create([
            'name' => trim((string) $input['name']),
            'target_amount_minor' => Amount::parse($input['target_amount'] ?? null, $user->currency, 'target_amount'),
            'currency' => $user->currency,
            'target_date' => $input['target_date'] ?? null,
        ]);
    }

    /** @param array<string, mixed> $input */
    public function update(User $user, SavingsGoal $goal, array $input): SavingsGoal
    {
        $changes = [];
        if (array_key_exists('name', $input)) {
            $changes['name'] = trim((string) $input['name']);
        }
        if (array_key_exists('target_amount', $input)) {
            $changes['target_amount_minor'] = Amount::parse($input['target_amount'], $user->currency, 'target_amount');
        }
        if (array_key_exists('target_date', $input)) {
            $changes['target_date'] = $input['target_date'];
        }

        return $goal->updateVersioned($changes, (int) $input['version']);
    }

    public function setArchived(SavingsGoal $goal, bool $archived): SavingsGoal
    {
        return $goal->updateVersioned(['archived_at' => $archived ? ($goal->archived_at ?? now()) : null], $goal->version);
    }

    /**
     * Adds a contribution (a positive amount). The goal row is locked so an archive on another device
     * cannot interleave. Not to an archived goal; not dated in the future.
     *
     * @param  array<string, mixed>  $input
     */
    public function contribute(User $user, SavingsGoal $goal, array $input): SavingsContribution
    {
        $amount = Amount::parse($input['amount'] ?? null, $user->currency);
        $today = LocalDate::today($user->time_zone);
        $date = $input['local_date'] ?? $today;
        if ($date > $today) {
            throw ApiException::field('future_date', 'local_date', "You can't record a future date.");
        }
        $note = isset($input['note']) ? trim((string) $input['note']) : null;

        return DB::transaction(function () use ($goal, $amount, $date, $note, $user) {
            $locked = SavingsGoal::query()->whereKey($goal->id)->lockForUpdate()->firstOrFail();
            if ($locked->archived_at !== null) {
                throw new ApiException('goal_archived', 'Restore this goal before adding to it.', 409);
            }

            return SavingsContribution::query()->create([
                'savings_goal_id' => $locked->id, 'amount_minor' => $amount, 'currency' => $user->currency,
                'local_date' => $date, 'note' => $note === '' ? null : $note,
            ]);
        });
    }

    /**
     * Saved totals per goal.
     *
     * @param  list<string>  $goalIds
     * @return array<string, array{saved: int, count: int}>
     */
    public function totals(array $goalIds): array
    {
        return SavingsContribution::query()->whereIn('savings_goal_id', $goalIds)->groupBy('savings_goal_id')
            ->selectRaw('savings_goal_id, sum(amount_minor) AS saved, count(*) AS n')->toBase()->get()
            ->mapWithKeys(fn ($r) => [$r->savings_goal_id => ['saved' => Amount::fromSum($r->saved), 'count' => (int) $r->n]])->all();
    }
}
