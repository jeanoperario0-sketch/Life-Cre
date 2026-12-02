<?php

namespace App\Http\Requests\Planner;

use Illuminate\Foundation\Http\FormRequest;

/** FR-PLAN-004. Timed events send UTC instants; all-day events send local dates. */
final class EventRequest extends FormRequest
{
    public function rules(): array
    {
        $creating = $this->isMethod('POST');

        return [
            'title' => ['required', 'string', 'max:200', 'regex:/\S/'],
            'is_all_day' => ['sometimes', 'boolean'],
            'start_date' => ['exclude_unless:is_all_day,true', 'required', 'date_format:Y-m-d'],
            'end_date' => ['exclude_unless:is_all_day,true', 'nullable', 'date_format:Y-m-d', 'after_or_equal:start_date'],
            'starts_at' => ['exclude_if:is_all_day,true', 'required', 'date'],
            'ends_at' => ['exclude_if:is_all_day,true', 'required', 'date', 'after:starts_at'],
            'recurrence' => ['sometimes', 'in:none,daily,weekly,monthly'],
            'recurrence_until' => ['nullable', 'date_format:Y-m-d', 'prohibited_if:recurrence,none'],
            'version' => $creating ? ['prohibited'] : ['required', 'integer', 'min:1'],
            'scope' => $creating ? ['prohibited'] : ['sometimes', 'in:all,this,following'],
            'occurrence_date' => $creating ? ['prohibited'] : ['required_if:scope,this,following', 'nullable', 'date_format:Y-m-d'],
        ];
    }

    public function messages(): array
    {
        return [
            'title.required' => 'Give the event a title.',
            'title.regex' => 'Give the event a title.',
            'title.max' => 'Keep the title to 200 characters or fewer.',
            'ends_at.after' => 'The event must end after it starts.',
            'end_date.after_or_equal' => 'The last day must be on or after the first day.',
            'occurrence_date.required_if' => 'Choose which occurrence to change.',
        ];
    }
}
