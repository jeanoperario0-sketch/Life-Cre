<?php

use Illuminate\Support\Facades\DB;

/*
 * Phase 13: every owned table needs a full (non-partial) index that starts with owner_id.
 * Without one, ON DELETE CASCADE from users scans the whole table for each deleted account,
 * and owner-scoped lists that include archived rows cannot use the partial indexes.
 */
it('has a full index starting with owner_id on every owned table', function () {
    $missing = DB::select(<<<'SQL'
        SELECT c.table_name
        FROM information_schema.columns c
        JOIN information_schema.tables t ON t.table_schema = c.table_schema AND t.table_name = c.table_name AND t.table_type = 'BASE TABLE'
        WHERE c.table_schema = 'public' AND c.column_name = 'owner_id'
          AND NOT EXISTS (
            SELECT 1
            FROM pg_index i
            JOIN pg_class tc ON tc.oid = i.indrelid
            JOIN pg_namespace n ON n.oid = tc.relnamespace AND n.nspname = 'public'
            JOIN pg_attribute a ON a.attrelid = tc.oid AND a.attnum = i.indkey[0]
            WHERE tc.relname = c.table_name AND a.attname = 'owner_id' AND i.indpred IS NULL
          )
        ORDER BY 1
    SQL);

    expect(array_column($missing, 'table_name'))->toBe([]);
});
