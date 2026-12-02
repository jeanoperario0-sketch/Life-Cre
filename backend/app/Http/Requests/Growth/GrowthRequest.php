<?php

namespace App\Http\Requests\Growth;

use Illuminate\Foundation\Http\FormRequest;

/**
 * Skills, courses, library items and learning sessions (FR-DEV-001..003, FR-MEN-003). The route's `kind`
 * picks the rule set. Progress fields follow the chosen mode; the other mode's fields are cleared (ManageGrowth).
 */
final class GrowthRequest extends FormRequest
{
    public function rules(): array
    {
        $creating = $this->isMethod('POST');
        $req = $creating ? 'required' : 'sometimes';
        $version = $creating ? ['prohibited'] : ['required', 'integer', 'min:1'];

        return match ($this->route('kind')) {
            'skills' => [
                'name' => [$req, 'string', 'max:80', 'regex:/\S/'],
                'life_area' => ['sometimes', 'nullable', 'string', 'max:40'],
                'current_level' => [$req, 'integer', 'between:1,5'],
                'target_level' => [$req, 'integer', 'between:1,5'],
                'notes' => ['sometimes', 'nullable', 'string', 'max:1000'],
                'version' => $version,
            ],
            'courses' => [
                'title' => [$req, 'string', 'max:200', 'regex:/\S/'],
                'provider' => ['sometimes', 'nullable', 'string', 'max:120'],
                'url' => ['sometimes', 'nullable', 'string', 'max:2048', 'url:http,https'],
                'status' => [$req, 'in:planned,in_progress,completed,dropped'],
                'progress_mode' => [$req, 'in:lessons,percent'],
                'lessons_done' => ['required_if:progress_mode,lessons', 'nullable', 'integer', 'min:0', 'max:10000'],
                'lessons_total' => ['required_if:progress_mode,lessons', 'nullable', 'integer', 'min:1', 'max:10000'],
                'progress_percent' => ['required_if:progress_mode,percent', 'nullable', 'integer', 'between:0,100'],
                'started_on' => ['sometimes', 'nullable', 'date_format:Y-m-d'],
                'finished_on' => ['sometimes', 'nullable', 'date_format:Y-m-d'],
                'version' => $version,
            ],
            'library-items' => [
                'title' => [$req, 'string', 'max:300', 'regex:/\S/'],
                'creator' => ['sometimes', 'nullable', 'string', 'max:200'],
                'item_type' => [$req, 'in:book,audiobook,article,podcast,video,other'],
                'status' => [$req, 'in:want,in_progress,finished,abandoned'],
                'progress_mode' => [$req, 'in:pages,percent'],
                'current_page' => ['required_if:progress_mode,pages', 'nullable', 'integer', 'min:0', 'max:1000000'],
                'total_pages' => ['required_if:progress_mode,pages', 'nullable', 'integer', 'min:1', 'max:1000000'],
                'progress_percent' => ['required_if:progress_mode,percent', 'nullable', 'integer', 'between:0,100'],
                'rating' => ['sometimes', 'nullable', 'integer', 'between:1,5'],
                'notes' => ['sometimes', 'nullable', 'string', 'max:1000'],
                'version' => $version,
            ],
            'learning-sessions' => [
                'skill_id' => ['nullable', 'uuid'],
                'course_id' => ['nullable', 'uuid'],
                'library_item_id' => ['nullable', 'uuid'],
                'local_date' => ['required', 'date_format:Y-m-d'],
                'duration_minutes' => ['required', 'integer', 'between:1,1440'],
                'note' => ['nullable', 'string', 'max:1000'],
            ],
            default => abort(404),
        };
    }

    public function messages(): array
    {
        return [
            'name.*' => 'Give the skill a name of 80 characters or fewer.',
            'title.required' => 'Add a title.',
            'title.regex' => 'Add a title.',
            'title.max' => 'Keep the title shorter.',
            'url.*' => 'Use a web address starting with http:// or https://.',
            'current_level.*' => 'Choose a level from 1 to 5.',
            'target_level.*' => 'Choose a level from 1 to 5.',
            'lessons_done.required_if' => 'Enter how many lessons you have done.',
            'lessons_total.required_if' => 'Enter how many lessons there are.',
            'lessons_total.min' => 'A course needs at least 1 lesson.',
            'current_page.required_if' => 'Enter the page you are on.',
            'total_pages.required_if' => 'Enter the number of pages.',
            'progress_percent.*' => 'Enter a percent from 0 to 100.',
            'rating.*' => 'Choose a rating from 1 to 5.',
            'duration_minutes.*' => 'Enter minutes from 1 to 1440.',
            'local_date.*' => 'Use a date like 2026-12-01.',
            'notes.max' => 'Keep notes to 1,000 characters or fewer.',
            'note.max' => 'Keep the note to 1,000 characters or fewer.',
        ];
    }
}
