<?php

namespace App\Domain\PersonalDevelopment\Models;

use App\Domain\Shared\Models\OwnedModel;

/** Course (FR-DEV-002): lessons done ÷ total, or a percent. */
final class Course extends OwnedModel
{
    protected $table = 'courses';

    protected $fillable = ['title', 'provider', 'url', 'status', 'progress_mode', 'lessons_done', 'lessons_total', 'progress_percent', 'started_on', 'finished_on'];

    protected function casts(): array
    {
        return ['version' => 'integer', 'lessons_done' => 'integer', 'lessons_total' => 'integer', 'progress_percent' => 'integer', 'started_on' => 'date:Y-m-d', 'finished_on' => 'date:Y-m-d'];
    }
}
