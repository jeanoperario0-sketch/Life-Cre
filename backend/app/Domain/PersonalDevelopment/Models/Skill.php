<?php

namespace App\Domain\PersonalDevelopment\Models;

use App\Domain\Shared\Models\OwnedModel;

/** Skill (FR-DEV-001): self-rated current and target level 1–5. */
final class Skill extends OwnedModel
{
    protected $table = 'skills';

    protected $fillable = ['name', 'life_area', 'current_level', 'target_level', 'notes'];

    protected function casts(): array
    {
        return ['version' => 'integer', 'current_level' => 'integer', 'target_level' => 'integer', 'archived_at' => 'datetime'];
    }
}
