<?php

namespace App\Domain\EmotionalCare\Models;

use App\Domain\Shared\Models\OwnedModel;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

final class MoodCheckinTag extends OwnedModel
{
    protected $table = 'mood_checkin_tags';

    public const UPDATED_AT = null;

    protected bool $versioned = false;

    protected $fillable = ['mood_checkin_id', 'tag_code', 'emotion_tag_id'];

    /** @return BelongsTo<EmotionTag, $this> */
    public function emotionTag(): BelongsTo
    {
        return $this->belongsTo(EmotionTag::class, 'emotion_tag_id');
    }
}
