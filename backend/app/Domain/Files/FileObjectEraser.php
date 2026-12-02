<?php

namespace App\Domain\Files;

use App\Domain\Shared\Contracts\UserDataEraser;
use Illuminate\Support\Facades\Storage;

/** Account deletion: stored files, which the database cascade cannot reach (ADR-0012, ADR-0013). */
final class FileObjectEraser implements UserDataEraser
{
    public function erase(string $ownerId): void
    {
        Storage::disk('files')->deleteDirectory("files/{$ownerId}");
    }
}
