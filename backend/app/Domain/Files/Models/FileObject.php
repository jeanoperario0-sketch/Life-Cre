<?php

namespace App\Domain\Files\Models;

use App\Domain\Shared\Models\OwnedModel;

/** Stored file metadata (FR-CORE-015, ADR-0012). The bytes live on the private `files` disk. */
final class FileObject extends OwnedModel
{
    protected $table = 'file_objects';

    public const UPDATED_AT = null;

    protected bool $versioned = false;

    protected $fillable = ['purpose', 'storage_key', 'mime_type', 'byte_size', 'width_px', 'height_px', 'sha256'];

    protected function casts(): array
    {
        return ['byte_size' => 'integer', 'width_px' => 'integer', 'height_px' => 'integer'];
    }

    public function extension(): string
    {
        return ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp'][$this->mime_type] ?? 'bin';
    }
}
