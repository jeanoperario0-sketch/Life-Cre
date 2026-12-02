<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

final class FinanceCategoryResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'kind' => $this->kind,
            'name' => $this->name,
            'is_default' => $this->is_default,
            'position' => $this->position,
            'record_count' => (int) ($this->getAttribute('record_count') ?? 0),
            'version' => $this->version,
        ];
    }
}
