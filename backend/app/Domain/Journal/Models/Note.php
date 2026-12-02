<?php

namespace App\Domain\Journal\Models;

use App\Domain\Shared\Crypto\Encrypted;
use App\Domain\Shared\Models\OwnedModel;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;

/** Undated note (FR-JRN-007): title, body, tags, pinned. Title and body are encrypted (ADR-0008). */
final class Note extends OwnedModel
{
    protected $table = 'notes';

    protected $fillable = ['title', 'body', 'is_pinned'];

    protected function casts(): array
    {
        return ['is_pinned' => 'boolean', 'version' => 'integer', 'title' => Encrypted::class, 'body' => Encrypted::class];
    }

    /** @return BelongsToMany<JournalTag, $this> */
    public function tags(): BelongsToMany
    {
        return $this->belongsToMany(JournalTag::class, 'note_tags', 'note_id', 'tag_id')->orderBy('name');
    }
}
