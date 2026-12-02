<?php

namespace App\Http\Support;

use Illuminate\Contracts\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** Cursor pagination with the ADR-0007 envelope: default 25, max 100 (P-31). */
final class CursorPage
{
    /** @param class-string<JsonResource> $resource */
    public static function respond(Builder $query, string $resource, Request $request): JsonResponse
    {
        $perPage = min(
            max((int) $request->integer('per_page', (int) config('lifeos.page_size_default')), 1),
            (int) config('lifeos.page_size_max'),
        );
        $page = $query->cursorPaginate($perPage);

        return new JsonResponse([
            'data' => $resource::collection($page->items())->resolve($request),
            'meta' => [
                'next_cursor' => $page->nextCursor()?->encode(),
                'per_page' => $perPage,
            ],
        ]);
    }
}
