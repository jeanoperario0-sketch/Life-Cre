<?php

namespace App\Http\Requests\SelfCare;

use App\Domain\EmotionalCare\Models\MoodCheckin;
use Illuminate\Foundation\Http\FormRequest;

final class MoodCheckinRequest extends FormRequest
{
    public function rules(): array
    {
        $creating = $this->isMethod('POST');

        return [
            'mood' => ['required', 'integer', 'between:1,5'],
            'note' => ['nullable', 'string', 'max:'.config('lifeos.note_max_length')],
            'occurred_at' => [$creating ? 'nullable' : 'prohibited', 'date'],
            'local_date' => [$creating ? 'nullable' : 'prohibited', 'date_format:Y-m-d'],
            'tags' => ['sometimes', 'array', 'max:12'],
            'tags.*.code' => ['nullable', 'required_without:tags.*.emotion_tag_id', 'in:'.implode(',', MoodCheckin::TAG_CODES)],
            'tags.*.emotion_tag_id' => ['nullable', 'uuid'],
            'version' => [$creating ? 'prohibited' : 'required', 'integer', 'min:1'],
        ];
    }

    public function messages(): array
    {
        return [
            'mood.between' => 'Choose how you feel: Low, Meh, Okay, Good or Great.',
            'mood.required' => 'Choose how you feel.',
            'note.max' => 'Keep the note to :max characters or fewer.',
        ];
    }
}
