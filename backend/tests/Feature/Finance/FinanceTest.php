<?php

use App\Domain\Finance\FinanceExporter;
use Database\Factories\UserFactory;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/* Phase 10 finance: FR-FIN-001..007, US-100..105, EC-08..10, EC-19, ADR-0021. */

function category(string $name, string $kind = 'expense'): string
{
    $id = collect(test()->getJson("/api/v1/finance-categories?kind={$kind}")->assertOk()->json('data'))->firstWhere('name', $name)['id'] ?? null;
    expect($id)->not->toBeNull();

    return $id;
}

function spend(string $category, string $amount, string $date, ?string $note = null): array
{
    return test()->postJson('/api/v1/expenses', ['category_id' => category($category), 'amount' => $amount, 'local_date' => $date, 'note' => $note])
        ->assertCreated()->json('data');
}

it('stores amounts as exact minor units in the account currency and refuses extra decimals (US-100)', function () {
    member(['currency' => 'USD', 'time_zone' => 'UTC']);
    $this->travelTo('2026-12-15 12:00:00');
    expect(collect($this->getJson('/api/v1/finance-categories?kind=expense')->json('data'))->pluck('name')->all())
        ->toBe(['Food', 'Transport', 'Home', 'Health', 'Other']);

    $e = spend('Food', '12.50', '2026-12-15', 'Lunch');
    expect($e)->toMatchArray(['amount_minor' => 1250, 'amount' => '12.50', 'currency' => 'USD', 'local_date' => '2026-12-15', 'note' => 'Lunch'])
        ->and($e['category']['name'])->toBe('Food')
        ->and(DB::table('expenses')->value('amount_minor'))->toBe(1250);
    expect(DB::selectOne("SELECT data_type FROM information_schema.columns WHERE table_name = 'expenses' AND column_name = 'amount_minor'")->data_type)->toBe('bigint');

    $bad = expectError($this->postJson('/api/v1/expenses', ['category_id' => category('Food'), 'amount' => '12.505']), 422, 'invalid_amount');
    expect($bad->json('error.fields.amount.0'))->toBe('USD has 2 decimal places. Enter an amount like 12.50.');
    foreach (['0', '-3', '1,5', 12.5] as $wrong) {
        expectError($this->postJson('/api/v1/expenses', ['category_id' => category('Food'), 'amount' => $wrong]), 422, 'invalid_amount');
    }
    // Default date is today; no future dates; a currency sent by the client is ignored.
    expect($this->postJson('/api/v1/expenses', ['category_id' => category('Food'), 'amount' => '1', 'currency' => 'EUR'])->assertCreated()->json('data'))
        ->toMatchArray(['local_date' => '2026-12-15', 'currency' => 'USD']);
    expectError($this->postJson('/api/v1/expenses', ['category_id' => category('Food'), 'amount' => '1', 'local_date' => '2026-12-16']), 422, 'future_date');
    expectError($this->postJson('/api/v1/expenses', ['category_id' => category('Food'), 'amount' => '1', 'note' => str_repeat('a', 1001)]), 422, 'validation_failed');
    // An income category cannot hold an expense.
    expectError($this->postJson('/api/v1/expenses', ['category_id' => category('Salary', 'income'), 'amount' => '1']), 422, 'validation_failed');
    expect(DB::table('expenses')->count())->toBe(2);
});

it('uses the currency exponent: whole yen, three-decimal dinar (US-100 AC3)', function () {
    member(['currency' => 'JPY', 'time_zone' => 'UTC']);
    expectError($this->postJson('/api/v1/expenses', ['category_id' => category('Food'), 'amount' => '12.5']), 422, 'invalid_amount')
        ->assertJsonPath('error.fields.amount.0', 'JPY has no decimal places. Enter a whole amount, like 1250.');
    expect($this->postJson('/api/v1/expenses', ['category_id' => category('Food'), 'amount' => '1250'])->json('data'))
        ->toMatchArray(['amount_minor' => 1250, 'amount' => '1250']);
    $this->getJson('/api/v1/me')->assertJsonPath('data.currency_minor_unit', 0);

    member(['currency' => 'KWD', 'time_zone' => 'UTC']);
    expect($this->postJson('/api/v1/expenses', ['category_id' => category('Food'), 'amount' => '1.234'])->json('data'))
        ->toMatchArray(['amount_minor' => 1234, 'amount' => '1.234']);
    $this->getJson('/api/v1/me')->assertJsonPath('data.currency_minor_unit', 3);
});

