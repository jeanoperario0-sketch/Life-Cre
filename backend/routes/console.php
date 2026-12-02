<?php

use App\Domain\Notifications\Reminders\DispatchDueReminders;
use App\Domain\Notifications\Summaries\DispatchWeeklySummaries;
use App\Domain\Privacy\Jobs\DeleteAccount;
use App\Domain\Shared\Crypto\ReencryptData;
use App\Domain\Shared\Ownership\SystemScope;
use App\Support\Health\Heartbeat;
use App\Support\Health\QueueHeartbeat;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schedule;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

/*
 * Maintenance commands (03-cross-cutting-design §6, DATA-001..014). Every cross-account operation
 * runs inside SystemScope::forMaintenance, which writes an audit event (ADR-0004).
 */

Artisan::command('privacy:process-deletions', function () {
    $due = SystemScope::forMaintenance('process_deletions', fn () => DB::table('account_deletions')
        ->where('status', 'pending')->where('cancel_until', '<=', now())->pluck('owner_id'));
    foreach ($due as $accountId) {
        DB::table('account_deletions')->where('owner_id', $accountId)->where('status', 'pending')
            ->update(['status' => 'processing', 'started_at' => now()]);
        DeleteAccount::dispatch($accountId);
    }
    $this->info('Deletions dispatched: '.count($due));
})->purpose('Delete accounts whose cancellation window has ended (FR-CORE-014)');

Artisan::command('privacy:reapply-deletions {--since= : Backup timestamp (ISO 8601)}', function () {
    $since = $this->option('since');
    if (! $since) {
        $this->error('Pass --since=<backup time>.');

        return 1;
    }
    $count = SystemScope::forMaintenance('reapply_deletions', function () use ($since) {
        $ids = DB::table('deletion_ledger')->where('deleted_at', '>', $since)->pluck('account_id');
        foreach ($ids as $id) {
            Storage::disk('exports')->deleteDirectory("exports/{$id}");
        }

        return DB::table('users')->whereIn('id', $ids)->delete();
    });
    $this->info("Accounts removed again after restore: {$count}");

    return 0;
})->purpose('Run after any backup restore, before traffic (NFR-BAK-007)');

Artisan::command('lifeos:purge', function () {
    $results = SystemScope::forMaintenance('retention_purge', function () {
        $r = [];
        $r['unverified_accounts'] = DB::table('users')->where('state', 'pending_verification')
            ->where('created_at', '<', now()->subDays((int) config('lifeos.unverified_account_days')))->delete();       // DATA-003
        $r['invitations'] = DB::table('invitations')->where('expires_at', '<', now()->subDays(30))->delete();          // DATA-004
        $r['reset_tokens'] = DB::table('password_reset_tokens')->where('created_at', '<', now()->subMinutes(60))->delete(); // DATA-005
        $r['notifications'] = DB::table('notifications')
            ->where('created_at', '<', now()->subDays((int) config('lifeos.notification_retention_days')))->delete();  // DATA-007
        $expired = DB::table('data_exports')->where('status', 'ready')->where('expires_at', '<', now())->get(['id', 'storage_key']);
        foreach ($expired as $export) {                                                                                     // DATA-008
            if ($export->storage_key) {
                Storage::disk('exports')->delete($export->storage_key);
            }
        }
        $r['exports'] = DB::table('data_exports')->whereIn('id', $expired->pluck('id'))->update(['status' => 'expired']);
        $r['security_events'] = DB::table('security_events')
            ->where('occurred_at', '<', now()->subDays((int) config('lifeos.audit_retention_days')))->delete();       // DATA-009
        $r['reminder_deliveries'] = DB::table('reminder_deliveries')                                              // assumption: P-18
            ->where('created_at', '<', now()->subDays((int) config('lifeos.notification_retention_days')))->delete();
        $r['journal_drafts'] = DB::table('journal_drafts')                                                             // DATA-006
            ->where('updated_at', '<', now()->subDays((int) config('lifeos.journal_draft_days')))->delete();
        $r['idempotency_keys'] = DB::table('idempotency_keys')
            ->where('created_at', '<', now()->subHours((int) config('lifeos.idempotency_hours')))->delete();           // P-35

        return $r;
    });
    foreach ($results as $what => $n) {
        $this->line("{$what}: {$n}");
    }
})->purpose('Apply retention rules (SRS §6.4)');

