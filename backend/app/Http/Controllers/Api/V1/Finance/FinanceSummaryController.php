<?php

namespace App\Http\Controllers\Api\V1\Finance;

use App\Domain\Finance\MonthlySummary;
use App\Domain\Shared\Money\Month;
use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** FR-FIN-006 (US-102): totals for any month, the current month by default. */
final class FinanceSummaryController extends Controller
{
    public function __invoke(Request $request, MonthlySummary $summary): JsonResponse
    {
        $data = $request->validate(['month' => ['nullable', 'string']]);
        $month = isset($data['month']) ? Month::of($data['month']) : Month::current($request->user()->time_zone);

        return new JsonResponse(['data' => $summary->for($request->user(), $month)]);
    }
}
