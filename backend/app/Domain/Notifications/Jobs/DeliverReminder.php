<?php

namespace App\Domain\Notifications\Jobs;

use App\Domain\Identity\Models\User;
use App\Domain\Notifications\Models\AppNotification;
use App\Domain\Notifications\Models\ReminderRule;
use App\Domain\Notifications\Preferences;
use App\Domain\Notifications\Reminders\QuietHours;
use App\Domain\Notifications\Reminders\ReminderSources;
use App\Domain\Shared\Ownership\OwnerContext;
use App\Domain\Shared\Time\LocalDate;
use Carbon\CarbonImmutable;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Support\Facades\DB;
use Throwable;

/**
 * Delivers one reminder in the member's owner context (ADR-0009 §7, W-07). In-app only (OQ-04).
 * Order: rule still wanted → module visible → category enabled → quiet hours (defer) → already done (skip).
 * Idempotent: the row is locked and only pending deliveries are acted on. The payload is an id only.
 */
final class DeliverReminder implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable;

    public int $tries = 5; // P-40

    /** @var list<int> */
    public array $backoff = [10, 30, 60, 120];

    public function __construct(public readonly string $deliveryId)
    {
        $this->onQueue('reminders');
    }

    public function handle(ReminderSources $sources, OwnerContext $owner): void
    {
        $ownerId = DB::table('reminder_deliveries')->where('id', $this->deliveryId)->value('owner_id');
        if ($ownerId === null) {
            return;
        }
        $owner->runAs($ownerId, fn () => DB::transaction(fn () => $this->deliver($ownerId, $sources)));
    }

    public function failed(?Throwable $e): void
    {
        DB::table('reminder_deliveries')->where('id', $this->deliveryId)->whereIn('status', ['pending', 'deferred'])
            ->update(['status' => 'failed', 'attempts' => $this->attempts(), 'updated_at' => now()]);
    }

    private function deliver(string $ownerId, ReminderSources $sources): void
    {
        $delivery = DB::table('reminder_deliveries')->where('id', $this->deliveryId)->where('owner_id', $ownerId)->lockForUpdate()->first();
        if ($delivery === null || $delivery->status !== 'pending') {
            return;
        }
        $rule = ReminderRule::query()->find($delivery->rule_id);
        $source = $rule ? $sources->get($rule->source_type) : null;
        $user = User::query()->find($ownerId);

        if ($rule === null || $source === null || $user === null || ! $rule->is_enabled || ! $source->isActive($rule->source_id)) {
            $this->skip('rule_disabled');

            return;
        }
        if (! in_array($source->module(), $user->visibleModules(), true)) {
            $this->skip('module_hidden');

            return;
        }
        if (! Preferences::enabled($ownerId, $source->category(), 'in_app')) {
            $this->skip('category_disabled');

            return;
        }
        $quiet = DB::table('notification_settings')->where('owner_id', $ownerId)->first();
        $until = QuietHours::deferUntil($quiet?->quiet_start, $quiet?->quiet_end, $user->time_zone, CarbonImmutable::now());
        if ($until !== null) {
            $this->update(['status' => 'deferred', 'deliver_after' => $until]);

            return;
        }
        $localDate = LocalDate::of(CarbonImmutable::parse($delivery->scheduled_for), $user->time_zone);
        if ($source->isSatisfied($rule->source_id, $localDate, $user->time_zone)) {
            $this->skip('already_satisfied');

            return;
        }

        AppNotification::send($ownerId, $source->category(), $source->messageKey(), ['link' => $source->link($rule->source_id)]);
        $this->update(['status' => 'delivered', 'delivered_at' => now()]);
    }

    private function skip(string $reason): void
    {
        $this->update(['status' => 'skipped', 'skip_reason' => $reason]);
    }

    /** @param array<string, mixed> $values */
    private function update(array $values): void
    {
        DB::table('reminder_deliveries')->where('id', $this->deliveryId)
            ->update([...$values, 'attempts' => DB::raw('attempts + 1'), 'updated_at' => now()]);
    }
}
