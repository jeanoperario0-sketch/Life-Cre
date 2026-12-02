<?php

namespace App\Domain\EmotionalCare\Models;

use App\Domain\Shared\Models\OwnedModel;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * FR-EMO-001. A self-reported 1–5 value with optional tags and note.
 * Never analysed, scored or labelled (FR-EMO-005).
 */
final class MoodCheckin extends OwnedModel
{
    protected $table = 'mood_checkins';

    protected $fillable = ['mood', 'note', 'occurred_at', 'local_date'];

    public const LABELS = [1 => 'Low', 2 => 'Meh', 3 => 'Okay', 4 => 'Good', 5 => 'Great'];

    /** Placeholder content pending approval with OQ-13 (ERD DB-05). */
    public const TAG_CODES = ['calm', 'happy', 'grateful', 'hopeful', 'proud', 'tired', 'stressed', 'anxious', 'sad', 'angry', 'lonely', 'overwhelmed'];

    protected function casts(): array
    {
        return [
            'mood' => 'integer',
            'occurred_at' => 'immutable_datetime',
            'local_date' => 'date:Y-m-d',
            'version' => 'integer',
        ];
    }

    /** @return HasMany<MoodCheckinTag, $this> */
    public function tags(): HasMany
    {
        return $this->hasMany(MoodCheckinTag::class, 'mood_checkin_id');
    }
}
