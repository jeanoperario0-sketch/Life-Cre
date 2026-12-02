<?php

namespace App\Domain\Finance;

use App\Domain\Finance\Actions\ManageBudgets;
use App\Domain\Finance\Actions\ManageCategories;
use App\Domain\Finance\Models\Expense;
use App\Domain\Finance\Models\FinanceCategory;
use App\Domain\Finance\Models\Income;
use App\Domain\Identity\Models\User;
use App\Domain\Shared\Money\Amount;
use App\Domain\Shared\Money\Currency;
use App\Domain\Shared\Money\Month;
use RuntimeException;

/**
 * FR-FIN-006 monthly summary (US-102), with income (FR-FIN-003) and budgets (FR-FIN-004).
 *
 * Reconciliation: every total is the sum of its category lines, and every category line is the sum of the
 * records dated in the month. Amounts in different currencies are never added: the summary refuses to run
 * if a month holds more than one currency (the database prevents that state; this is a second guard).
 */
final class MonthlySummary
{
    public function __construct(private readonly ManageBudgets $budgets) {}

    /** @return array<string, mixed> */
    public function for(User $user, Month $month): array
    {
        ManageCategories::ensureDefaults($user->id);
        $spending = $this->section(Expense::class, 'expense', $month->first, $month->last, $user->currency);
        $income = $this->section(Income::class, 'income', $month->first, $month->last, $user->currency);

        return [
            'month' => $month->key,
            'currency' => $user->currency,
            'currency_minor_unit' => Currency::exponent($user->currency),
            'spending' => $spending,
            'income' => $income,
            'income_minus_spending_minor' => $income['total_minor'] - $spending['total_minor'],
            'budgets' => $this->budgets->forMonth($month),
        ];
    }

    /** Total spent in a month, for Today (FR-CORE-012). */
    public function spent(User $user, Month $month): int
    {
        return $this->section(Expense::class, 'expense', $month->first, $month->last, $user->currency)['total_minor'];
    }

    /**
     * Spending between two local dates, inclusive, for reports (FR-RPT-001). Same lines and reconciliation as the month.
     *
     * @return array{total_minor: int, count: int, categories: list<array<string, mixed>>}
     */
    public function spending(User $user, string $from, string $to): array
    {
        return $this->section(Expense::class, 'expense', $from, $to, $user->currency);
    }

    /**
     * @param  class-string<Expense|Income>  $class
     * @return array{total_minor: int, count: int, categories: list<array<string, mixed>>}
     */
    private function section(string $class, string $kind, string $from, string $to, string $currency): array
    {
        $rows = $class::query()->whereBetween('local_date', [$from, $to])
            ->groupBy('category_id', 'currency')
            ->selectRaw('category_id, currency, sum(amount_minor) AS total, count(*) AS n')->toBase()->get();
        if ($rows->contains(fn ($r) => $r->currency !== $currency)) {
            throw new RuntimeException('Finance records in more than one currency; refusing to add them.');
        }
        $names = FinanceCategory::query()->where('kind', $kind)->get()->keyBy('id');
        $lines = $rows->map(fn ($r) => [
            'category_id' => $r->category_id,
            'name' => $names->get($r->category_id)?->name ?? '',
            'position' => $names->get($r->category_id)?->position ?? PHP_INT_MAX,
            'amount_minor' => Amount::fromSum($r->total),
            'count' => (int) $r->n,
        ])->sortBy([['amount_minor', 'desc'], ['position', 'asc']])->values();
        $total = $lines->sum('amount_minor');

        return [
            'total_minor' => $total,
            'count' => $lines->sum('count'),
            'categories' => $lines->map(fn ($l) => [
                'category_id' => $l['category_id'], 'name' => $l['name'], 'amount_minor' => $l['amount_minor'],
                'count' => $l['count'], 'percent' => Amount::percent($l['amount_minor'], $total),
            ])->all(),
        ];
    }
}
