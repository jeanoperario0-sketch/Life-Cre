<?php

namespace App\Http\Resources;

use App\Domain\Shared\Money\Amount;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** Expense or Income (docs/api/openapi.yaml → MoneyRecord). */
final class MoneyRecordResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'category' => ['id' => $this->category_id, 'name' => $this->category?->name ?? ''],
            'amount_minor' => $this->amount_minor,
            'amount' => Amount::decimal($this->amount_minor, $this->currency),
            'currency' => $this->currency,
            'local_date' => $this->local_date->toDateString(),
            'note' => $this->note,
            'created_at' => $this->created_at->toIso8601ZuluString(),
            'updated_at' => $this->updated_at->toIso8601ZuluString(),
            'version' => $this->version,
        ];
    }
}