Artisan::command('lifeos:reencrypt', function (ReencryptData $reencrypt) {
    $counts = SystemScope::forMaintenance('key_rotation', fn () => $reencrypt->run());
    foreach ($counts as $table => $n) {
        $this->line("{$table}: {$n}");
    }
})->purpose('Re-encrypt journal data under the current key (ADR-0008 key rotation)');

// Phase 14: operators issue invitations while registration is invite-only (OQ-02). The link is printed once
// to the operator's terminal and is never logged or stored; only its SHA-256 hash is kept.
Artisan::command('lifeos:invite {email : Address the invitation is for} {--days=7 : Days until it expires}', function () {
    $email = Str::lower(trim((string) $this->argument('email')));
    $days = (int) $this->option('days');
    if (filter_var($email, FILTER_VALIDATE_EMAIL) === false || strlen($email) > 254 || $days < 1 || $days > 30) {
        $this->error('Give a valid email address and --days between 1 and 30.');

        return 1;
    }
    if (DB::table('users')->whereRaw('lower(email) = ?', [$email])->exists()) {
        $this->error('That address already has an account.');

        return 1;
    }
    $token = Str::random(48);
    DB::transaction(function () use ($email, $token, $days) {
        // A new invitation replaces an unused one for the same address.
        DB::table('invitations')->whereRaw('lower(email) = ?', [$email])->whereNull('used_at')->delete();
        DB::table('invitations')->insert([
            'id' => (string) Str::uuid7(),
            'email' => $email,
            'token_hash' => hash('sha256', $token),
            'expires_at' => now()->addDays($days),
        ]);
    });
    $this->line(rtrim((string) config('lifeos.frontend_url'), '/').'/register?invite='.$token);
    $this->info("Send this link to {$email} yourself. It expires in {$days} days and works once.");

    return 0;
})->purpose('Create a one-time registration link for an email address');

Artisan::command('reminders:dispatch', function (DispatchDueReminders $dispatch) {
    $this->info('Reminders dispatched: '.$dispatch());
})->purpose('Queue due reminders and release deferred ones (ADR-0009, FR-NOT-002/007)');

Artisan::command('summaries:dispatch', function (DispatchWeeklySummaries $dispatch) {
    $this->info('Weekly summaries queued: '.$dispatch());
})->purpose('Queue weekly summary notifications for members who turned them on (FR-NOT-008)');

Schedule::command('reminders:dispatch')->everyMinute()->onOneServer()->withoutOverlapping();
Schedule::command('summaries:dispatch')->everyFifteenMinutes()->onOneServer()->withoutOverlapping();
Schedule::command('privacy:process-deletions')->everyFifteenMinutes()->onOneServer()->withoutOverlapping();
Schedule::command('lifeos:purge')->hourly()->onOneServer()->withoutOverlapping();
// Phase 13: failed job rows can hold an email address (security notices); keep them 7 days, then prune.
Schedule::command('queue:prune-failed', ['--hours' => 168])->daily()->onOneServer();
// Heartbeats for GET /health/ready (ADR-0024): the scheduler itself, and one job per worker pool.
Schedule::call(fn () => Heartbeat::record('scheduler'))->name('heartbeat:scheduler')->everyMinute()->onOneServer();
foreach (config('lifeos.health.queues') as $queue) {
    Schedule::job(new QueueHeartbeat($queue))->name('heartbeat:queue:'.$queue)->everyMinute()->onOneServer();
}
