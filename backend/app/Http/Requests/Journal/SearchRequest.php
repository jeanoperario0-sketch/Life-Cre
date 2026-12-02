<?php

namespace App\Http\Requests\Journal;

use Illuminate\Foundation\Http\FormRequest;

/** Search terms travel in the body (POST), never the URL, so access logs cannot hold them (ADR-0008 §4). */
final class SearchRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'q' => ['required', 'string', 'min:2', 'max:100'],
            'cursor' => ['nullable', 'string', 'max:200'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:100'],
            'type' => ['nullable', 'in:free,gratitude,reflection'],
            'tag_id' => ['nullable', 'uuid'],
            'from' => ['nullable', 'date_format:Y-m-d'],
            'to' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:from'],
        ];
    }

    public function messages(): array
    {
        return [
            'q.required' => 'Type at least 2 characters to search.',
            'q.min' => 'Type at least 2 characters to search.',
            'q.max' => 'Keep the search to 100 characters or fewer.',
            'to.after_or_equal' => 'The end date must be on or after the start date.',
        ];
    }
}
