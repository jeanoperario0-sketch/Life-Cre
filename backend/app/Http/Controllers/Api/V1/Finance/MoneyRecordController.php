<?php

namespace App\Http\Controllers\Api\V1\Finance;

use App\Domain\Finance\Actions\RecordMoney;
use App\Domain\Shared\Money\Month;
use App\Http\Controllers\Controller;
use App\Http\Requests\Finance\MoneyRecordRequest;
use App\Http\Resources\MoneyRecordResource;
use App\Http\Support\CursorPage;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Gate;

/** Expenses (FR-FIN-001) and income (FR-FIN-003). `kind` is a fixed route default: expenses or incomes. */
final class MoneyRecordController extends Controller
{
    public function __construct(private readonly RecordMoney $records) {}

    /** Newest first, cursor-paginated; optionally one month and one category. */
    public function index(Request $request): JsonResponse
    {
        $kind = self::kind($request);
        $data = $request->validate(['month' => ['nullable', 'string'], 'category_id' => ['nullable', 'uuid']]);
        $class = RecordMoney::KINDS[$kind][0];
        $query = $class::query()->with('category')
            ->when($data['month'] ?? null, function ($q, $key) {
                $month = Month::of($key);
                $q->whereBetween('local_date', [$month->first, $month->last]);
            })
            ->when($data['category_id'] ?? null, fn ($q, $id) => $q->where('category_id', $id))
            ->orderByDesc('local_date')->orderByDesc('id');

        return CursorPage::respond($query, MoneyRecordResource::class, $request);
    }

    public function store(MoneyRecordRequest $request): JsonResponse
    {
        $kind = self::kind($request);
        $record = $this->records->create($kind, $request->user(), $request->validated());

        return (new MoneyRecordResource($record->load('category')))->response()->setStatusCode(201);
    }

    public function show(Request $request, string $id): MoneyRecordResource
    {
        return new MoneyRecordResource($this->find(self::kind($request), $id, 'view'));
    }

    public function update(MoneyRecordRequest $request, string $id): MoneyRecordResource
    {
        $kind = self::kind($request);
        $record = $this->find($kind, $id, 'update');
        $request->attributes->set('version_conflict_resource', MoneyRecordResource::class);

        return new MoneyRecordResource($this->records->update($kind, $request->user(), $record, $request->validated())->load('category'));
    }

    public function destroy(Request $request, string $id): Response
    {
        $this->find(self::kind($request), $id, 'delete')->delete();

        return response()->noContent();
    }

    /** The route default names the table: expenses or incomes (routes/api.php). */
    private static function kind(Request $request): string
    {
        $kind = $request->route()->defaults['kind'] ?? null;

        return array_key_exists((string) $kind, RecordMoney::KINDS) ? $kind : abort(404);
    }

    private function find(string $kind, string $id, string $ability): mixed
    {
        $class = RecordMoney::KINDS[$kind][0];
        $record = $class::query()->with('category')->findOrFail($id);
        Gate::authorize($ability, $record);

        return $record;
    }
}
