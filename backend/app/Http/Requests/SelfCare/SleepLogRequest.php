<?php

namespace App\Http\Requests\SelfCare;

use Illuminate\Foundation\Http\FormRequest;

final class SleepLogRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'bed_at' => ['required', 'date'],
            'wake_at' => ['required', 'date'],
            'quality' => ['required', 'integer', 'between:1,5'],
            'note' => ['nullable', 'string', 'max:'.config('lifeos.note_max_length')],
            'version' => [$this->isMethod('PATCH') ? 'required' : 'prohibited', 'integer', 'min:1'],
        ];
    }

    public function messages(): array
    {
        return [
            'quality.between' => 'Choose a rating from 1 to 5.',
            'note.max' => 'Keep the note to :max characters or fewer.',
        ];
    }
}
