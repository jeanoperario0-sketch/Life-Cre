<?php

namespace App\Http\Controllers\Api\V1;

use App\Domain\Dashboard\TodaySummary;
use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class DashboardController extends Controller
{
    public function today(Request $request, TodaySummary $summary): JsonResponse
    {
        return new JsonResponse(['data' => $summary->for($request->user())]);
    }
}
