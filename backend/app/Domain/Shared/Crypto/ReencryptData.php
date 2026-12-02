<?php

namespace App\Domain\Shared\Crypto;

use Illuminate\Support\Facades\DB;

/**
 * Key rotation (ADR-0008 §2): rewrites ciphertext made with an older key under the current key.
 *
 * Put the new key first in LIFEOS_DATA_KEYS and keep the old one after it, run this, then remove the old key.
 * Rows are updated directly, so version and updated_at do not change and no edit conflict is caused.
 * Idempotency replay bodies are not rewritten: they expire within P-35 hours; keep the old key that long.
 */
final class ReencryptData
{
    /** Every application-encrypted column. A new encrypted column must be added here. */
    public const COLUMNS = [
        'journal_entries' => ['title', 'body'],
        'journal_drafts' => ['title', 'body'],
        'notes' => ['title', 'body'],
        'reflection_templates' => ['name', 'questions'],
    ];

    public function __construct(private readonly DataCipher $cipher) {}

    /** @return array<string, int> rows rewritten per table */
    public function run(): array
    {
        $counts = [];
        foreach (self::COLUMNS as $table => $columns) {
            $counts[$table] = 0;
            DB::table($table)->select(['id', ...$columns])->orderBy('id')->chunkById(200, function ($rows) use ($table, $columns, &$counts) {
                foreach ($rows as $row) {
                    $changes = [];
                    foreach ($columns as $column) {
                        $stored = $row->{$column};
                        if (DataCipher::isCiphertext($stored) && $this->cipher->needsRotation($stored)) {
                            $context = "{$table}.{$column}";
                            $changes[$column] = $this->cipher->encrypt($this->cipher->decrypt($stored, $context), $context);
                        }
                    }
                    if ($changes !== []) {
                        DB::table($table)->where('id', $row->id)->update($changes);
                        $counts[$table]++;
                    }
                }
            });
        }

        return $counts;
    }
}
