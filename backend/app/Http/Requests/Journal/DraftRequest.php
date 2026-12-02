<?php

namespace App\Http\Requests\Journal;

use Illuminate\Foundation\Http\FormRequest;

/** FR-JRN-006 autosave. A draft may be over P-10 (EC-07 keeps it); the hard cap protects storage. */
final class DraftRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'entry_type' => ['required', 'in:free,gratitude,reflection'],
            'entry_date' => ['required', 'date_format:Y-m-d'],
            'title' => ['nullable', 'string', 'max:400'],
            'body' => ['present', 'nullable', 'string', 'max:50000'],
        ];
    }
}
