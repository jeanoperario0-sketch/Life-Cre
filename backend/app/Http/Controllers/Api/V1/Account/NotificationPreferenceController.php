<?php

namespace App\Http\Controllers\Api\V1\Account;

use App\Domain\Notifications\Preferences;
use App\Domain\Shared\Concurrency\VersionConflict;
use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * FR-NOT-003. Defaults and locks live in App\Domain\Notifications\Preferences.
 */
final class NotificationPreferenceController extends Controller
{
    public function show(Request $request): JsonResponse
    {
        return new JsonResponse(['data' => $this->matrix($request->user()->id)]);
    }

    public function update(Request $request): JsonResponse
    {
        $data = $request->validate([
            'preferences' => ['required', 'array', 'min:1'],
            'preferences.*.category' => ['required', 'in:'.implode(',', Preferences::CATEGORIES)],
            'preferences.*.channel' => ['required', 'in:'.implode(',', Preferences::CHANNELS)],
            'preferences.*.enabled' => ['required', 'boolean'],
        ]);
        $ownerId = $request->user()->id;
        foreach ($data['preferences'] as $i => $p) {
            if (! $p['enabled'] && Preferences::isLocked($p['category'], $p['channel'])) {
                throw ValidationException::withMessages(["preferences.{$i}.enabled" => $p['category'] === 'export_ready'
                    ? "Export notices can't be turned off."
                    : "Security emails can't be turned off."]);
            }
        }
        DB::transaction(function () use ($data, $ownerId) {
            foreach ($data['preferences'] as $p) {
                DB::table('notification_preferences')->upsert(
                    [['owner_id' => $ownerId, 'category' => $p['category'], 'channel' => $p['channel'], 'is_enabled' => $p['enabled'], 'updated_at' => now()]],
                    ['owner_id', 'category', 'channel'],
                    ['is_enabled', 'updated_at'],
                );
            }
        });

        return new JsonResponse(['data' => $this->matrix($ownerId)]);
    }

    public function showQuietHours(Request $request): JsonResponse
    {
        return new JsonResponse(['data' => $this->quietHours($request->user()->id)]);
    }

    public function updateQuietHours(Request $request): JsonResponse
    {
        $data = $request->validate([
            'version' => ['required', 'integer', 'min:0'],
            'start' => ['nullable', 'date_format:H:i', 'required_with:end'],
            'end' => ['nullable', 'date_format:H:i', 'required_with:start', 'different:start'],
        ], ['end.different' => 'Quiet hours must end at a different time than they start.']);
        $ownerId = $request->user()->id;
        $current = $this->quietHours($ownerId);
        if ($current['version'] !== (int) $data['version']) {
            throw new VersionConflict(null);
        }
        DB::table('notification_settings')->upsert(
            [['owner_id' => $ownerId, 'quiet_start' => $data['start'] ?? null, 'quiet_end' => $data['end'] ?? null, 'version' => $current['version'] + 1, 'updated_at' => now()]],
            ['owner_id'],
            ['quiet_start', 'quiet_end', 'version', 'updated_at'],
        );

        return new JsonResponse(['data' => $this->quietHours($ownerId)]);
    }

    /** @return list<array{category: string, channel: string, enabled: bool, locked: bool}> */
    private function matrix(string $ownerId): array
    {
        return Preferences::matrix($ownerId);
    }

    /** @return array{start: ?string, end: ?string, version: int} */
    private function quietHours(string $ownerId): array
    {
        $row = DB::table('notification_settings')->where('owner_id', $ownerId)->first();

        return [
            'start' => $row?->quiet_start ? substr($row->quiet_start, 0, 5) : null,
            'end' => $row?->quiet_end ? substr($row->quiet_end, 0, 5) : null,
            'version' => (int) ($row->version ?? 0),
        ];
    }
}
