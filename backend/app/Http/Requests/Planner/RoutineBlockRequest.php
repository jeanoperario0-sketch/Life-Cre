<?php

namespace App\Http\Requests\Planner;

use Illuminate\Foundation\Http\FormRequest;

/** FR-PLAN-003 / US-072. End before start means the block crosses midnight; equal times are rejected. */
final class RoutineBlockRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'name' => ['required', 'string', 'max:80', 'regex:/\S/'],
            'life_area' => ['nullable', 'string', 'max:40'],
            'start_time' => ['required', 'date_format:H:i'],
            'end_time' => ['required', 'date_format:H:i', 'different:start_time'],
            'weekdays' => ['required', 'array', 'min:1', 'max:7'],
            'weekdays.*' => ['integer', 'between:1,7', 'distinct'],
            'version' => $this->isMethod('POST') ? ['prohibited'] : ['required', 'integer', 'min:1'],
        ];
    }

    public function messages(): array
    {
        return [
            'name.required' => 'Give the block a name.',
            'name.regex' => 'Give the block a name.',
            'name.max' => 'Keep the name to 80 characters or fewer.',
            'start_time.*' => 'Use a time like 09:00.',
            'end_time.date_format' => 'Use a time like 12:00.',
            'end_time.required' => 'Use a time like 12:00.',
            'end_time.different' => 'The end time must differ from the start time.',
            'weekdays.required' => 'Choose at least one day.',
            'weekdays.min' => 'Choose at least one day.',
        ];
    }
}
