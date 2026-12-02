<?php

namespace App\Http\Requests\Finance;

use Illuminate\Foundation\Http\FormRequest;

/** Amounts arrive as decimal strings ("12.50") and are parsed exactly by the domain (ADR-0021 §2). */
final class MoneyRecordRequest extends FormRequest
{
    public function rules(): array
    {
        $creating = $this->isMethod('POST');

        return [
            'category_id' => [$creating ? 'required' : 'sometimes', 'uuid'],
            'amount' => [$creating ? 'required' : 'sometimes'],
            'local_date' => ['sometimes', 'nullable', 'date_format:Y-m-d', 'after_or_equal:1900-01-01'],
            'note' => ['sometimes', 'nullable', 'string', 'max:1000'],
            'version' => $creating ? ['prohibited'] : ['required', 'integer', 'min:1'],
        ];
    }

    public function messages(): array
    {
        return [
            'category_id.required' => 'Choose a category.',
            'category_id.uuid' => 'Choose one of your categories.',
            'amount.required' => 'Enter an amount greater than 0, like 12.50.',
            'note.max' => 'Keep the note to 1,000 characters or fewer.',
        ];
    }
}
