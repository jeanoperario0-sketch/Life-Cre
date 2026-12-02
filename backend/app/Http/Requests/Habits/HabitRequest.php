<?php

namespace App\Http\Requests\Habits;

use Illuminate\Foundation\Http\FormRequest;

/** FR-HAB-001 (create, with schedule) and edits (PATCH, with version). Completion type is fixed after creation. */
final class HabitRequest extends FormRequest
{
    public function rules(): array
    {
        $creating = $this->isMethod('POST');

        return [
            'name' => ['required', 'string', 'max:80', 'regex:/\S/'],
            'description' => ['nullable', 'string', 'max:1000'],
            'life_area' => ['nullable', 'string', 'max:40'],
            'completion_type' => $creating ? ['required', 'in:check,count'] : ['prohibited'],
            'daily_target' => $creating
                ? ['nullable', 'integer', 'between:1,99', 'required_if:completion_type,count']
                : ['sometimes', 'nullable', 'integer', 'between:1,99'],
            'version' => $creating ? ['prohibited'] : ['required', 'integer', 'min:1'],
            ...($creating ? ['schedule' => ['required', 'array'], ...self::scheduleRules('schedule.')] : []),
        ];
    }

    /** @return array<string, list<string>> */
    public static function scheduleRules(string $prefix = ''): array
    {
        return [
            "{$prefix}type" => ['required', 'in:daily,weekdays,times_per_week'],
            "{$prefix}weekdays" => ["required_if:{$prefix}type,weekdays", 'nullable', 'array', 'min:1', 'max:7'],
            "{$prefix}weekdays.*" => ['integer', 'between:1,7', 'distinct'],
            "{$prefix}times_per_week" => ["required_if:{$prefix}type,times_per_week", 'nullable', 'integer', 'between:1,7'],
        ];
    }

    /** @return array<string, string> */
    public static function scheduleMessages(string $prefix = ''): array
    {
        return [
            "{$prefix}weekdays.required_if" => 'Choose at least one day.',
            "{$prefix}weekdays.min" => 'Choose at least one day.',
            "{$prefix}times_per_week.required_if" => 'Choose how many times per week, from 1 to 7.',
            "{$prefix}times_per_week.between" => 'Choose how many times per week, from 1 to 7.',
        ];
    }

    public function messages(): array
    {
        return [
            'name.required' => 'Give the habit a name.',
            'name.regex' => 'Give the habit a name.',
            'name.max' => 'Keep the name to 80 characters or fewer.',
            'daily_target.required_if' => 'Set a daily target from 1 to 99.',
            'daily_target.between' => 'Set a daily target from 1 to 99.',
            ...self::scheduleMessages('schedule.'),
        ];
    }
}
