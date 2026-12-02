<?php

namespace App\Http\Requests\SelfCare;

use App\Domain\PhysicalCare\Models\Meal;
use Illuminate\Foundation\Http\FormRequest;

final class MealRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'meal_type' => ['required', 'in:'.implode(',', Meal::TYPES)],
            'eaten_at' => ['required', 'date'],
            'description' => ['required', 'string', 'max:1000', 'regex:/\S/'],
            'version' => [$this->isMethod('PATCH') ? 'required' : 'prohibited', 'integer', 'min:1'],
        ];
    }

    public function messages(): array
    {
        return [
            'meal_type.in' => 'Choose breakfast, lunch, dinner or snack.',
            'description.required' => 'Describe what you ate.',
            'description.regex' => 'Describe what you ate.',
            'description.max' => 'Keep it to 1,000 characters or fewer.',
        ];
    }
}
