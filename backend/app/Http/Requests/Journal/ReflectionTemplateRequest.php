<?php

namespace App\Http\Requests\Journal;

use Illuminate\Foundation\Http\FormRequest;

/** ADR-0020: a name and one to 20 questions, each up to 300 characters. */
final class ReflectionTemplateRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'name' => ['required', 'string', 'max:80', 'regex:/\S/'],
            'questions' => ['required', 'array', 'min:1', 'max:20'],
            'questions.*' => ['required', 'string', 'max:300', 'regex:/\S/'],
            'version' => $this->isMethod('POST') ? ['prohibited'] : ['required', 'integer', 'min:1'],
        ];
    }

    public function messages(): array
    {
        return [
            'name.required' => 'Give the template a name.',
            'name.regex' => 'Give the template a name.',
            'name.max' => 'Keep the name to 80 characters or fewer.',
            'questions.required' => 'Add at least one question.',
            'questions.min' => 'Add at least one question.',
            'questions.max' => 'Use up to 20 questions.',
            'questions.*.required' => 'Fill in or remove empty questions.',
            'questions.*.regex' => 'Fill in or remove empty questions.',
            'questions.*.max' => 'Keep each question to 300 characters or fewer.',
        ];
    }
}
