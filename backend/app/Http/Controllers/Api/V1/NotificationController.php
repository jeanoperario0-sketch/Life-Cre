<?php

namespace App\Http\Controllers\Api\V1;

use App\Domain\Notifications\Models\AppNotification;
use App\Http\Controllers\Controller;
use App\Http\Resources\NotificationResource;
use App\Http\Support\CursorPage;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

/** FR-NOT-001. Owner scope limits every query to the signed-in account. */
final class NotificationController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $request->validate(['filter' => ['nullable', 'in:all,unread']]);
        $query = AppNotification::query()
            ->when($request->input('filter') === 'unread', fn ($q) => $q->whereNull('read_at'))
            ->orderByDesc('created_at')
            ->orderByDesc('id');

        return CursorPage::respond($query, NotificationResource::class, $request);
    }

    public function unreadCount(): JsonResponse
    {
        return new JsonResponse(['data' => ['count' => AppNotification::query()->whereNull('read_at')->count()]]);
    }

    public function readAll(): Response
    {
        AppNotification::query()->whereNull('read_at')->update(['read_at' => now()]);

        return response()->noContent();
    }

    public function read(string $id): NotificationResource
    {
        $notification = AppNotification::query()->findOrFail($id);
        $notification->forceFill(['read_at' => $notification->read_at ?? now()])->save();

        return new NotificationResource($notification);
    }
}
