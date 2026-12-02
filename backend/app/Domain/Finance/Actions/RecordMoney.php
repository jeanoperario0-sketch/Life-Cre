<?php

namespace App\Domain\Finance\Actions;

use App\Domain\Finance\Models\Expense;
use App\Domain\Finance\Models\FinanceCategory;
use App\Domain\Finance\Models\Income;
use App\Domain\Identity\Models\User;
use App\Domain\Shared\Errors\ApiException;
use App\Domain\Shared\Money\Amount;
use App\Domain\Shared\Time\LocalDate;

/**
 * Expenses (FR-FIN-001, US-100) and income (FR-FIN-003, US-103). Every record takes the account currency
 * (A-05); the database foreign key to users(id, currency) guarantees it.
 */
final class RecordMoney
{
    public const KINDS = ['expenses' => [Expense::class, 'expense'], 'incomes' => [Income::class, 'income']];

    /** @param array<string, mixed> $input */
    public function create(string $kind, User $user, array $input): Expense|Income
    {
        [$class, $categoryKind] = self::KINDS[$kind];
        ManageCategories::ensureDefaults($user->id);

        return $class::query()->create([
            'category_id' => $this->category($categoryKind, $input['category_id']),
            'amount_minor' => Amount::parse($input['amount'] ?? null, $user->currency),
            'currency' => $user->currency,
            'local_date' => $this->date($input['local_date'] ?? null, $user->time_zone),
            'note' => self::note($input['note'] ?? null),
        ]);
    }

    /** @param array<string, mixed> $input */
    public function update(string $kind, User $user, Expense|Income $record, array $input): Expense|Income
    {
        $categoryKind = self::KINDS[$kind][1];
        $changes = [];
        if (array_key_exists('category_id', $input)) {
            $changes['category_id'] = $this->category($categoryKind, $input['category_id']);
        }
        if (array_key_exists('amount', $input)) {
            $changes['amount_minor'] = Amount::parse($input['amount'], $user->currency);
        }
        if (array_key_exists('local_date', $input)) {
            $changes['local_date'] = $this->date($input['local_date'], $user->time_zone);
        }
        if (array_key_exists('note', $input)) {
            $changes['note'] = self::note($input['note']);
        }

        return $record->updateVersioned($changes, (int) $input['version']);
    }

    private function category(string $kind, mixed $id): string
    {
        $category = is_string($id) ? FinanceCategory::query()->where('kind', $kind)->find($id) : null;

        return $category?->id ?? throw ApiException::field('validation_failed', 'category_id', 'Choose one of your categories.');
    }

    /** Any past date; not after today in the member's time zone (assumption, ADR-0021 §4). */
    private function date(?string $date, string $timeZone): string
    {
        $today = LocalDate::today($timeZone);
        if ($date === null) {
            return $today;
        }
        if ($date > $today) {
            throw ApiException::field('future_date', 'local_date', "You can't record a future date.");
        }

        return $date;
    }

    private static function note(mixed $note): ?string
    {
        $note = is_string($note) ? trim($note) : null;

        return $note === '' ? null : $note;
    }
}
