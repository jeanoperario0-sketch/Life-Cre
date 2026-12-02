<?php

namespace App\Domain\PersonalDevelopment\Models;

use App\Domain\Shared\Models\OwnedModel;

/** Time spent on one skill, course or library item (FR-MEN-003, FR-DEV-001). */
final class LearningSession extends OwnedModel
{
    protected $table = 'learning_sessions';

    protected $fillable = ['skill_id', 'course_id', 'library_item_id', 'local_date', 'duration_minutes', 'note'];

    protected function casts(): array
    {
        return ['version' => 'integer', 'local_date' => 'date:Y-m-d', 'duration_minutes' => 'integer'];
    }
}
