<?php

namespace App\Domain\PersonalDevelopment\Models;

use App\Domain\Shared\Models\OwnedModel;

/** Library item (FR-DEV-003): reading or watching list with page or percent progress. */
final class LibraryItem extends OwnedModel
{
    protected $table = 'library_items';

    protected $fillable = ['title', 'creator', 'item_type', 'status', 'progress_mode', 'current_page', 'total_pages', 'progress_percent', 'rating', 'notes'];

    protected function casts(): array
    {
        return ['version' => 'integer', 'current_page' => 'integer', 'total_pages' => 'integer', 'progress_percent' => 'integer', 'rating' => 'integer'];
    }
}
