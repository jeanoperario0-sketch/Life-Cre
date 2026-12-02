<?php

namespace App\Domain\Files\Actions;

use App\Domain\Files\Models\FileObject;
use App\Domain\Shared\Errors\ApiException;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

/**
 * Image upload pipeline (ADR-0012 §5): size limit P-12, type checked from the bytes (not the name or
 * the client's header), camera orientation applied, then re-encoded, which drops EXIF and other metadata
 * (location included). Keys are server UUIDs under `files/{owner}/`; member input never forms a key.
 */
final class StoreImage
{
    private const TYPES = [IMAGETYPE_JPEG => 'image/jpeg', IMAGETYPE_PNG => 'image/png', IMAGETYPE_WEBP => 'image/webp'];

    private const MAX_PIXELS = 40_000_000;

    public function store(string $ownerId, UploadedFile $file, string $purpose): FileObject
    {
        $path = $file->getRealPath();
        if ($path === false || $file->getSize() > (int) config('lifeos.upload_max_kb') * 1024) {
            throw ApiException::field('file_too_large', 'file', 'Choose an image of 10 MB or less.');
        }
        $info = @getimagesize($path);
        if ($info === false || ! isset(self::TYPES[$info[2]])) {
            throw ApiException::field('unsupported_file', 'file', 'Choose a JPEG, PNG or WebP image.');
        }
        if ($info[0] * $info[1] > self::MAX_PIXELS) {
            throw ApiException::field('unsupported_file', 'file', 'This image is too large to process. Choose a smaller one.');
        }

        $image = @imagecreatefromstring((string) file_get_contents($path));
        if ($image === false) {
            throw ApiException::field('unsupported_file', 'file', "This image couldn't be read. Choose another one.");
        }
        $mime = self::TYPES[$info[2]];
        if ($mime === 'image/jpeg') {
            $image = $this->orient($image, $path);
        }

        ob_start();
        match ($mime) {
            'image/png' => (imagesavealpha($image, true) && imagepng($image, null, 6)),
            'image/webp' => imagewebp($image, null, 85),
            default => imagejpeg($image, null, 88),
        };
        $bytes = (string) ob_get_clean();
        $width = imagesx($image);
        $height = imagesy($image);
        imagedestroy($image);

        $id = (string) Str::uuid7();
        $key = "files/{$ownerId}/{$id}";
        Storage::disk('files')->put($key, $bytes);

        $object = new FileObject;
        $object->forceFill(['id' => $id]);
        $object->fill([
            'purpose' => $purpose,
            'storage_key' => $key,
            'mime_type' => $mime,
            'byte_size' => strlen($bytes),
            'width_px' => $width,
            'height_px' => $height,
            'sha256' => hash('sha256', $bytes),
        ])->save();

        return $object;
    }

    /** Applies EXIF orientation before the metadata is dropped, so phone photos stay upright. */
    private function orient(\GdImage $image, string $path): \GdImage
    {
        $exif = function_exists('exif_read_data') ? @exif_read_data($path) : false;
        $turn = match ((int) (($exif ?: [])['Orientation'] ?? 1)) {
            3 => 180, 6 => -90, 8 => 90, default => 0,
        };

        return $turn === 0 ? $image : (imagerotate($image, $turn, 0) ?: $image);
    }

    /** Removes stored bytes and rows. Called after the owning record is gone. @param iterable<FileObject> $files */
    public static function forget(iterable $files): void
    {
        foreach ($files as $file) {
            Storage::disk('files')->delete($file->storage_key);
            $file->delete();
        }
    }
}
