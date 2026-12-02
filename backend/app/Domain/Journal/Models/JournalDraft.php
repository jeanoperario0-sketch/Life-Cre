<?php

namespace App\Domain\Journal\Models;

use App\Domain\Shared\Crypto\Encrypted;
use App\Domain\Shared\Models\OwnedModel;

/** Server-side autosave (FR-JRN-006). One per entry and one for a new entry; purged after DATA-006. */
final class JournalDraft extends OwnedModel
{
    protected $table = 'journal_drafts';

    protected bool $versioned = false;

    protected $fillable = ['journal_entry_id', 'entry_type', 'entry_date', 'title', 'body'];

    protected function casts(): array
    {
        return ['entry_date' => 'date:Y-m-d', 'title' => Encrypted::class, 'body' => Encrypted::class];
    }
}
