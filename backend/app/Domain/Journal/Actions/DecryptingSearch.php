<?php

namespace App\Domain\Journal\Actions;

use App\Domain\Shared\Errors\ApiException;
use Illuminate\Contracts\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;

/**
 * ADR-0008 §4 search: no plaintext index exists, so the server walks the caller's own records newest
 * first, decrypts each in memory and keeps those containing every search word (case-insensitive).
 *
 * The query is always built on an owner-scoped model, so another member's rows are never read.
 * A request scans at most `lifeos.search_scan_max` records; `complete` = false with a cursor means
 * "older records not searched yet". Search words and matched text are never logged or stored.
 */
final class DecryptingSearch
{
    /**
     * @param  Builder  $query  owner-scoped, already filtered; ordered here by $dateColumn desc, id desc
     * @param  callable(Model): string  $text  readable text of one record
     * @return array{items: list<Model>, next_cursor: ?string, complete: bool}
     */
    public function run(Builder $query, string $dateColumn, #[\SensitiveParameter] string $q, ?string $cursor, int $perPage, callable $text): array
    {
        $words = array_values(array_filter(preg_split('/\s+/u', mb_strtolower(trim($q))) ?: []));
        $after = $this->decodeCursor($cursor);
        $max = (int) config('lifeos.search_scan_max');
        $found = [];
        $scanned = 0;
        $last = null;

        while (true) {
            $chunk = (clone $query)
                ->when($after, fn ($b) => $b->where(fn ($w) => $w->where($dateColumn, '<', $after['d'])
                    ->orWhere(fn ($x) => $x->where($dateColumn, $after['d'])->where('id', '<', $after['id']))))
                ->orderByDesc($dateColumn)->orderByDesc('id')->limit(100)->get();
            if ($chunk->isEmpty()) {
                return ['items' => $found, 'next_cursor' => null, 'complete' => true];
            }
            foreach ($chunk as $row) {
                $scanned++;
                $last = ['d' => (string) $row->getRawOriginal($dateColumn), 'id' => (string) $row->getKey()];
                $haystack = mb_strtolower($text($row));
                if (array_filter($words, fn ($w) => ! str_contains($haystack, $w)) === []) {
                    $found[] = $row;
                    if (count($found) === $perPage) {
                        return ['items' => $found, 'next_cursor' => $this->encodeCursor($last), 'complete' => false];
                    }
                }
                if ($scanned >= $max) {
                    return ['items' => $found, 'next_cursor' => $this->encodeCursor($last), 'complete' => false];
                }
            }
            $after = $last;
        }
    }

    /** @param array{d: string, id: string} $position */
    private function encodeCursor(array $position): string
    {
        return rtrim(strtr(base64_encode((string) json_encode($position)), '+/', '-_'), '=');
    }

    /** @return array{d: string, id: string}|null */
    private function decodeCursor(?string $cursor): ?array
    {
        if ($cursor === null || $cursor === '') {
            return null;
        }
        $data = json_decode((string) base64_decode(strtr($cursor, '-_', '+/'), true), true);
        if (! is_array($data) || ! is_string($data['d'] ?? null) || ! is_string($data['id'] ?? null) || ! preg_match('/^[0-9a-f-]{36}$/', $data['id'])) {
            throw ApiException::field('validation_failed', 'cursor', 'This search position is no longer valid. Start the search again.');
        }

        return $data;
    }
}
