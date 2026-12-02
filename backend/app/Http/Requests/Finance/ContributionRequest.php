<?php

namespace App\Http\Requests\Finance;

use Illuminate\Foundation\Http\FormRequest;

final class ContributionRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'amount' => ['required'],
            'local_date' => ['sometimes', 'nullable', 'date_format:Y-m-d', 'after_or_equal:1900-01-01'],
            'note' => ['sometimes', 'nullable', 'string', 'max:1000'],
        ];
    }

    public function messages(): array
    {
        return ['amount.required' => 'Enter an amount greater than 0, like 12.50.'];
    }
}
