<?php

namespace App\Http\Resources;

use App\Domain\Journal\Models\JournalEntry;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Full entry for its owner (FR-JRN-001). `attachments` is set by the controller from JournalAttachments.
 *
 * @mixin JournalEntry
 */
final class JournalEntryResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $files = $this->resource->getAttribute('attachment_list') ?? collect();

        return [
            ...JournalEntrySummaryResource::fields($this->resource),
            'body' => $this->entry_type === 'free' ? $this->body : null,
            'items' => $this->entry_type === 'gratitude' ? $this->gratitudeItems() : null,
            'answers' => $this->entry_type === 'reflection' ? $this->reflectionAnswers() : null,
            'attachments' => $files->map(fn ($f) => [
                'id' => $f->id,
                'mime_type' => $f->mime_type,
                'byte_size' => $f->byte_size,
                'width_px' => $f->width_px,
                'height_px' => $f->height_px,
                'url' => "/api/v1/journal-attachments/{$f->id}",
            ])->values()->all(),
        ];
    }
}