it('edits and deletes expenses with versions and lists them newest first by month (FR-FIN-001)', function () {
    member(['currency' => 'USD', 'time_zone' => 'UTC']);
    $this->travelTo('2026-12-20 09:00:00');
    $a = spend('Food', '5.00', '2026-11-30');
    $b = spend('Home', '7.25', '2026-12-01');
    $c = spend('Food', '1.00', '2026-12-20');
    expect(collect($this->getJson('/api/v1/expenses?month=2026-12')->json('data'))->pluck('id')->all())->toBe([$c['id'], $b['id']])
        ->and(collect($this->getJson('/api/v1/expenses?month=2026-11')->json('data'))->pluck('id')->all())->toBe([$a['id']])
        ->and(collect($this->getJson('/api/v1/expenses?category_id='.category('Food'))->json('data'))->pluck('id')->all())->toBe([$c['id'], $a['id']]);
    expectError($this->getJson('/api/v1/expenses?month=2026-13'), 422, 'validation_failed');

    $edited = $this->patchJson("/api/v1/expenses/{$b['id']}", ['amount' => '8', 'category_id' => category('Food'), 'note' => null, 'version' => 1])->assertOk()->json('data');
    expect($edited)->toMatchArray(['amount_minor' => 800, 'version' => 2])->and($edited['category']['name'])->toBe('Food');
    expectError($this->patchJson("/api/v1/expenses/{$b['id']}", ['amount' => '9', 'version' => 1]), 409, 'version_conflict');
    expectError($this->patchJson("/api/v1/expenses/{$b['id']}", ['local_date' => '2026-12-21', 'version' => 2]), 422, 'future_date');
    $this->getJson("/api/v1/expenses/{$b['id']}")->assertOk()->assertJsonPath('data.amount', '8.00');
    $this->deleteJson("/api/v1/expenses/{$b['id']}")->assertNoContent();
    $this->getJson("/api/v1/expenses/{$b['id']}")->assertNotFound();
});

it('renames, adds and deletes categories, moving records in one transaction (US-101, EC-09)', function () {
    member(['currency' => 'USD', 'time_zone' => 'UTC']);
    $this->travelTo('2026-12-10 12:00:00');
    $food = category('Food');
    foreach (range(1, 5) as $i) {
        spend('Food', "{$i}.00", '2026-12-0'.$i);
    }
    $other = category('Other');
    $this->putJson('/api/v1/budgets', ['category_id' => $food, 'amount' => '100'])->assertOk();

    $renamed = $this->patchJson("/api/v1/finance-categories/{$food}", ['name' => 'Groceries', 'version' => 1])->assertOk()->json('data');
    expect($renamed['name'])->toBe('Groceries')
        ->and($this->getJson('/api/v1/expenses')->json('data.0.category.name'))->toBe('Groceries');
    expectError($this->patchJson("/api/v1/finance-categories/{$food}", ['name' => 'home', 'version' => 2]), 422, 'validation_failed');
    expectError($this->postJson('/api/v1/finance-categories', ['kind' => 'expense', 'name' => ' ']), 422, 'validation_failed');
    $pets = $this->postJson('/api/v1/finance-categories', ['kind' => 'expense', 'name' => 'Pets'])->assertCreated()->json('data');
    expect($pets)->toMatchArray(['is_default' => false, 'position' => 5]);
    expect(collect($this->getJson('/api/v1/finance-categories?kind=expense')->json('data'))->firstWhere('id', $food)['record_count'])->toBe(5);

    // Delete refuses without a replacement, and with one of another kind or the same category.
    expectError($this->deleteJson("/api/v1/finance-categories/{$food}"), 422, 'replacement_required')
        ->assertJsonPath('error.fields.replacement_id.0', 'Choose a category to move 5 expenses to.');
    expectError($this->deleteJson("/api/v1/finance-categories/{$food}", ['replacement_id' => category('Salary', 'income')]), 422, 'replacement_required');
    expectError($this->deleteJson("/api/v1/finance-categories/{$food}", ['replacement_id' => $food]), 422, 'replacement_required');
    expect(DB::table('expenses')->where('category_id', $food)->count())->toBe(5);

    $this->deleteJson("/api/v1/finance-categories/{$food}", ['replacement_id' => $other])->assertOk()->assertJsonPath('data.moved', 5);
    expect(DB::table('expenses')->where('category_id', $other)->count())->toBe(5)
        ->and(DB::table('expenses')->where('category_id', $other)->pluck('version')->unique()->values()->all())->toBe([2])
        ->and(DB::table('finance_categories')->where('id', $food)->exists())->toBeFalse()
        ->and(DB::table('budgets')->count())->toBe(0);   // its budget goes with it
    // An empty category deletes without a replacement; the last one of a kind cannot be deleted.
    $this->deleteJson("/api/v1/finance-categories/{$pets['id']}")->assertOk()->assertJsonPath('data.moved', 0);
    $salary = category('Salary', 'income');
    $this->deleteJson('/api/v1/finance-categories/'.category('Other', 'income'))->assertOk();
    expectError($this->deleteJson("/api/v1/finance-categories/{$salary}"), 409, 'last_category');
});

