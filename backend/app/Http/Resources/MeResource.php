<?php

namespace App\Http\Resources;

use App\Domain\Identity\Models\User;
use App\Domain\Shared\Money\Currency;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** Contract: docs/api/openapi.yaml → Me. @mixin User */
final class MeResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        /** @var User $user */
        $user = $this->resource;

        return [
            'id' => $user->id,
            'email' => $user->email,
            'display_name' => $user->display_name,
            'state' => $user->state,
            'email_verified' => $user->email_verified_at !== null,
            'time_zone' => $user->time_zone,
            'locale' => $user->locale,
            'currency' => $user->currency,
            'currency_minor_unit' => Currency::exponent($user->currency) ?? 2,
            'week_start' => (int) $user->week_start,
            'theme' => $user->theme,
            'units' => $user->units,
            'show_streaks' => (bool) $user->show_streaks,
            'visible_modules' => $user->visibleModules(),
            'two_factor_enabled' => $user->hasTwoFactorEnabled(),
            'version' => (int) $user->version,
        ];
    }
}
