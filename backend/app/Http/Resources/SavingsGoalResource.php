<?php

namespace App\Http\Resources;

use App\Domain\Shared\Money\Amount;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * SavingsGoal with computed progress (FR-FIN-005). percent is rounded down and capped at 100;
 * saved_minor is exact and may exceed the target.
 */
final class SavingsGoalResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $saved = (int) ($this->getAttribute('saved_minor') ?? 0);
        $contributions = $this->getAttribute('contribution_list');

        return [
            'id' => $this->id,
            'name' => $this->name,
            'target_amount_minor' => $this->target_amount_minor,
            'target_amount' => Amount::decimal($this->target_amount_minor, $this->currency),
            'currency' => $this->currency,
            'target_date' => $this->target_date?->toDateString(),
            'archived_at' => $this->archived_at?->toIso8601ZuluString(),
            'saved_minor' => $saved,
            'remaining_minor' => max($this->target_amount_minor - $saved, 0),
            'percent' => min(Amount::percent($saved, $this->target_amount_minor) ?? 0, 100),
            'reached' => $saved >= $this->target_amount_minor,
            'contribution_count' => (int) ($this->getAttribute('contribution_count') ?? 0),
            'created_at' => $this->created_at->toIso8601ZuluString(),
            'updated_at' => $this->updated_at->toIso8601ZuluString(),
            'version' => $this->version,
            'contributions' => $contributions === null ? null : $contributions->map(fn ($c) => [
                'id' => $c->id,
                'amount_minor' => $c->amount_minor,
                'amount' => Amount::decimal($c->amount_minor, $c->currency),
                'currency' => $c->currency,
                'local_date' => $c->local_date->toDateString(),
                'note' => $c->note,
                'created_at' => $c->created_at->toIso8601ZuluString(),
                'version' => $c->version,
            ])->values()->all(),
        ];
    }
}