it('summarises any month with totals that reconcile to the records (US-102, US-103)', function () {
    member(['currency' => 'USD', 'time_zone' => 'UTC']);
    $this->travelTo('2027-04-02 12:00:00');
    spend('Food', '10.00', '2027-03-01');
    spend('Transport', '5.00', '2027-03-31');
    spend('Food', '99.99', '2027-02-28');   // other month
    spend('Food', '0.01', '2027-04-01');    // other month
    $this->postJson('/api/v1/incomes', ['category_id' => category('Salary', 'income'), 'amount' => '1000.00', 'local_date' => '2027-03-15'])->assertCreated();

    $march = $this->getJson('/api/v1/finance/summary?month=2027-03')->assertOk()->json('data');
    expect($march['month'])->toBe('2027-03')
        ->and($march['currency'])->toBe('USD')
        ->and($march['currency_minor_unit'])->toBe(2)
        ->and($march['spending']['total_minor'])->toBe(1500)
        ->and($march['spending']['count'])->toBe(2)
        ->and($march['spending']['categories'])->toBe([
            ['category_id' => category('Food'), 'name' => 'Food', 'amount_minor' => 1000, 'count' => 1, 'percent' => 66],
            ['category_id' => category('Transport'), 'name' => 'Transport', 'amount_minor' => 500, 'count' => 1, 'percent' => 33],
        ])
        ->and($march['income']['total_minor'])->toBe(100000)
        ->and($march['income_minus_spending_minor'])->toBe(98500);

    // Reconciliation: lines add to the total, and the total equals the listed records of that month.
    $listed = collect($this->getJson('/api/v1/expenses?month=2027-03')->json('data'))->sum('amount_minor');
    expect(collect($march['spending']['categories'])->sum('amount_minor'))->toBe($march['spending']['total_minor'])
        ->and($listed)->toBe($march['spending']['total_minor']);

    $empty = $this->getJson('/api/v1/finance/summary?month=2027-01')->json('data');
    expect($empty['spending'])->toBe(['total_minor' => 0, 'count' => 0, 'categories' => []])
        ->and($empty['income_minus_spending_minor'])->toBe(0);
    expect($this->getJson('/api/v1/finance/summary')->json('data.month'))->toBe('2027-04');
    expectError($this->getJson('/api/v1/finance/summary?month=March'), 422, 'validation_failed');
});

