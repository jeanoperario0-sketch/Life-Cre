<?php

namespace App\Domain\Privacy;

use App\Domain\Shared\Contracts\UserDataExporter;
use Illuminate\Support\Facades\DB;

/**
 * Generic exporter: every row of the listed tables owned by the account, as JSON and CSV.
 * Columns holding secrets are dropped (C4 never exported, SRS §6.3).
 */
class TableExporter implements UserDataExporter
{
    /**
     * @param  array<string, string>  $tables  table => owner column
     * @param  list<string>  $excludeColumns
     */
    public function __construct(
        private readonly string $section,
        private readonly array $tables,
        private readonly array $excludeColumns = [],
    ) {}

    public function section(): string
    {
        return $this->section;
    }

    public function tables(): array
    {
        return array_keys($this->tables);
    }

    public function export(string $ownerId): array
    {
        $files = [];
        foreach ($this->tables as $table => $ownerColumn) {
            $rows = DB::table($table)->where($ownerColumn, $ownerId)->get()
                ->map(fn ($row) => array_diff_key((array) $row, array_flip($this->excludeColumns)))
                ->all();
            $files["{$table}.json"] = json_encode($rows, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
            $files["{$table}.csv"] = self::csv($rows);
        }

        return $files;
    }

    /** @param list<array<string, mixed>> $rows */
    private static function csv(array $rows): string
    {
        // Phase 13: one writer with formula escaping for every export file.
        return Csv::write($rows, fn ($v) => is_array($v) || is_object($v) ? json_encode($v) : $v);
    }
}
