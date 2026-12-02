<?php

namespace App\Http\Controllers\Api\V1\Finance;

use App\Domain\Finance\Actions\EraseFinanceData;
use App\Http\Controllers\Controller;
use App\Http\Support\Reauthenticate;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Erase all money records after re-authentication (FR-FIN-007, ADR-0021 §7). */
final class FinanceDataController extends Controller
{
    public function erase(Request $request, Reauthenticate $reauth, EraseFinanceData $erase): JsonResponse
    {
        $data = $request->validate(['current_password' => ['required', 'string'], 'code' => ['nullable', 'string']]);
        $reauth->check($request->user(), $data['current_password'], $data['code'] ?? null);

        return new JsonResponse(['data' => ['deleted' => $erase($request->user()->id)]]);
    }
}