it('reconciles exactly on many small amounts and near the largest totals', function () {
    $user = member(['currency' => 'USD', 'time_zone' => 'UTC']);
    $this->travelTo('2026-12-31 12:00:00');
    $food = category('Food');
    $rows = [];
    for ($i = 0; $i < 300; $i++) {
        $rows[] = ['id' => (string) Str::uuid7(), 'owner_id' => $user->id, 'category_id' => $food, 'amount_minor' => 10, 'currency' => 'USD', 'local_date' => '2026-12-'.str_pad((string) (1 + $i % 31), 2, '0', STR_PAD_LEFT)];
    }
    DB::table('expenses')->insert($rows);   // 300 × 0.10 = 30.00 exactly
    expect($this->getJson('/api/v1/finance/summary?month=2026-12')->json('data.spending.total_minor'))->toBe(3000);

    spend('Home', '9999999999999.99', '2026-12-31');
    spend('Home', '9999999999999.99', '2026-12-30');
    $summary = $this->getJson('/api/v1/finance/summary?month=2026-12')->json('data');
    expect($summary['spending']['total_minor'])->toBe(2 * 999_999_999_999_999 + 3000)
        ->and($summary['spending']['categories'][0]['amount_minor'])->toBe(1_999_999_999_999_998)
        ->and($summary['spending']['categories'][0]['percent'])->toBe(99);
});

it('puts records on the right side of month boundaries in the member time zone (EC-19)', function () {
    member(['currency' => 'PHP', 'time_zone' => 'Asia/Manila']);
    // 16:30 UTC on 31 Dec is 00:30 on 1 Jan in Manila.
    $this->travelTo('2026-12-31 16:30:00');
    $e = $this->postJson('/api/v1/expenses', ['category_id' => category('Food'), 'amount' => '100'])->assertCreated()->json('data');
    expect($e['local_date'])->toBe('2027-01-01')
        ->and($this->getJson('/api/v1/finance/summary')->json('data.month'))->toBe('2027-01')
        ->and($this->getJson('/api/v1/dashboard/today')->json('data.money'))->toBe(['month' => '2027-01', 'spent' => ['amount_minor' => 10000, 'currency' => 'PHP']]);
    spend('Food', '1', '2026-12-31');
    expect($this->getJson('/api/v1/finance/summary?month=2026-12')->json('data.spending.total_minor'))->toBe(100)
        ->and($this->getJson('/api/v1/finance/summary?month=2027-01')->json('data.spending.total_minor'))->toBe(10000);

    // Leap day belongs to February.
    $this->travelTo('2028-03-01 04:00:00');
    spend('Food', '2', '2028-02-29');
    spend('Food', '3', '2028-03-01');
    expect($this->getJson('/api/v1/finance/summary?month=2028-02')->json('data.spending.total_minor'))->toBe(200)
        ->and($this->getJson('/api/v1/finance/summary?month=2028-03')->json('data.spending.total_minor'))->toBe(300);
    expectError($this->postJson('/api/v1/expenses', ['category_id' => category('Food'), 'amount' => '1', 'local_date' => '2027-02-29']), 422, 'validation_failed');
});

