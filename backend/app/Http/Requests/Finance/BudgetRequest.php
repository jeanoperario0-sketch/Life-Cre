<?php

namespace App\Http\Requests\Finance;

use Illuminate\Foundation\Http\FormRequest;

final class BudgetRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'category_id' => ['present', 'nullable', 'uuid'],
            'amount' => ['required'],
            'month' => ['sometimes', 'nullable', 'string'],
            'version' => ['sometimes', 'nullable', 'integer', 'min:1'],
        ];
    }

    public function messages(): array
    {
        return ['category_id.present' => 'Choose a category, or null for the overall budget.', 'amount.required' => 'Enter an amount greater than 0, like 300.00.'];
    }
}
