<?php

namespace App\Http\Resources;

use App\Domain\EmotionalCare\Models\MoodCheckin;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

final class MoodCheckinResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'mood' => $this->mood,
            'label' => MoodCheckin::LABELS[$this->mood],
            'note' => $this->note,
            'occurred_at' => $this->occurred_at->toIso8601ZuluString(),
            'local_date' => $this->local_date->toDateString(),
            'tags' => $this->tags->map(fn ($t) => $t->tag_code !== null
                ? ['code' => $t->tag_code, 'emotion_tag_id' => null, 'name' => ucfirst($t->tag_code)]
                : ['code' => null, 'emotion_tag_id' => $t->emotion_tag_id, 'name' => $t->emotionTag?->name])->values(),
            'version' => $this->version,
        ];
    }
}
