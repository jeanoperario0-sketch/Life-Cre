<?php

namespace App\Domain\Privacy\Models;

use App\Domain\Shared\Models\OwnedModel;

/** FR-CORE-013 export request. The archive itself lives on the private `exports` disk. */
final class DataExport extends OwnedModel
{
    protected $table = 'data_exports';

    public const UPDATED_AT = null;

    protected bool $versioned = false;

    protected function casts(): array
    {
        return [
            'created_at' => 'immutable_datetime',
            'started_at' => 'immutable_datetime',
            'completed_at' => 'immutable_datetime',
            'expires_at' => 'immutable_datetime',
            'downloaded_at' => 'immutable_datetime',
            'byte_size' => 'integer',
        ];
    }

    public function isDownloadable(): bool
    {
        return $this->status === 'ready' && $this->expires_at !== null && $this->expires_at->isFuture();
    }
}
