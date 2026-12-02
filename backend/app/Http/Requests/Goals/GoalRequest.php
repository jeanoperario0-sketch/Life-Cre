<?php

namespace App\Http\Requests\Goals;

use Illuminate\Foundation\Http\FormRequest;

/** FR-GOAL-001 / US-060. PATCH sends the full editable representation plus version; the progress method is fixed. */
final class GoalRequest extends FormRequest
{
    public function rules(): array
    {
        $creating = $this->isMethod('POST');

        return [
            'title' => ['required', 'string', 'max:120', 'regex:/\S/'],
            'description' => ['nullable', 'string', 'max:4000'],
            'life_area' => ['nullable', 'string', 'max:40'],
            'target_date' => ['nullable', 'date_format:Y-m-d'],
            'progress_method' => $creating ? ['required', 'in:milestones,numeric'] : ['prohibited'],
            'target_value' => ['nullable', 'numeric', 'gt:0', 'max:9999999999', 'decimal:0,4', 'required_if:progress_method,numeric'],
            'current_value' => ['nullable', 'numeric', 'min:0', 'max:9999999999', 'decimal:0,4'],
            'unit' => ['nullable', 'string', 'max:20', 'regex:/\S/', 'required_if:progress_method,numeric'],
            'milestones' => $creating ? ['sometimes', 'array', 'max:50'] : ['prohibited'],
            'milestones.*' => ['string', 'max:120', 'regex:/\S/'],
            'version' => $creating ? ['prohibited'] : ['required', 'integer', 'min:1'],
        ];
    }

    public function messages(): array
    {
        return [
            'title.required' => 'Give the goal a title.',
            'title.regex' => 'Give the goal a title.',
            'title.max' => 'Keep the title to 120 characters or fewer.',
            'target_value.required_if' => 'Set a target greater than 0, like 10.',
            'target_value.gt' => 'Set a target greater than 0, like 10.',
            'target_value.decimal' => 'Use up to 4 decimal places.',
            'current_value.min' => 'Use 0 or more.',
            'current_value.decimal' => 'Use up to 4 decimal places.',
            'unit.required_if' => 'Add a unit, like km or books.',
            'milestones.*.max' => 'Keep each milestone to 120 characters or fewer.',
            'milestones.*.regex' => 'Give each milestone a title.',
        ];
    }
}
