<?php

namespace App\Domain\Journal\Actions;

use App\Domain\Files\Actions\StoreImage;
use App\Domain\Files\Models\FileObject;
use App\Domain\Journal\Models\JournalEntry;
use App\Domain\Shared\Errors\ApiException;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/** Image attachments on entries (FR-JRN-008, ADR-0012): up to 20 per entry, owner-only. */
final class JournalAttachments
{
    public function __construct(private readonly StoreImage $images) {}

    public function attach(JournalEntry $entry, UploadedFile $file): FileObject
    {
        $stored = $this->images->store($entry->owner_id, $file, 'journal_attachment');
        try {
            DB::transaction(function () use ($entry, $stored) {
                DB::table('journal_entries')->where('id', $entry->id)->lockForUpdate()->first();
                $positions = DB::table('journal_entry_attachments')->where('journal_entry_id', $entry->id)->pluck('position')->all();
                $max = (int) config('lifeos.attachments_per_entry');
                if (count($positions) >= $max) {
                    throw ApiException::field('too_many_attachments', 'file', "An entry can hold up to {$max} images.");
                }
                DB::table('journal_entry_attachments')->insert([
                    'owner_id' => $entry->owner_id,
                    'journal_entry_id' => $entry->id,
                    'file_object_id' => $stored->id,
                    'position' => min(array_diff(range(0, $max - 1), $positions)),
                    'created_at' => now(),
                ]);
            });
        } catch (\Throwable $e) {
            StoreImage::forget([$stored]);
            throw $e;
        }

        return $stored;
    }

    /** @return Collection<int, FileObject> in position order */
    public function for(JournalEntry $entry): Collection
    {
        $ids = DB::table('journal_entry_attachments')->where('owner_id', $entry->owner_id)
            ->where('journal_entry_id', $entry->id)->orderBy('position')->pluck('file_object_id');

        return FileObject::query()->whereIn('id', $ids)->get()->sortBy(fn ($f) => $ids->search($f->id))->values();
    }

    /** The stored file only when it belongs to one of the caller's entries. */
    public function find(string $fileId): FileObject
    {
        $file = FileObject::query()->where('purpose', 'journal_attachment')->findOrFail($fileId);
        abort_unless(DB::table('journal_entry_attachments')->where('owner_id', $file->owner_id)->where('file_object_id', $file->id)->exists(), 404);

        return $file;
    }

    public function detach(JournalEntry $entry, string $fileId): void
    {
        $file = FileObject::query()->whereKey($fileId)->firstOrFail();
        $linked = DB::table('journal_entry_attachments')->where('journal_entry_id', $entry->id)->where('file_object_id', $file->id)->delete();
        abort_if($linked === 0, 404);
        StoreImage::forget([$file]);
    }

    /** Deletes the entry, its links (cascade), its draft (cascade) and its stored files (FR-JRN-005). */
    public function deleteEntry(JournalEntry $entry): void
    {
        $files = $this->for($entry);
        DB::transaction(fn () => $entry->delete());
        StoreImage::forget($files);
    }
}
