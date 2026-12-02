<?php

namespace App\Http\Requests\Account;

use App\Domain\Identity\Actions\AccountDefaults;
use Closure;
use Illuminate\Foundation\Http\FormRequest;

/** FR-CORE-009, FR-CORE-010. Email changes use a separate re-authenticated flow. */
final class UpdateProfileRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'version' => ['required', 'integer', 'min:1'],
            'display_name' => ['sometimes', 'string', 'min:1', 'max:80'],
            'time_zone' => ['sometimes', 'string', 'max:64', function (string $attr, mixed $value, Closure $fail) {
                if (! is_string($value) || ! AccountDefaults::isTimeZone($value)) {
                    $fail('Choose a time zone from the list, for example Asia/Manila.');
                }
            }],
            'locale' => ['sometimes', 'string', 'regex:/^[a-z]{2,3}(-[A-Z]{2})?$/'],
            'currency' => ['sometimes', 'string', function (string $attr, mixed $value, Closure $fail) {
                if (! is_string($value) || ! AccountDefaults::isCurrency($value)) {
                    $fail('Choose a currency code such as USD or PHP.');
                }
            }],
            'week_start' => ['sometimes', 'integer', 'between:1,7'],
            'theme' => ['sometimes', 'in:light,dark,system'],
            'units' => ['sometimes', 'in:metric,imperial'],
            'show_streaks' => ['sometimes', 'boolean'],
        ];
    }
}
