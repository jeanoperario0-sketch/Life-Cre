<?php

namespace App\Http\Controllers\Api\V1\Finance;

use App\Domain\Finance\Actions\ManageBudgets;
use App\Domain\Finance\Models\Budget;
use App\Domain\Finance\Models\FinanceCategory;
use App\Domain\Shared\Money\Month;
use App\Http\Controllers\Controller;
use App\Http\Requests\Finance\BudgetRequest;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;

/** FR-FIN-004 (US-104). */
final class BudgetController extends Controller
{
    public function __construct(private readonly ManageBudgets $budgets) {}

    public function index(Request $request): JsonResponse
    {
        $data = $request->validate(['month' => ['nullable', 'string']]);
        $month = isset($data['month']) ? Month::of($data['month']) : Month::current($request->user()->time_zone);

        return new JsonResponse(['data' => $this->budgets->forMonth($month), 'meta' => ['month' => $month->key]]);
    }

    /** Sets a budget from a month on (default this month). Returns its status for that month. */
    public function upsert(BudgetRequest $request): JsonResponse
    {
        $budget = $this->budgets->set($request->user(), $request->validated());
        $month = Month::containing($budget->effective_from_month->toDateString());
        $spent = $this->budgets->spentByCategory($month);
        $name = $budget->category_id ? FinanceCategory::query()->find($budget->category_id)?->name : null;

        return new JsonResponse(['data' => ManageBudgets::status($budget, $budget->category_id ? ($spent[$budget->category_id] ?? 0) : array_sum($spent), $name)]);
    }

    /** Removes the budget for this category (or overall) in every month. */
    public function destroy(string $id): JsonResponse
    {
        $budget = Budget::query()->findOrFail($id);
        Gate::authorize('delete', $budget);

        return new JsonResponse(['data' => ['removed' => $this->budgets->remove($budget)]]);
    }
}
