<?php

namespace App\Domain\Notifications\Summaries;

use App\Domain\Identity\Models\User;
use App\Domain\Notifications\Preferences;
use App\Domain\Notifications\Reminders\QuietHours;
use App\Domain\Shared\Ownership\OwnerContext;
use Carbon\CarbonImmutable;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Adds the "Your weekly summary is ready" notification for one member and week (FR-NOT-008).
 *
 * Generic text and a link only (FR-NOT-006): the figures stay behind sign-in on /insights.
 * Idempotent: the insert is ON CONFLICT DO NOTHING against notifications_weekly_summary_uq, so a retry, a second
 * dispatcher run or a second server never adds a second notification. Inside quiet hours it does nothing; the
 * dispatcher queues it again on a later run inside the sending window.
 */
final class SendWeeklySummary implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable;

    public int $tries = 5; // P-40

    /** @var list<int> */
    public array $backoff = [10, 30, 60, 120];

    public function __construct(public readonly string $ownerId, public readonly string $week)
    {
        $this->onQueue('reminders');
    }

    public function handle(OwnerContext $owner): void
    {
        $owner->runAs($this->ownerId, function () {
            $user = User::query()->find($this->ownerId);
            if ($user === null || $user->state !== 'active' || ! Preferences::enabled($this->ownerId, 'weekly_summary', 'in_app')) {
                return;
            }
            $quiet = DB::table('notification_settings')->where('owner_id', $this->ownerId)->first();
            if (QuietHours::deferUntil($quiet?->quiet_start, $quiet?->quiet_end, $user->time_zone, CarbonImmutable::now()) !== null) {
                return;
            }
            DB::table('notifications')->insertOrIgnore([
                'id' => (string) Str::uuid7(),
                'owner_id' => $this->ownerId,
                'category' => 'weekly_summary',
                'message_key' => 'weekly_summary.ready',
                'data' => json_encode(['week' => $this->week, 'link' => "/insights?week={$this->week}"]),
                'created_at' => now(),
            ]);
        });
    }
}
