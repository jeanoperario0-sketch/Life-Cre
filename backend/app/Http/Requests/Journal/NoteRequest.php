<?php

namespace App\Http\Requests\Journal;

use Illuminate\Foundation\Http\FormRequest;

/** FR-JRN-007. Body rules (P-10) live in SaveNote. */
final class NoteRequest extends FormRequest
{
    public function rules(): array
    {
        $creating = $this->isMethod('POST');

        return [
            'title' => ['sometimes', 'nullable', 'string', 'max:200'],
            'body' => $creating ? ['required', 'string'] : ['sometimes', 'string'],
            'is_pinned' => ['sometimes', 'boolean'],
            'tags' => ['sometimes', 'array', 'max:10'],
            'tags.*' => ['string', 'max:40'],
            'version' => $creating ? ['prohibited'] : ['required', 'integer', 'min:1'],
        ];
    }

    public function messages(): array
    {
        return [
            'title.max' => 'Keep the title to 200 characters or fewer.',
            'body.required' => 'Write something before you save.',
            'tags.max' => 'Use up to 10 tags.',
            'tags.*.max' => 'Keep each tag to 40 characters or fewer.',
        ];
    }
}
