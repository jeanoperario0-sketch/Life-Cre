<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

final class SleepLogResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'bed_at' => $this->bed_at->toIso8601ZuluString(),
            'wake_at' => $this->wake_at->toIso8601ZuluString(),
            'local_date' => $this->local_date->toDateString(),
            'duration_minutes' => $this->durationMinutes(),
            'quality' => $this->quality,
            'note' => $this->note,
            'version' => $this->version,
        ];
    }
}
