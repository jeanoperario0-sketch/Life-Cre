<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Phase 13 (QA). Audits failed password re-checks on sensitive actions (`reauth_failed`).
 * Widens the event_type CHECK; additive only.
 */
return new class extends Migration
{
    private const BASE = "'sign_in_succeeded','sign_in_failed','signed_out','password_changed','password_reset',"
        ."'email_change_requested','email_changed','mfa_enabled','mfa_disabled','recovery_code_used',"
        ."'session_revoked','token_created','token_revoked','export_requested','export_downloaded',"
        ."'deletion_requested','deletion_cancelled','deletion_completed','account_disabled',"
        ."'account_enabled','invitation_created','invitation_revoked','maintenance_scope_used'";

    public function up(): void
    {
        DB::unprepared('ALTER TABLE security_events DROP CONSTRAINT security_events_event_type_check, '
            .'ADD CONSTRAINT security_events_event_type_check CHECK (event_type IN ('.self::BASE.",'reauth_failed'))");
    }

    public function down(): void
    {
        DB::unprepared("DELETE FROM security_events WHERE event_type = 'reauth_failed'");
        DB::unprepared('ALTER TABLE security_events DROP CONSTRAINT security_events_event_type_check, '
            .'ADD CONSTRAINT security_events_event_type_check CHECK (event_type IN ('.self::BASE.'))');
    }
};
