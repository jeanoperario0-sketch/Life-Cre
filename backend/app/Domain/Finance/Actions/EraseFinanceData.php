<?php

namespace App\Domain\Finance\Actions;

use Illuminate\Support\Facades\DB;

/**
 * Deletes every finance record of a member in one transaction (FR-FIN-007 "export, then delete").
 * Categories go too; the defaults come back on next use. Afterwards the account currency can change.
 */
final class EraseFinanceData
{
    /** Children before parents, so restrictive foreign keys never block. */
    private const TABLES = ['savings_contributions', 'savings_goals', 'budgets', 'expenses', 'incomes', 'finance_categories'];

    /** @return array<string, int> rows deleted per table */
    public function __invoke(string $ownerId): array
    {
        return DB::transaction(function () use ($ownerId) {
            $counts = [];
            foreach (self::TABLES as $table) {
                $counts[$table] = DB::table($table)->where('owner_id', $ownerId)->delete();
            }

            return $counts;
        });
    }
}
