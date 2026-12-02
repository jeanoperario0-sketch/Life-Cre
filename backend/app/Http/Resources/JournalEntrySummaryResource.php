<?php

namespace App\Http\Resources;

use App\Domain\Journal\Models\JournalEntry;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** List and search item: a one-line preview instead of the whole text (wireframe §5.1, data minimisation). */
final class JournalEntrySummaryResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return self::fields($this->resource);
    }

    /** @return array<string, mixed> */
    public static function fields(JournalEntry $e): array
    {
        return [
            'id' => $e->id,
            'entry_type' => $e->entry_type,
            'entry_date' => $e->entry_date->toDateString(),
            'title' => $e->title,
            'preview' => self::preview($e->entry_type === 'reflection'
                ? implode("\n", array_column($e->reflectionAnswers(), 'answer'))
                : ($e->entry_type === 'gratitude' ? implode('; ', $e->gratitudeItems()) : (string) $e->body)),
            'tags' => $e->tags->map(fn ($t) => ['id' => $t->id, 'name' => $t->name])->values()->all(),
            'mood_checkin_id' => $e->mood_checkin_id,
            'attachment_count' => (int) ($e->getAttribute('attachment_count') ?? 0),
            'created_at' => $e->created_at->toIso8601ZuluString(),
            'updated_at' => $e->updated_at->toIso8601ZuluString(),
            'version' => $e->version,
        ];
    }

    /** First non-empty line without Markdown markers, at most 160 characters. */
    public static function preview(string $text): string
    {
        foreach (preg_split('/\R/u', $text) ?: [] as $line) {
            $line = preg_replace(['/\[([^\]]*)\]\([^)]*\)/u', '/^\s*(?:[-*+]|\d+\.)\s+/u', '/[*_`#>]+/u'], ['$1', '', ''], $line) ?? '';
            $line = trim($line);
            if ($line !== '') {
                return mb_strlen($line) > 160 ? rtrim(mb_substr($line, 0, 159)).'…' : $line;
            }
        }

        return '';
    }
}
