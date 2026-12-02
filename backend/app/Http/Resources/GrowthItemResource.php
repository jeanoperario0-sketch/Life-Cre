<?php

namespace App\Http\Resources;

use App\Domain\PersonalDevelopment\Actions\ManageGrowth;
use App\Domain\PersonalDevelopment\Models\Course;
use App\Domain\PersonalDevelopment\Models\LibraryItem;
use App\Domain\PersonalDevelopment\Models\Skill;
use App\Domain\Shared\Models\OwnedModel;

/**
 * Skill, Course and LibraryItem (docs/api/openapi.yaml). Fields are listed explicitly so a new column is
 * never exposed by accident. minutes_total and last_session_on come from learning sessions.
 */
final class GrowthItemResource
{
    /** @param array{minutes: int, last: ?string}|null $time @return array<string, mixed> */
    public static function fields(OwnedModel $m, ?array $time): array
    {
        $own = match (true) {
            $m instanceof Skill => [
                'name' => $m->name, 'life_area' => $m->life_area, 'current_level' => (int) $m->current_level,
                'target_level' => (int) $m->target_level, 'notes' => $m->notes, 'archived_at' => $m->archived_at?->toIso8601ZuluString(),
            ],
            $m instanceof Course => [
                'title' => $m->title, 'provider' => $m->provider, 'url' => $m->url, 'status' => $m->status,
                'progress_mode' => $m->progress_mode, 'lessons_done' => $m->lessons_done, 'lessons_total' => $m->lessons_total,
                'progress_percent' => $m->progress_percent, 'percent' => ManageGrowth::percent($m),
                'started_on' => $m->started_on?->toDateString(), 'finished_on' => $m->finished_on?->toDateString(),
            ],
            $m instanceof LibraryItem => [
                'title' => $m->title, 'creator' => $m->creator, 'item_type' => $m->item_type, 'status' => $m->status,
                'progress_mode' => $m->progress_mode, 'current_page' => $m->current_page, 'total_pages' => $m->total_pages,
                'progress_percent' => $m->progress_percent, 'percent' => ManageGrowth::percent($m),
                'rating' => $m->rating, 'notes' => $m->notes,
            ],
        };

        return [
            'id' => $m->id,
            ...$own,
            'minutes_total' => $time['minutes'] ?? 0,
            'last_session_on' => $time['last'] ?? null,
            'created_at' => $m->created_at->toIso8601ZuluString(),
            'updated_at' => $m->updated_at->toIso8601ZuluString(),
            'version' => (int) $m->version,
        ];
    }
}
