<?php

namespace App\Domain\Privacy\Jobs;

use App\Domain\Audit\SecurityEventRecorder;
use App\Domain\Identity\Notifications\AccountNotice;
use App\Domain\Privacy\ExporterRegistry;
use App\Domain\Shared\Ownership\SystemScope;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Support\Facades\DB;

/**
 * FR-CORE-014 / W-09 / ADR-0013: erasers (files) first, then the users row (cascade removes every
 * owned row), then the deletion ledger. Idempotent: re-running after success does nothing.
 */
final class DeleteAccount implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable;

    public int $tries = 5;

    public function __construct(public readonly string $accountId)
    {
        $this->onQueue('maintenance');
    }

    public function handle(ExporterRegistry $registry, SecurityEventRecorder $audit): void
    {
        SystemScope::forMaintenance('account_deletion', function () use ($registry, $audit) {
            $user = DB::table('users')->where('id', $this->accountId)->first();
            if (! $user) {
                return;
            }
            $email = $user->email; // captured before erase, used once for the completion notice

            foreach ($registry->erasers() as $eraser) {
                $eraser->erase($this->accountId);
            }

            DB::transaction(function () {
                DB::table('users')->where('id', $this->accountId)->delete();
                DB::table('deletion_ledger')->insertOrIgnore(['account_id' => $this->accountId, 'deleted_at' => now()]);
            });

            $audit->system('deletion_completed', $this->accountId);
            AccountNotice::toAddress($email, 'deletion_completed');
        });
    }
}
