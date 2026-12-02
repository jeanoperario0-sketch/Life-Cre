<?php

namespace App\Http\Controllers\Api\V1\Finance;

use App\Domain\Finance\Actions\ManageCategories;
use App\Domain\Finance\Models\FinanceCategory;
use App\Http\Controllers\Controller;
use App\Http\Requests\Finance\CategoryRequest;
use App\Http\Resources\FinanceCategoryResource;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;

/** FR-FIN-002, FR-FIN-003 (US-101). */
final class FinanceCategoryController extends Controller
{
    public function __construct(private readonly ManageCategories $categories) {}

    public function index(Request $request): JsonResponse
    {
        $data = $request->validate(['kind' => ['required', 'in:expense,income']]);
        ManageCategories::ensureDefaults($request->user()->id);
        $list = FinanceCategory::query()->where('kind', $data['kind'])->orderBy('position')->orderBy('id')->get();
        $counts = DB::table(ManageCategories::TABLES[$data['kind']])->where('owner_id', $request->user()->id)
            ->groupBy('category_id')->selectRaw('category_id, count(*) AS n')->pluck('n', 'category_id');
        $list->each(fn (FinanceCategory $c) => $c->setAttribute('record_count', (int) ($counts[$c->id] ?? 0)));

        return new JsonResponse(['data' => FinanceCategoryResource::collection($list)->resolve($request)]);
    }

    public function store(CategoryRequest $request): JsonResponse
    {
        $data = $request->validated();
        ManageCategories::ensureDefaults($request->user()->id);

        return (new FinanceCategoryResource($this->categories->create($data['kind'], $data['name'])))->response()->setStatusCode(201);
    }

    public function update(CategoryRequest $request, string $id): FinanceCategoryResource
    {
        $category = FinanceCategory::query()->findOrFail($id);
        Gate::authorize('update', $category);
        $data = $request->validated();

        return new FinanceCategoryResource($this->categories->rename($category, $data['name'], (int) $data['version']));
    }

    /** Records in the category move to `replacement_id` in the same transaction (US-101 AC3). */
    public function destroy(Request $request, string $id): JsonResponse
    {
        $data = $request->validate(['replacement_id' => ['nullable', 'uuid']]);
        $category = FinanceCategory::query()->findOrFail($id);
        Gate::authorize('delete', $category);
        $moved = $this->categories->delete($category, $data['replacement_id'] ?? null);

        return new JsonResponse(['data' => ['moved' => $moved]]);
    }
}
