<?php

namespace App\Http\Requests\Journal;

use Illuminate\Foundation\Http\FormRequest;

/**
 * FR-JRN-001 / ADR-0020. Shape checks only; content rules (P-10, one to three items, at least one answer)
 * live in SaveJournalEntry. Messages never echo what the member wrote.
 */
final class JournalEntryRequest extends FormRequest
{
    public function rules(): array
    {
        $creating = $this->isMethod('POST');

        return [
            'entry_type' => $creating ? ['required', 'in:free,gratitude,reflection'] : ['prohibited'],
            'entry_date' => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            'title' => ['sometimes', 'nullable', 'string', 'max:200'],
            'body' => ['sometimes', 'nullable', 'string'],
            'items' => ['sometimes', 'array', 'max:3'],
            'items.*' => ['nullable', 'string', 'max:300'],
            'answers' => ['sometimes', 'array', 'max:20'],
            'answers.*.question' => ['required', 'string', 'max:300'],
            'answers.*.answer' => ['nullable', 'string'],
            'tags' => ['sometimes', 'array', 'max:10'],
            'tags.*' => ['string', 'max:40'],
            'mood_checkin_id' => ['sometimes', 'nullable', 'uuid'],
            'version' => $creating ? ['prohibited'] : ['required', 'integer', 'min:1'],
        ];
    }

    public function messages(): array
    {
        return [
            'entry_type.*' => 'Choose free writing, gratitude or a reflection.',
            'entry_date.date_format' => 'Use a date like 2026-12-01.',
            'title.max' => 'Keep the title to 200 characters or fewer.',
            'items.max' => 'Add one to three things you are grateful for.',
            'items.*.max' => 'Keep each item to 300 characters or fewer.',
            'answers.max' => 'Use up to 20 questions.',
            'answers.*.question.*' => 'Each question needs text of 300 characters or fewer.',
            'tags.max' => 'Use up to 10 tags.',
            'tags.*.max' => 'Keep each tag to 40 characters or fewer.',
        ];
    }
}
