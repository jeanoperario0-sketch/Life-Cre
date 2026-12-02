<?php

namespace App\Domain\Journal\Models;

use App\Domain\Shared\Models\OwnedModel;

/** Tag shared by entries and notes. Plaintext so it can filter (ADR-0008 §5); the interface says so. */
final class JournalTag extends OwnedModel
{
    protected $table = 'journal_tags';

    public const UPDATED_AT = null;

    protected bool $versioned = false;

    protected $fillable = ['name'];
}
