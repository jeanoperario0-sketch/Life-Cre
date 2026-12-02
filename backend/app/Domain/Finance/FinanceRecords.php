<?php

namespace App\Domain\Finance;

use Illuminate\Support\Facades\DB;

/** Whether a member holds any record with an amount in the account currency (FR-FIN-007). */
final class FinanceRecords
{
    public const MONEY_TABLES = ['expenses', 'incomes', 'budgets', 'savings_goals', 'savings_contributions'];

    public static function exist(string $ownerId): bool
    {
        foreach (self::MONEY_TABLES as $table) {
            if (DB::table($table)->where('owner_id', $ownerId)->exists()) {
                return true;
            }
        }

        return false;
    }
}
