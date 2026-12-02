<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

final class GratitudeEntryResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'items' => $this->gratitudeItems(),
            'entry_date' => $this->entry_date->toDateString(),
            'mood_checkin_id' => $this->mood_checkin_id,
            'created_at' => $this->created_at->toIso8601ZuluString(),
            'version' => $this->version,
        ];
    }
}
