<?php

namespace App\Domain\Finance;

use App\Domain\Privacy\Csv;
use App\Domain\Shared\Contracts\UserDataExporter;
use App\Domain\Shared\Money\Amount;
use Illuminate\Support\Facades\DB;

/**
 * Finance export (FR-CORE-013, ADR-0013). Every amount appears twice: `amount_minor` (exact integer of the
 * currency's minor unit) and `amount` (the same value as a decimal string, for spreadsheets), always with
 * its ISO 4217 currency code. Category names are included so the files read on their own.
 */
final class FinanceExporter implements UserDataExporter
{
    public function section(): string
    {
        return 'finance';
    }

    public function tables(): array
    {
        return ['finance_categories', 'expenses', 'incomes', 'budgets', 'savings_goals', 'savings_contributions'];
    }

    public function export(string $ownerId): array
    {
        $categories = DB::table('finance_categories')->where('owner_id', $ownerId)->orderBy('kind')->orderBy('position')->get();
        $names = $categories->pluck('name', 'id');
        $money = fn (object $r, string $column = 'amount_minor') => Amount::decimal((int) $r->{$column}, $r->currency);

        $records = fn (string $table) => DB::table($table)->where('owner_id', $ownerId)->orderBy('local_date')->orderBy('id')->get()
            ->map(fn ($r) => [
                'id' => $r->id, 'local_date' => $r->local_date, 'category' => $names[$r->category_id] ?? null,
                'amount' => $money($r), 'amount_minor' => (int) $r->amount_minor, 'currency' => $r->currency,
                'note' => $r->note, 'created_at' => $r->created_at, 'updated_at' => $r->updated_at,
            ])->all();
        $goals = DB::table('savings_goals')->where('owner_id', $ownerId)->orderBy('created_at')->get();
        $goalNames = $goals->pluck('name', 'id');

        $files = [
            'finance_categories' => $categories->map(fn ($c) => ['id' => $c->id, 'kind' => $c->kind, 'name' => $c->name, 'is_default' => (bool) $c->is_default, 'position' => (int) $c->position])->all(),
            'expenses' => $records('expenses'),
            'incomes' => $records('incomes'),
            'budgets' => DB::table('budgets')->where('owner_id', $ownerId)->orderBy('effective_from_month')->get()->map(fn ($b) => [
                'id' => $b->id, 'category' => $b->category_id ? ($names[$b->category_id] ?? null) : 'Overall',
                'effective_from_month' => substr((string) $b->effective_from_month, 0, 7),
                'amount' => $money($b), 'amount_minor' => (int) $b->amount_minor, 'currency' => $b->currency,
            ])->all(),
            'savings_goals' => $goals->map(fn ($g) => [
                'id' => $g->id, 'name' => $g->name, 'target_amount' => $money($g, 'target_amount_minor'),
                'target_amount_minor' => (int) $g->target_amount_minor, 'currency' => $g->currency,
                'target_date' => $g->target_date, 'archived_at' => $g->archived_at,
            ])->all(),
            'savings_contributions' => DB::table('savings_contributions')->where('owner_id', $ownerId)->orderBy('local_date')->orderBy('id')->get()->map(fn ($c) => [
                'id' => $c->id, 'savings_goal' => $goalNames[$c->savings_goal_id] ?? null, 'local_date' => $c->local_date,
                'amount' => $money($c), 'amount_minor' => (int) $c->amount_minor, 'currency' => $c->currency, 'note' => $c->note,
            ])->all(),
        ];

        $out = [];
        foreach ($files as $name => $rows) {
            $out["{$name}.json"] = (string) json_encode($rows, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
            $out["{$name}.csv"] = self::csv($rows);
        }

        return $out;
    }

    /** @param list<array<string, mixed>> $rows */
    private static function csv(array $rows): string
    {
        // Phase 13: one writer with formula escaping for every export file.
        return Csv::write($rows);
    }
}
