<?php

/*
 * Product parameters (docs/requirements/01-SRS.md §0.5).
 * Values are engineering proposals pending owner confirmation (OQ-27) unless noted.
 * Tests read these values; never hard-code them.
 */
return [
    // FR-CORE-002, OQ-02 (proposed default: invite_only).
    'registration_mode' => env('LIFEOS_REGISTRATION_MODE', 'invite_only'),

    'legal' => [
        'terms_version' => env('LIFEOS_LEGAL_TERMS_VERSION', '2026-12-01'),
        'privacy_version' => env('LIFEOS_LEGAL_PRIVACY_VERSION', '2026-12-01'),
    ],

    'frontend_url' => env('FRONTEND_URL', 'http://localhost:5173'),

    'verification_link_minutes' => 24 * 60,     // P-01
    'invitation_days' => 7,                      // P-03
    'password_min_length' => 12,                 // P-04
    'login_attempts_per_minute' => 5,            // P-05
    'backfill_days' => 7,                        // P-07
    'default_water_goal_ml' => 2000,             // P-08
    'note_max_length' => 1000,                   // P-09
    'journal_body_max' => 20000,                 // P-10
    'journal_autosave_seconds' => 5,             // P-11 (client side; documented here for one source)
    'upload_max_kb' => 10240,                    // P-12
    'signed_url_minutes' => 15,                  // P-13
    'journal_draft_days' => 30,                  // DATA-006
    'attachments_per_entry' => 20,               // ERD 5.9 position 0..19
    'search_scan_max' => 2000,                   // ADR-0008 decrypt-and-match: entries scanned per search request
    // ADR-0008: `kid:base64key,...`, current key first. Required in production; never APP_KEY.
    'data_keys' => env('LIFEOS_DATA_KEYS'),
    'export_link_hours' => 24,                   // P-15
    'deletion_cancel_days' => 7,                 // P-17, OQ-12 (proposed)
    'notification_retention_days' => 90,         // P-18
    'weekly_summary_hour' => 8,                  // FR-NOT-008: local hour on the first day of the week (assumption)
    'weekly_summary_window_days' => 2,           // send only on the first N days of the new week
    'audit_retention_days' => 365,               // P-20
    'page_size_default' => 25,                   // P-31
    'page_size_max' => 100,                      // P-31
    'unverified_account_days' => 7,              // P-32
    'idempotency_hours' => 24,                   // P-35
    'api_requests_per_minute' => 120,            // P-36
    'native_token_days' => 90,                   // OQ-22 (proposed)
    'breached_password_check' => (bool) env('LIFEOS_BREACHED_PASSWORD_CHECK', false),
    // Readiness check GET /health/ready (ADR-0011 §5, ADR-0024). Staging and production turn both on.
    'health' => [
        'check_redis' => (bool) env('LIFEOS_HEALTH_CHECK_REDIS', false),
        'require_workers' => (bool) env('LIFEOS_HEALTH_REQUIRE_WORKERS', false),
        'scheduler_max_age' => 180,               // seconds; the scheduler beats every minute
        'queue_max_age' => 300,                   // seconds; NFR-REL-005 alerts after 5 minutes
        'queues' => ['default', 'exports'],       // one per worker pool
    ],
];
