<?php

namespace App\Http\Requests\Finance;

use Illuminate\Foundation\Http\FormRequest;

final class CategoryRequest extends FormRequest
{
    public function rules(): array
    {
        $creating = $this->isMethod('POST');

        return [
            'kind' => $creating ? ['required', 'in:expense,income'] : ['prohibited'],
            'name' => ['required', 'string', 'max:40', 'regex:/\S/'],
            'version' => $creating ? ['prohibited'] : ['required', 'integer', 'min:1'],
        ];
    }

    public function messages(): array
    {
        return ['name.required' => 'Name the category.', 'name.regex' => 'Name the category.', 'name.max' => 'Keep the name to 40 characters or fewer.'];
    }
}
