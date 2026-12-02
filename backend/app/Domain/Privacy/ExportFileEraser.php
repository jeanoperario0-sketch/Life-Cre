<?php

namespace App\Domain\Privacy;

use App\Domain\Shared\Contracts\UserDataEraser;
use Illuminate\Support\Facades\Storage;

/** Deletes export archives, which the database cascade cannot reach (ADR-0013). */
final class ExportFileEraser implements UserDataEraser
{
    public function erase(string $ownerId): void
    {
        Storage::disk('exports')->deleteDirectory("exports/{$ownerId}");
    }
}
