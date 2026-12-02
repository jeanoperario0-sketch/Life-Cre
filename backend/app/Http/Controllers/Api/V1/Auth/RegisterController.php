<?php

namespace App\Http\Controllers\Api\V1\Auth;

use App\Domain\Identity\Actions\RegisterAccount;
use App\Http\Controllers\Controller;
use App\Http\Requests\Auth\RegisterRequest;
use App\Http\Resources\MeResource;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Auth;

/** FR-CORE-001, 002, 018. Starts a session for the unverified account so it can verify and resend. */
final class RegisterController extends Controller
{
    public function __invoke(RegisterRequest $request, RegisterAccount $register): JsonResponse
    {
        $user = $register($request->validated());
        $user->sendEmailVerificationNotification();

        Auth::guard('web')->login($user);
        $request->session()->regenerate();

        return (new MeResource($user->fresh()))->response()->setStatusCode(201);
    }
}
