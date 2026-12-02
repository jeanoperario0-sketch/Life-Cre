<?php

namespace App\Http\Controllers\Api\V1\Privacy;

use App\Domain\Audit\SecurityEventRecorder;
use App\Domain\Privacy\Jobs\BuildExport;
use App\Domain\Privacy\Models\DataExport;
use App\Domain\Shared\Errors\ApiException;
use App\Http\Controllers\Controller;
use App\Http\Resources\DataExportResource;
use App\Http\Support\CursorPage;
use App\Http\Support\Reauthenticate;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\StreamedResponse;

/** FR-CORE-013 / US-014. Download is owner-checked; other accounts get 404. */
final class ExportController extends Controller
{
    public function store(Request $request, Reauthenticate $reauth, SecurityEventRecorder $audit): JsonResponse
    {
        $data = $request->validate(['current_password' => ['required', 'string'], 'code' => ['nullable', 'string']]);
        $user = $request->user();
        $reauth->check($user, $data['current_password'], $data['code'] ?? null);

        if (DataExport::query()->whereIn('status', ['queued', 'running'])->exists()) {
            throw new ApiException('export_in_progress', 'An export is already being prepared.', 409);
        }
        $export = new DataExport;
        $export->save();
        $audit->member('export_requested', $user->id, ['export_id' => $export->id]);
        BuildExport::dispatch($user->id, $export->id);

        return (new DataExportResource($export->fresh()))->response()->setStatusCode(202);
    }

    public function index(Request $request): JsonResponse
    {
        return CursorPage::respond(DataExport::query()->orderByDesc('created_at')->orderByDesc('id'), DataExportResource::class, $request);
    }

    public function show(string $id): DataExportResource
    {
        return new DataExportResource(DataExport::query()->findOrFail($id));
    }

    public function download(Request $request, string $id, SecurityEventRecorder $audit): StreamedResponse
    {
        $export = DataExport::query()->findOrFail($id);
        if (! $export->isDownloadable()) {
            throw new ApiException('export_expired', 'This export has expired. Request a new export.', 410);
        }
        $export->forceFill(['downloaded_at' => $export->downloaded_at ?? now()])->save();
        $audit->member('export_downloaded', $request->user()->id, ['export_id' => $export->id]);

        return Storage::disk('exports')->download($export->storage_key, 'life-os-export.zip', [
            'Content-Type' => 'application/zip',
        ]);
    }
}
