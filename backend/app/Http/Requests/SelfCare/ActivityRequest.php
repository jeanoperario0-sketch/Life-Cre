<?php

namespace App\Http\Requests\SelfCare;

use App\Domain\PhysicalCare\Models\Activity;
use Illuminate\Foundation\Http\FormRequest;

final class ActivityRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'type_code' => ['nullable', 'in:'.implode(',', Activity::TYPE_CODES)],
            'custom_type_id' => ['nullable', 'uuid'],
            'started_at' => ['required', 'date'],
            'duration_minutes' => ['required', 'integer', 'between:1,1440'],
            'distance_m' => ['nullable', 'integer', 'between:1,1000000'],
            'intensity' => ['required', 'in:'.implode(',', Activity::INTENSITIES)],
            'note' => ['nullable', 'string', 'max:'.config('lifeos.note_max_length')],
            'version' => [$this->isMethod('PATCH') ? 'required' : 'prohibited', 'integer', 'min:1'],
        ];
    }

    public function messages(): array
    {
        return [
            'duration_minutes.between' => 'Enter a duration from 1 to 1,440 minutes.',
            'intensity.in' => 'Choose low, moderate or high.',
            'note.max' => 'Keep the note to :max characters or fewer.',
        ];
    }
}
