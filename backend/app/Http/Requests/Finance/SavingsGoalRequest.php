<?php

namespace App\Http\Requests\Finance;

use Illuminate\Foundation\Http\FormRequest;

final class SavingsGoalRequest extends FormRequest
{
    public function rules(): array
    {
        $creating = $this->isMethod('POST');

        return [
            'name' => [$creating ? 'required' : 'sometimes', 'string', 'max:80', 'regex:/\S/'],
            'target_amount' => [$creating ? 'required' : 'sometimes'],
            'target_date' => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            'version' => $creating ? ['prohibited'] : ['required', 'integer', 'min:1'],
        ];
    }

    public function messages(): array
    {
        return ['name.required' => 'Name the goal.', 'name.regex' => 'Name the goal.', 'target_amount.required' => 'Enter a target greater than 0, like 1000.00.'];
    }
}
