<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

final class WaterEntryResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'amount_ml' => $this->amount_ml,
            'local_date' => $this->local_date->toDateString(),
            'occurred_at' => $this->occurred_at->toIso8601ZuluString(),
            'version' => $this->version,
        ];
    }
}