it('tracks budgets per month with spent, left and over, resetting each month (US-104)', function () {
    member(['currency' => 'USD', 'time_zone' => 'UTC']);
    $this->travelTo('2026-11-20 12:00:00');
    $overall = $this->putJson('/api/v1/budgets', ['category_id' => null, 'amount' => '300'])->assertOk()->json('data');
    expect($overall)->toMatchArray(['category_id' => null, 'effective_from_month' => '2026-11', 'amount_minor' => 30000, 'spent_minor' => 0, 'state' => 'under']);
    spend('Food', '240', '2026-11-05');
    $nov = $this->getJson('/api/v1/budgets?month=2026-11')->json('data.0');
    expect($nov)->toMatchArray(['spent_minor' => 24000, 'remaining_minor' => 6000, 'over_minor' => 0, 'percent_spent' => 80, 'state' => 'under']);
    spend('Home', '80', '2026-11-06');
    expect($this->getJson('/api/v1/budgets?month=2026-11')->json('data.0'))->toMatchArray(['spent_minor' => 32000, 'remaining_minor' => 0, 'over_minor' => 2000, 'percent_spent' => 106, 'state' => 'over']);

    // A category budget counts only that category; the summary carries the same figures.
    $food = $this->putJson('/api/v1/budgets', ['category_id' => category('Food'), 'amount' => '240'])->assertOk()->json('data');
    expect($food)->toMatchArray(['category_name' => 'Food', 'spent_minor' => 24000, 'state' => 'reached']);
    $summary = $this->getJson('/api/v1/finance/summary?month=2026-11')->json('data');
    expect(collect($summary['budgets'])->pluck('category_name')->all())->toBe([null, 'Food'])
        ->and($summary['budgets'][1]['spent_minor'])->toBe(collect($summary['spending']['categories'])->firstWhere('name', 'Food')['amount_minor'])
        ->and($summary['budgets'][0]['spent_minor'])->toBe($summary['spending']['total_minor']);

    // New month: spending resets, the budget carries on. Raising it in December leaves November as it was.
    $this->travelTo('2026-12-01 00:05:00');
    expect($this->getJson('/api/v1/budgets')->json('data.0'))->toMatchArray(['amount_minor' => 30000, 'spent_minor' => 0, 'remaining_minor' => 30000]);
    expectError($this->putJson('/api/v1/budgets', ['category_id' => null, 'amount' => '400', 'month' => '2026-11']), 422, 'validation_failed');
    $this->putJson('/api/v1/budgets', ['category_id' => null, 'amount' => '400'])->assertOk()->assertJsonPath('data.effective_from_month', '2026-12');
    expect($this->getJson('/api/v1/budgets?month=2026-11')->json('data.0.amount_minor'))->toBe(30000)
        ->and($this->getJson('/api/v1/budgets?month=2026-12')->json('data.0.amount_minor'))->toBe(40000)
        ->and($this->getJson('/api/v1/budgets?month=2026-10')->json('data'))->toBe([]);
    // Same month again needs the version.
    $dec = $this->getJson('/api/v1/budgets')->json('data.0');
    expectError($this->putJson('/api/v1/budgets', ['category_id' => null, 'amount' => '500']), 422, 'validation_failed');
    expectError($this->putJson('/api/v1/budgets', ['category_id' => null, 'amount' => '500', 'version' => 9]), 409, 'version_conflict');
    $this->putJson('/api/v1/budgets', ['category_id' => null, 'amount' => '500', 'version' => $dec['version']])->assertOk()->assertJsonPath('data.amount_minor', 50000);
    expectError($this->putJson('/api/v1/budgets', ['category_id' => category('Salary', 'income'), 'amount' => '5']), 422, 'validation_failed');

    // Removing a budget removes it from every month.
    $this->deleteJson("/api/v1/budgets/{$dec['id']}")->assertOk()->assertJsonPath('data.removed', 2);
    expect(collect($this->getJson('/api/v1/budgets?month=2026-11')->json('data'))->pluck('category_name')->all())->toBe(['Food']);
});

it('computes savings progress from contributions and recomputes on delete (US-105)', function () {
    member(['currency' => 'USD', 'time_zone' => 'UTC']);
    $this->travelTo('2026-12-10 12:00:00');
    $goal = $this->postJson('/api/v1/savings-goals', ['name' => 'Emergency fund', 'target_amount' => '1000', 'target_date' => '2027-06-30'])->assertCreated()->json('data');
    expect($goal)->toMatchArray(['target_amount_minor' => 100000, 'target_amount' => '1000.00', 'saved_minor' => 0, 'percent' => 0, 'reached' => false]);

    $this->postJson("/api/v1/savings-goals/{$goal['id']}/contributions", ['amount' => '150'])->assertCreated();
    $after = $this->postJson("/api/v1/savings-goals/{$goal['id']}/contributions", ['amount' => '100', 'local_date' => '2026-12-01', 'note' => 'Bonus'])->assertCreated()->json('data');
    expect($after)->toMatchArray(['saved_minor' => 25000, 'remaining_minor' => 75000, 'percent' => 25, 'contribution_count' => 2])
        ->and(collect($after['contributions'])->sum('amount_minor'))->toBe($after['saved_minor']);
    expectError($this->postJson("/api/v1/savings-goals/{$goal['id']}/contributions", ['amount' => '0']), 422, 'invalid_amount');
    expectError($this->postJson("/api/v1/savings-goals/{$goal['id']}/contributions", ['amount' => '1', 'local_date' => '2026-12-11']), 422, 'future_date');

    $this->deleteJson('/api/v1/savings-contributions/'.$after['contributions'][0]['id'])->assertNoContent();
    expect($this->getJson("/api/v1/savings-goals/{$goal['id']}")->json('data'))->toMatchArray(['saved_minor' => 10000, 'percent' => 10]);

    // Over the target: percent caps at 100, the saved amount stays exact.
    $this->postJson("/api/v1/savings-goals/{$goal['id']}/contributions", ['amount' => '950'])->assertCreated();
    expect($this->getJson('/api/v1/savings-goals')->json('data.0'))->toMatchArray(['saved_minor' => 105000, 'remaining_minor' => 0, 'percent' => 100, 'reached' => true]);

    $this->patchJson("/api/v1/savings-goals/{$goal['id']}", ['target_amount' => '2000', 'version' => 1])->assertOk()->assertJsonPath('data.percent', 52);
    $this->postJson("/api/v1/savings-goals/{$goal['id']}/archive")->assertOk();
    expect($this->getJson('/api/v1/savings-goals')->json('data'))->toBe([]);
    expectError($this->postJson("/api/v1/savings-goals/{$goal['id']}/contributions", ['amount' => '1']), 409, 'goal_archived');
    $this->postJson("/api/v1/savings-goals/{$goal['id']}/restore")->assertOk()->assertJsonPath('data.archived_at', null);
    $this->deleteJson("/api/v1/savings-goals/{$goal['id']}")->assertNoContent();
    expect(DB::table('savings_contributions')->count())->toBe(0);
});

