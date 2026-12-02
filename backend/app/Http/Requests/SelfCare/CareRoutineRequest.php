<?php

namespace App\Http\Requests\SelfCare;

use App\Domain\PhysicalCare\Models\CareRoutine;
use Illuminate\Foundation\Http\FormRequest;

final class CareRoutineRequest extends FormRequest
{
    public function rules(): array
    {
        $creating = $this->isMethod('POST');

        return [
            'name' => ['required', 'string', 'max:80', 'regex:/\S/'],
            'time_of_day' => ['required', 'in:'.implode(',', CareRoutine::TIMES_OF_DAY)],
            'weekdays' => ['required', 'array', 'min:1', 'max:7'],
            'weekdays.*' => ['integer', 'between:1,7', 'distinct'],
            'steps' => [$creating ? 'required' : 'prohibited', 'array', 'min:1', 'max:30'],
            'steps.*' => ['string', 'max:80', 'regex:/\S/'],
            'version' => [$creating ? 'prohibited' : 'required', 'integer', 'min:1'],
        ];
    }

    public function messages(): array
    {
        return [
            'name.required' => 'Give the routine a name.',
            'name.regex' => 'Give the routine a name.',
            'weekdays.required' => 'Choose at least one day.',
            'weekdays.min' => 'Choose at least one day.',
            'steps.required' => 'Add at least one step.',
            'steps.min' => 'Add at least one step.',
            'steps.*.regex' => 'Steps need a name.',
        ];
    }
}
