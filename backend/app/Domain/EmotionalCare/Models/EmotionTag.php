<?php

namespace App\Domain\EmotionalCare\Models;

use App\Domain\Shared\Models\OwnedModel;

/** Member-created emotion tag (FR-EMO-001 "plus custom"). */
final class EmotionTag extends OwnedModel
{
    protected $table = 'emotion_tags';

    public const UPDATED_AT = null;

    protected bool $versioned = false;

    protected $fillable = ['name'];
}