it('refuses a currency change while money records exist and allows it after erasing them (FR-FIN-007, EC-10)', function () {
    $user = member(['currency' => 'USD', 'time_zone' => 'UTC']);
    // No money records yet: the currency can change.
    $this->patchJson('/api/v1/me', ['currency' => 'EUR', 'version' => 1])->assertOk()->assertJsonPath('data.currency', 'EUR');
    $this->actingAs($user->fresh());   // a real request loads the user again
    spend('Food', '3.00', now()->toDateString());

    expectError($this->patchJson('/api/v1/me', ['currency' => 'USD', 'version' => 2]), 422, 'currency_locked')
        ->assertJsonPath('error.fields.currency.0', 'Your money records are in EUR. To use another currency, export your data, then delete your money records.');
    $this->patchJson('/api/v1/me', ['currency' => 'EUR', 'display_name' => 'Sam', 'version' => 2])->assertOk();   // same currency is fine
    // The database refuses too, whatever the code path.
    expect(fn () => DB::transaction(fn () => DB::table('users')->where('id', auth()->id())->update(['currency' => 'GBP'])))->toThrow(QueryException::class);
    // Codes without a minor unit are not account currencies.
    expectError($this->patchJson('/api/v1/me', ['currency' => 'XAU', 'version' => 3]), 422, 'validation_failed');

    expectError($this->postJson('/api/v1/finance/erase', ['current_password' => 'wrong']), 422, 'validation_failed');
    expect(DB::table('expenses')->count())->toBe(1);
    $this->postJson('/api/v1/finance/erase', ['current_password' => UserFactory::PASSWORD])->assertOk()
        ->assertJsonPath('data.deleted.expenses', 1)->assertJsonPath('data.deleted.finance_categories', 7);
    $this->patchJson('/api/v1/me', ['currency' => 'JPY', 'version' => 3])->assertOk()->assertJsonPath('data.currency_minor_unit', 0);
    $this->actingAs($user->fresh());
    expect($this->postJson('/api/v1/expenses', ['category_id' => category('Food'), 'amount' => '500'])->assertCreated()->json('data'))->toMatchArray(['amount' => '500', 'currency' => 'JPY']);
    expect($this->getJson('/api/v1/finance-categories?kind=expense')->json('data'))->toHaveCount(5);
});

