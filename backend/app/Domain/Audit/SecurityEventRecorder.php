<?php

namespace App\Domain\Audit;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Append-only security audit trail (NFR-SEC-012, ADR-0011).
 * Stores account UUID, event, time, IP, user agent and identifier-only metadata.
 * Never pass content, emails, passwords or tokens in $metadata.
 */
final class SecurityEventRecorder
{
    public function __construct(private readonly Request $request) {}

    /** @param array<string, scalar|null> $metadata */
    public function member(string $event, ?string $accountId, array $metadata = []): void
    {
        $this->write('member', $event, $accountId, $metadata);
    }

    /** @param array<string, scalar|null> $metadata */
    public function system(string $event, ?string $accountId, array $metadata = []): void
    {
        $this->write('system', $event, $accountId, $metadata);
    }

    /** @param array<string, scalar|null> $metadata */
    private function write(string $actor, string $event, ?string $accountId, array $metadata): void
    {
        $runningInConsole = app()->runningInConsole() && ! app()->runningUnitTests();
        DB::table('security_events')->insert([
            'id' => (string) Str::uuid7(),
            'account_id' => $accountId,
            'actor' => $actor,
            'event_type' => $event,
            'occurred_at' => now(),
            'ip_address' => $runningInConsole ? null : $this->request->ip(),
            'user_agent' => $runningInConsole ? null : Str::limit((string) $this->request->userAgent(), 509, '...'),
            'metadata' => json_encode((object) $metadata),
        ]);
    }
}
