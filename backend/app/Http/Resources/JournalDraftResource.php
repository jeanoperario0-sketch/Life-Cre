<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

final class JournalDraftResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'journal_entry_id' => $this->journal_entry_id,
            'entry_type' => $this->entry_type,
            'entry_date' => $this->entry_date->toDateString(),
            'title' => $this->title,
            'body' => $this->body,
            'updated_at' => $this->updated_at->toIso8601ZuluString(),
        ];
    }
}
