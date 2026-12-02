<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;

/** FR-CORE-018: versions a new member must accept. Document text pending OQ-10. */
final class LegalController extends Controller
{
    public function current(): JsonResponse
    {
        return new JsonResponse(['data' => [
            'terms_version' => config('lifeos.legal.terms_version'),
            'privacy_version' => config('lifeos.legal.privacy_version'),
        ]]);
    }
}
