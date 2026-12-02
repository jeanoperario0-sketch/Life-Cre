<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** FR-JRN-007: one note with its body. Lists use NoteSummaryResource. */
final class NoteResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [...NoteSummaryResource::fields($this->resource), 'body' => $this->body];
    }
}
