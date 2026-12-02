<?php

namespace App\Domain\Finance\Actions;

use App\Domain\Finance\Models\FinanceCategory;
use App\Domain\Shared\Errors\ApiException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** FR-FIN-002 categories and FR-FIN-003 income sources (US-101). */
final class ManageCategories
{
    /** Default sets (US-101 AC1). Expense names follow wireframe §6.2; income names are ADR-0021 §5. */
    public const DEFAULTS = [
        'expense' => ['Food', 'Transport', 'Home', 'Health', 'Other'],
        'income' => ['Salary', 'Other'],
    ];

    /** Which records each kind holds. */
    public const TABLES = ['expense' => 'expenses', 'income' => 'incomes'];

    /**
     * Creates the default categories for a kind that has none. A kind can only have none before it was
     * seeded, because the last category of a kind cannot be deleted. Idempotent.
     */
    public static function ensureDefaults(string $ownerId): void
    {
        foreach (self::DEFAULTS as $kind => $names) {
            if (DB::table('finance_categories')->where('owner_id', $ownerId)->where('kind', $kind)->exists()) {
                continue;
            }
            $now = now();
            DB::table('finance_categories')->insertOrIgnore(array_map(fn ($name, $i) => [
                'id' => (string) Str::uuid7(), 'owner_id' => $ownerId, 'kind' => $kind, 'name' => $name,
                'is_default' => true, 'position' => $i, 'created_at' => $now, 'updated_at' => $now,
            ], $names, array_keys($names)));
        }
    }

    public function create(string $kind, string $name): FinanceCategory
    {
        $name = trim($name);
        $this->assertFreeName($kind, $name, null);
        $position = (int) FinanceCategory::query()->where('kind', $kind)->max('position') + 1;

        return FinanceCategory::query()->create(['kind' => $kind, 'name' => $name, 'is_default' => false, 'position' => $position]);
    }

    public function rename(FinanceCategory $category, string $name, int $version): FinanceCategory
    {
        $name = trim($name);
        $this->assertFreeName($category->kind, $name, $category->id);

        return $category->updateVersioned(['name' => $name], $version);
    }

    /**
     * Deletes a category (US-101 AC3). Records in it move to $replacementId in the same transaction;
     * without a replacement nothing is deleted. Budgets for the deleted category are removed with it.
     *
     * @return int records moved
     */
    public function delete(FinanceCategory $category, ?string $replacementId): int
    {
        return DB::transaction(function () use ($category, $replacementId) {
            $locked = FinanceCategory::query()->whereKey($category->id)->lockForUpdate()->firstOrFail();
            if (FinanceCategory::query()->where('kind', $locked->kind)->count() <= 1) {
                throw new ApiException('last_category', 'Keep at least one category. Add another before deleting this one.', 409);
            }
            $table = self::TABLES[$locked->kind];
            $records = DB::table($table)->where('owner_id', $locked->owner_id)->where('category_id', $locked->id);
            $count = (clone $records)->count();
            if ($count > 0) {
                $what = $locked->kind === 'expense' ? ($count === 1 ? '1 expense' : "{$count} expenses") : ($count === 1 ? '1 income record' : "{$count} income records");
                if (! $replacementId) {
                    throw ApiException::field('replacement_required', 'replacement_id', "Choose a category to move {$what} to.");
                }
                $replacement = FinanceCategory::query()->where('kind', $locked->kind)->whereKeyNot($locked->id)->find($replacementId)
                    ?? throw ApiException::field('replacement_required', 'replacement_id', "Choose another of your categories to move {$what} to.");
                // Moving is an edit: bump versions so a stale edit on another device conflicts instead of restoring the old category.
                $records->update(['category_id' => $replacement->id, 'version' => DB::raw('version + 1'), 'updated_at' => now()]);
            }
            $locked->delete();

            return $count;
        });
    }

    private function assertFreeName(string $kind, string $name, ?string $exceptId): void
    {
        $taken = FinanceCategory::query()->where('kind', $kind)->whereRaw('lower(name) = lower(?)', [$name])
            ->when($exceptId, fn ($q) => $q->whereKeyNot($exceptId))->exists();
        if ($taken) {
            throw ApiException::field('validation_failed', 'name', 'You already have a category with this name.');
        }
    }
}
