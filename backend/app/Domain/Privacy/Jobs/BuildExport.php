<?php

namespace App\Domain\Privacy\Jobs;

use App\Domain\Identity\Models\User;
use App\Domain\Identity\Notifications\AccountNotice;
use App\Domain\Notifications\Models\AppNotification;
use App\Domain\Privacy\ExporterRegistry;
use App\Domain\Privacy\Models\DataExport;
use App\Domain\Shared\Ownership\OwnerContext;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Support\Facades\Storage;
use Throwable;
use ZipArchive;

/**
 * FR-CORE-013 / W-08. Payload carries ids only (ADR-0009). Runs as the owner (ADR-0004).
 *
 * Phase 13: a retry rebuilds an export left 'running' by a failed attempt, the temporary archive is always
 * removed, and an export that fails every attempt is marked 'failed' so the member can request a new one.
 */
final class BuildExport implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable;

    public int $tries = 5;

    public function __construct(public readonly string $ownerId, public readonly string $exportId)
    {
        $this->onQueue('exports');
    }

    public function handle(OwnerContext $context, ExporterRegistry $registry): void
    {
        $context->runAs($this->ownerId, function () use ($registry) {
            $export = DataExport::query()->find($this->exportId);
            if (! $export || ! in_array($export->status, ['queued', 'running'], true)) {
                return;
            }
            $export->forceFill(['status' => 'running', 'started_at' => now()])->save();

            $tmp = tempnam(sys_get_temp_dir(), 'lifeos-export-');
            try {
                [$key, $size] = $this->build($tmp, $registry, $export->id);
            } finally {
                // The archive holds decrypted journal and finance data; never leave it in the temp directory.
                @unlink($tmp);
            }

            $export->forceFill([
                'status' => 'ready',
                'storage_key' => $key,
                'byte_size' => $size,
                'completed_at' => now(),
                'expires_at' => now()->addHours((int) config('lifeos.export_link_hours')),
            ])->save();

            AppNotification::send($this->ownerId, 'export_ready', 'export_ready.ready', ['link' => '/settings/privacy']);
            User::query()->find($this->ownerId)?->notify(new AccountNotice('export_ready'));
        });
    }

    /** After the last attempt: mark the export failed so the one-active-export rule lets the member try again. */
    public function failed(?Throwable $e): void
    {
        app(OwnerContext::class)->runAs($this->ownerId, function () {
            DataExport::query()->whereKey($this->exportId)->whereIn('status', ['queued', 'running'])
                ->update(['status' => 'failed', 'completed_at' => now()]);
        });
    }

    /** @return array{0: string, 1: int|null} storage key and byte size */
    private function build(string $tmp, ExporterRegistry $registry, string $exportId): array
    {
        $zip = new ZipArchive;
        $zip->open($tmp, ZipArchive::OVERWRITE);
        $zip->addFromString('README.txt', "Life OS data export\nCreated: ".now()->toIso8601ZuluString()."\nEach folder holds one area as JSON and CSV.\n");
        foreach ($registry->exporters() as $exporter) {
            foreach ($exporter->export($this->ownerId) as $path => $contents) {
                $zip->addFromString($exporter->section().'/'.$path, $contents);
            }
        }
        $zip->close();

        $key = "exports/{$this->ownerId}/{$exportId}.zip";
        Storage::disk('exports')->put($key, (string) file_get_contents($tmp));

        return [$key, filesize($tmp) ?: null];
    }
}
