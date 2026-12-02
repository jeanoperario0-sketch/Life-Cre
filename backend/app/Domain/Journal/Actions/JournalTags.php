<?php

namespace App\Domain\Journal\Actions;

use App\Domain\Journal\Models\JournalTag;
use App\Domain\Shared\Errors\ApiException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Tags shared by entries and notes (ERD §5.9). Names are matched case-insensitively and created on first use.
 * Tags are not encrypted (ADR-0008 §5), so the interface tells members to keep them to short labels.
 */
final class JournalTags
{
    public const MAX_PER_RECORD = 10;

    /**
     * @param  list<string>  $names
     * @return list<string> tag ids
     */
    public function resolve(string $ownerId, array $names): array
    {
        $clean = [];
        foreach ($names as $name) {
            $name = trim(preg_replace('/\s+/u', ' ', (string) $name) ?? '');
            if ($name === '') {
                continue;
            }
            if (mb_strlen($name) > 40) {
                throw ApiException::field('validation_failed', 'tags', 'Keep each tag to 40 characters or fewer.');
            }
            $clean[mb_strtolower($name)] = $name;
        }
        if (count($clean) > self::MAX_PER_RECORD) {
            throw ApiException::field('validation_failed', 'tags', 'Use up to 10 tags.');
        }

        $ids = [];
        foreach ($clean as $lower => $name) {
            $existing = JournalTag::query()->whereRaw('lower(name) = ?', [$lower])->value('id');
            if ($existing === null) {
                DB::table('journal_tags')->insertOrIgnore(['id' => (string) Str::uuid7(), 'owner_id' => $ownerId, 'name' => $name, 'created_at' => now()]);
                $existing = JournalTag::query()->whereRaw('lower(name) = ?', [$lower])->value('id');
            }
            $ids[] = (string) $existing;
        }

        return $ids;
    }

    /** @param list<string> $tagIds */
    public function sync(string $ownerId, string $table, string $column, string $recordId, array $tagIds): void
    {
        DB::table($table)->where('owner_id', $ownerId)->where($column, $recordId)->whereNotIn('tag_id', $tagIds)->delete();
        DB::table($table)->insertOrIgnore(array_map(fn ($t) => ['owner_id' => $ownerId, $column => $recordId, 'tag_id' => $t], $tagIds));
    }
}
