<?php

namespace App\Domain\PersonalDevelopment\Actions;

use App\Domain\Identity\Models\User;
use App\Domain\PersonalDevelopment\Models\Course;
use App\Domain\PersonalDevelopment\Models\LearningSession;
use App\Domain\PersonalDevelopment\Models\LibraryItem;
use App\Domain\PersonalDevelopment\Models\Skill;
use App\Domain\Shared\Errors\ApiException;
use App\Domain\Shared\Models\OwnedModel;
use Carbon\CarbonImmutable;

/**
 * Personal development rules (FR-DEV-001..003, docs/architecture/09-journal-and-growth.md §6):
 * - progress is either counted (lessons, pages) or a percent; switching mode clears the other fields;
 * - counted progress cannot pass its total; a finish date cannot be before the start date;
 * - status and progress are independent: finishing does not change progress, and the member decides.
 * Effective percent: floor(done × 100 ÷ total) for counted progress.
 */
final class ManageGrowth
{
    public const MODELS = ['skills' => Skill::class, 'courses' => Course::class, 'library-items' => LibraryItem::class];

    /** @param array<string, mixed> $input */
    public function save(string $kind, ?OwnedModel $record, array $input): OwnedModel
    {
        $class = self::MODELS[$kind];
        $model = $record ?? new $class;
        $attributes = array_diff_key($input, ['version' => true]);
        $merged = [...$model->getAttributes(), ...$attributes];

        if ($kind === 'courses' || $kind === 'library-items') {
            [$done, $total] = $kind === 'courses' ? ['lessons_done', 'lessons_total'] : ['current_page', 'total_pages'];
            $counted = $kind === 'courses' ? 'lessons' : 'pages';
            if (($merged['progress_mode'] ?? null) === $counted) {
                $attributes['progress_percent'] = null;
                if ((int) ($merged[$done] ?? 0) > (int) ($merged[$total] ?? 0)) {
                    throw ApiException::field('validation_failed', $done, $kind === 'courses' ? 'Lessons done cannot be more than the total.' : 'The current page cannot be past the last page.');
                }
            } else {
                $attributes[$done] = null;
                $attributes[$total] = null;
            }
        }
        if ($kind === 'courses' && ($merged['started_on'] ?? null) && ($merged['finished_on'] ?? null)
            && substr((string) $merged['finished_on'], 0, 10) < substr((string) $merged['started_on'], 0, 10)) {
            throw ApiException::field('validation_failed', 'finished_on', 'The finish date cannot be before the start date.');
        }

        if ($record === null) {
            $model->fill($attributes)->save();

            return $model;
        }

        return $record->updateVersioned($attributes, (int) $input['version']);
    }

    public function archiveSkill(Skill $skill, bool $archived): Skill
    {
        $skill->forceFill(['archived_at' => $archived ? now() : null])->save();

        return $skill;
    }

    /** @param array<string, mixed> $input */
    public function logSession(User $user, array $input): LearningSession
    {
        $targets = array_filter([
            'skill_id' => $input['skill_id'] ?? null,
            'course_id' => $input['course_id'] ?? null,
            'library_item_id' => $input['library_item_id'] ?? null,
        ]);
        if (count($targets) !== 1) {
            throw ApiException::field('validation_failed', 'skill_id', 'Choose one skill, course or library item.');
        }
        $field = array_key_first($targets);
        $class = ['skill_id' => Skill::class, 'course_id' => Course::class, 'library_item_id' => LibraryItem::class][$field];
        if (! $class::query()->whereKey($targets[$field])->exists()) {
            throw ApiException::field('validation_failed', $field, "We couldn't find that item.");
        }
        $tomorrow = CarbonImmutable::now($user->time_zone)->addDay()->toDateString();
        if ($input['local_date'] > $tomorrow) {
            throw ApiException::field('future_date', 'local_date', "You can't log time for a future date.");
        }

        $session = new LearningSession;
        $session->fill([...$targets, 'local_date' => $input['local_date'], 'duration_minutes' => $input['duration_minutes'], 'note' => $input['note'] ?? null])->save();

        return $session;
    }

    /** Percent shown to the member, or null when nothing is known. */
    public static function percent(OwnedModel $m): ?int
    {
        return match ($m->progress_mode) {
            'lessons' => intdiv((int) $m->lessons_done * 100, max(1, (int) $m->lessons_total)),
            'pages' => intdiv((int) $m->current_page * 100, max(1, (int) $m->total_pages)),
            default => $m->progress_percent,
        };
    }
}
