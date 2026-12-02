<?php

namespace App\Http\Controllers\Api\V1\Reports;

use App\Domain\Reports\Period;
use App\Domain\Reports\PeriodReport;
use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** FR-RPT-001 weekly report and its calendar-month variant (EC-19). Owner-scoped read model. */
final class ReportController extends Controller
{
    public function __construct(private readonly PeriodReport $reports) {}

    public function weekly(Request $request): JsonResponse
    {
        $week = $request->query('week');

        return new JsonResponse(['data' => $this->reports->for($request->user(), Period::week($request->user(), is_string($week) ? $week : null))]);
    }

    public function monthly(Request $request): JsonResponse
    {
        $month = $request->query('month');

        return new JsonResponse(['data' => $this->reports->for($request->user(), Period::month($request->user(), is_string($month) ? $month : null))]);
    }
}
