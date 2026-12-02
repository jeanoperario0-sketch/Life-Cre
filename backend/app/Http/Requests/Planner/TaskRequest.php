<?php

namespace App\Http\Requests\Planner;

use Illuminate\Foundation\Http\FormRequest;

/** FR-PLAN-001 / US-070. PATCH sends the full editable representation plus version. */
final class TaskRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'title' => ['required', 'string', 'max:200', 'regex:/\S/'],
            'notes' => ['nullable', 'string', 'max:4000'],
            'due_date' => ['nullable', 'date_format:Y-m-d'],
            'due_time' => ['nullable', 'date_format:H:i'],
            'priority' => ['sometimes', 'in:low,medium,high'],
            'recurrence' => ['nullable', 'in:daily,weekly,monthly'],
            'reminder' => ['sometimes', 'boolean'],
            'version' => $this->isMethod('POST') ? ['prohibited'] : ['required', 'integer', 'min:1'],
        ];
    }

    public function messages(): array
    {
        return [
            'title.required' => 'Give the task a title.',
            'title.regex' => 'Give the task a title.',
            'title.max' => 'Keep the title to 200 characters or fewer.',
            'notes.max' => 'Keep notes to 4,000 characters or fewer.',
            'due_date.date_format' => 'Use a date like 2026-12-15.',
            'due_time.date_format' => 'Use a time like 09:30.',
        ];
    }
}
