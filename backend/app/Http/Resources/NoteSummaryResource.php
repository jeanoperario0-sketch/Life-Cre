<?php

namespace App\Http\Resources;

use App\Domain\Journal\Models\Note;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** Note list item with a one-line preview (data minimisation). */
final class NoteSummaryResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return self::fields($this->resource);
    }

    /** @return array<string, mixed> */
    public static function fields(Note $n): array
    {
        return [
            'id' => $n->id,
            'title' => $n->title,
            'preview' => JournalEntrySummaryResource::preview((string) $n->body),
            'is_pinned' => $n->is_pinned,
            'tags' => $n->tags->map(fn ($t) => ['id' => $t->id, 'name' => $t->name])->values()->all(),
            'created_at' => $n->created_at->toIso8601ZuluString(),
            'updated_at' => $n->updated_at->toIso8601ZuluString(),
            'version' => $n->version,
        ];
    }
}
