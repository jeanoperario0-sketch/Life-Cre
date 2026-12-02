<?php

namespace App\Domain\PhysicalCare\Models;

use App\Domain\Shared\Models\OwnedModel;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** FR-PHY-003 exercise log. Built-in type code or the member's own type (exactly one). */
final class Activity extends OwnedModel
{
    protected $table = 'activities';

    public const TYPE_CODES = ['walk', 'run', 'cycle', 'swim', 'strength', 'yoga', 'sport', 'other'];

    public const INTENSITIES = ['low', 'moderate', 'high'];

    protected $fillable = ['type_code', 'custom_type_id', 'started_at', 'local_date', 'duration_minutes', 'distance_m', 'intensity', 'note'];

    protected function casts(): array
    {
        return [
            'started_at' => 'immutable_datetime',
            'local_date' => 'date:Y-m-d',
            'duration_minutes' => 'integer',
            'distance_m' => 'integer',
            'version' => 'integer',
        ];
    }

    /** @return BelongsTo<ActivityType, $this> */
    public function customType(): BelongsTo
    {
        return $this->belongsTo(ActivityType::class, 'custom_type_id');
    }
}
