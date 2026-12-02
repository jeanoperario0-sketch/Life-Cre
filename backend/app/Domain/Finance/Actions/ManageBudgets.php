<?php

namespace App\Domain\Finance\Actions;

use App\Domain\Finance\Models\Budget;
use App\Domain\Finance\Models\Expense;
use App\Domain\Finance\Models\FinanceCategory;
use App\Domain\Identity\Models\User;
use App\Domain\Shared\Errors\ApiException;
use App\Domain\Shared\Money\Amount;
use App\Domain\Shared\Money\Month;
use Illuminate\Support\Facades\DB;

/**
 * Monthly budgets, overall and per expense category (FR-FIN-004, US-104).
 *
 * A budget row applies from its month until a later row for the same category, so changing a budget this
 * month never changes the figures of earlier months. Spent is the sum of expenses dated inside the month.
 */
final class ManageBudgets
{
    /** @return list<array<string, mixed>> overall first, then categories by position */
    public function forMonth(Month $month): array
    {
        $rows = Budget::query()->where('effective_from_month', '<=', $month->first)
            ->orderByDesc('effective_from_month')->get()
            ->unique(fn (Budget $b) => $b->category_id ?? 'overall');
        if ($rows->isEmpty()) {
            return [];
        }
        $spent = $this->spentByCategory($month);
        $categories = FinanceCategory::query()->where('kind', 'expense')->get()->keyBy('id');

        return $rows
            ->sortBy(fn (Budget $b) => $b->category_id === null ? -1 : ($categories->get($b->category_id)?->position ?? PHP_INT_MAX))
            ->map(fn (Budget $b) => self::status($b, $b->category_id === null ? array_sum($spent) : ($spent[$b->category_id] ?? 0), $b->category_id === null ? null : $categories->get($b->category_id)?->name))
            ->values()->all();
    }

    /**
     * Sets the budget for a category (or overall when null) from $month on. The current or a later month only:
     * past months keep their figures. Updating the row of the same month needs its version.
     *
     * @param  array{category_id?: string|null, amount: mixed, month?: string|null, version?: int|null}  $input
     */
    public function set(User $user, array $input): Budget
    {
        $current = Month::current($user->time_zone);
        $month = isset($input['month']) ? Month::of($input['month']) : $current;
        if ($month->first < $current->first) {
            throw ApiException::field('validation_failed', 'month', 'Budgets apply from this month on. Past months keep their figures.');
        }
        $categoryId = $input['category_id'] ?? null;
        if ($categoryId !== null && ! FinanceCategory::query()->where('kind', 'expense')->whereKey($categoryId)->exists()) {
            throw ApiException::field('validation_failed', 'category_id', 'Choose one of your expense categories.');
        }
        $amount = Amount::parse($input['amount'] ?? null, $user->currency);

        return DB::transaction(function () use ($user, $input, $month, $categoryId, $amount) {
            $existing = Budget::query()->where('effective_from_month', $month->first)
                ->when($categoryId, fn ($q) => $q->where('category_id', $categoryId), fn ($q) => $q->whereNull('category_id'))
                ->lockForUpdate()->first();
            if ($existing) {
                if (! isset($input['version'])) {
                    throw ApiException::field('validation_failed', 'version', 'This budget already exists. Send its version to change it.');
                }

                return $existing->updateVersioned(['amount_minor' => $amount], (int) $input['version']);
            }

            return Budget::query()->create([
                'category_id' => $categoryId, 'effective_from_month' => $month->first, 'amount_minor' => $amount, 'currency' => $user->currency,
            ]);
        });
    }

    /** Removes the budget: every row for the same category (or overall), so no month shows it any more. */
    public function remove(Budget $budget): int
    {
        return Budget::query()
            ->when($budget->category_id, fn ($q) => $q->where('category_id', $budget->category_id), fn ($q) => $q->whereNull('category_id'))
            ->delete();
    }

    /** @return array<string, int> category id => spent minor units in the month */
    public function spentByCategory(Month $month): array
    {
        return Expense::query()->whereBetween('local_date', [$month->first, $month->last])
            ->groupBy('category_id')->selectRaw('category_id, sum(amount_minor) AS total')->toBase()->get()
            ->mapWithKeys(fn ($r) => [$r->category_id => Amount::fromSum($r->total)])->all();
    }

    /** @return array<string, mixed> */
    public static function status(Budget $b, int $spent, ?string $categoryName): array
    {
        return [
            'id' => $b->id,
            'category_id' => $b->category_id,
            'category_name' => $categoryName,
            'effective_from_month' => substr($b->effective_from_month->toDateString(), 0, 7),
            'amount_minor' => $b->amount_minor,
            'spent_minor' => $spent,
            'remaining_minor' => max($b->amount_minor - $spent, 0),
            'over_minor' => max($spent - $b->amount_minor, 0),
            'percent_spent' => Amount::percent($spent, $b->amount_minor),
            'state' => $spent > $b->amount_minor ? 'over' : ($spent === $b->amount_minor ? 'reached' : 'under'),
            'currency' => $b->currency,
            'version' => $b->version,
        ];
    }
}