it('never adds amounts in different currencies', function () {
    $user = member(['currency' => 'USD', 'time_zone' => 'UTC']);
    spend('Food', '1.00', now()->toDateString());
    $row = fn () => ['id' => (string) Str::uuid7(), 'owner_id' => $user->id, 'category_id' => category('Food'), 'amount_minor' => 100, 'currency' => 'EUR', 'local_date' => now()->toDateString()];
    // A record in another currency than the account cannot be stored.
    expect(fn () => DB::transaction(fn () => DB::table('expenses')->insert($row())))->toThrow(QueryException::class);
    // If it ever happened (constraint dropped by hand), the summary refuses instead of adding.
    DB::statement('ALTER TABLE expenses DROP CONSTRAINT expenses_owner_id_currency_fkey');
    DB::table('expenses')->insert($row());
    $this->withoutExceptionHandling();
    expect(fn () => $this->getJson('/api/v1/finance/summary'))->toThrow(RuntimeException::class, 'more than one currency');
});

it("keeps member A's money records away from member B", function () {
    member(['currency' => 'USD', 'time_zone' => 'UTC']);
    $food = category('Food');
    $expense = spend('Food', '4.00', now()->toDateString(), 'private note');
    $income = $this->postJson('/api/v1/incomes', ['category_id' => category('Salary', 'income'), 'amount' => '9'])->json('data');
    $budget = $this->putJson('/api/v1/budgets', ['category_id' => null, 'amount' => '50'])->json('data');
    $goal = $this->postJson('/api/v1/savings-goals', ['name' => 'Trip', 'target_amount' => '500'])->json('data');
    $contribution = $this->postJson("/api/v1/savings-goals/{$goal['id']}/contributions", ['amount' => '5'])->json('data.contributions.0');

    member(['currency' => 'USD', 'time_zone' => 'UTC']);
    $this->getJson("/api/v1/expenses/{$expense['id']}")->assertNotFound();
    $this->patchJson("/api/v1/expenses/{$expense['id']}", ['amount' => '1', 'version' => 1])->assertNotFound();
    $this->deleteJson("/api/v1/expenses/{$expense['id']}")->assertNotFound();
    $this->getJson("/api/v1/incomes/{$income['id']}")->assertNotFound();
    $this->patchJson("/api/v1/incomes/{$income['id']}", ['amount' => '1', 'version' => 1])->assertNotFound();
    $this->deleteJson("/api/v1/incomes/{$income['id']}")->assertNotFound();
    $this->patchJson("/api/v1/finance-categories/{$food}", ['name' => 'Mine', 'version' => 1])->assertNotFound();
    $this->deleteJson("/api/v1/finance-categories/{$food}")->assertNotFound();
    $this->deleteJson("/api/v1/budgets/{$budget['id']}")->assertNotFound();
    $this->getJson("/api/v1/savings-goals/{$goal['id']}")->assertNotFound();
    $this->patchJson("/api/v1/savings-goals/{$goal['id']}", ['name' => 'x', 'version' => 1])->assertNotFound();
    $this->postJson("/api/v1/savings-goals/{$goal['id']}/archive")->assertNotFound();
    $this->postJson("/api/v1/savings-goals/{$goal['id']}/restore")->assertNotFound();
    $this->postJson("/api/v1/savings-goals/{$goal['id']}/contributions", ['amount' => '1'])->assertNotFound();
    $this->deleteJson("/api/v1/savings-goals/{$goal['id']}")->assertNotFound();
    $this->deleteJson("/api/v1/savings-contributions/{$contribution['id']}")->assertNotFound();
    // Another member's category id is never usable: not for a record, a budget or a replacement.
    expectError($this->postJson('/api/v1/expenses', ['category_id' => $food, 'amount' => '1']), 422, 'validation_failed');
    expectError($this->putJson('/api/v1/budgets', ['category_id' => $food, 'amount' => '1']), 422, 'validation_failed');
    spend('Food', '1', now()->toDateString());
    expectError($this->deleteJson('/api/v1/finance-categories/'.category('Food'), ['replacement_id' => $food]), 422, 'replacement_required');
    // Lists and totals contain only B's own records.
    expect($this->getJson('/api/v1/expenses')->json('data'))->toHaveCount(1)
        ->and($this->getJson('/api/v1/incomes')->json('data'))->toBe([])
        ->and($this->getJson('/api/v1/budgets')->json('data'))->toBe([])
        ->and($this->getJson('/api/v1/savings-goals')->json('data'))->toBe([])
        ->and($this->getJson('/api/v1/finance/summary')->json('data.spending.total_minor'))->toBe(100)
        ->and($this->getJson('/api/v1/finance/summary')->json('data.income.total_minor'))->toBe(0);
    // B erasing their money data leaves A's untouched.
    $this->postJson('/api/v1/finance/erase', ['current_password' => UserFactory::PASSWORD])->assertOk();
    expect(DB::table('expenses')->where('id', $expense['id'])->exists())->toBeTrue()
        ->and(DB::table('savings_goals')->where('id', $goal['id'])->exists())->toBeTrue()
        ->and(DB::table('finance_categories')->where('id', $food)->exists())->toBeTrue();
});

it('shows spent this month on Today only when Money is visible', function () {
    member(['currency' => 'USD', 'time_zone' => 'UTC']);
    $this->travelTo('2026-12-02 08:00:00');
    expect($this->getJson('/api/v1/dashboard/today')->json('data.money'))->toBe(['month' => '2026-12', 'spent' => ['amount_minor' => 0, 'currency' => 'USD']]);
    spend('Food', '12.30', '2026-12-01');
    spend('Food', '9.99', '2026-11-30');
    expect($this->getJson('/api/v1/dashboard/today')->json('data.money.spent.amount_minor'))->toBe(1230);
    $this->putJson('/api/v1/me/modules', ['visible_modules' => ['self_care', 'habits', 'journal']])->assertOk();
    expect($this->getJson('/api/v1/dashboard/today')->json('data.money'))->toBeNull();
});

it('keeps money notes out of error responses', function () {
    member(['currency' => 'USD', 'time_zone' => 'UTC']);
    $secret = 'Therapist co-pay TOPSECRET-'.Str::random(8);
    $r = $this->postJson('/api/v1/expenses', ['category_id' => category('Health'), 'amount' => '12.505', 'note' => $secret]);
    $r2 = $this->postJson('/api/v1/expenses', ['category_id' => category('Health'), 'amount' => '12', 'note' => $secret.str_repeat('x', 1000)]);
    $r->assertStatus(422);
    $r2->assertStatus(422);
    expect($r->getContent())->not->toContain('TOPSECRET')->and($r2->getContent())->not->toContain('TOPSECRET');
});

it('exports finance records with exact and decimal amounts, category names, and formula-safe CSV', function () {
    $user = member(['currency' => 'USD', 'time_zone' => 'UTC']);
    $this->travelTo('2026-12-02 08:00:00');
    spend('Food', '12.50', '2026-12-01', '=HYPERLINK("http://x")');
    $this->putJson('/api/v1/budgets', ['category_id' => category('Food'), 'amount' => '300'])->assertOk();
    $goal = $this->postJson('/api/v1/savings-goals', ['name' => 'Trip', 'target_amount' => '1000.05'])->json('data.id');
    $this->postJson("/api/v1/savings-goals/{$goal}/contributions", ['amount' => '0.05'])->assertCreated();

    $files = app(FinanceExporter::class)->export($user->id);
    expect(array_keys($files))->toContain('expenses.json', 'expenses.csv', 'incomes.json', 'budgets.json', 'savings_goals.json', 'savings_contributions.json', 'finance_categories.json');
    $expense = json_decode($files['expenses.json'], true)[0];
    expect($expense)->toMatchArray(['local_date' => '2026-12-01', 'category' => 'Food', 'amount' => '12.50', 'amount_minor' => 1250, 'currency' => 'USD'])
        ->and(json_decode($files['budgets.json'], true)[0])->toMatchArray(['category' => 'Food', 'effective_from_month' => '2026-12', 'amount' => '300.00', 'amount_minor' => 30000])
        ->and(json_decode($files['savings_goals.json'], true)[0])->toMatchArray(['name' => 'Trip', 'target_amount' => '1000.05', 'target_amount_minor' => 100005])
        ->and(json_decode($files['savings_contributions.json'], true)[0])->toMatchArray(['savings_goal' => 'Trip', 'amount' => '0.05', 'amount_minor' => 5]);
    // A note that a spreadsheet would run as a formula is neutralised in CSV; JSON keeps it as written.
    expect($files['expenses.csv'])->toContain('"\'=HYPERLINK(""http://x"")"')
        ->and($expense['note'])->toBe('=HYPERLINK("http://x")');
});
