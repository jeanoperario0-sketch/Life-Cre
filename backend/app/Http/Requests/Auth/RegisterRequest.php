<?php

namespace App\Http\Requests\Auth;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Password;

final class RegisterRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'display_name' => ['required', 'string', 'max:80'],
            'email' => ['required', 'string', 'email', 'max:254'],
            'password' => ['required', 'string', 'confirmed', Password::defaults()],
            'invitation_token' => ['nullable', 'string', 'max:200'],
            'accepted_terms_version' => ['required', 'string', Rule::in([config('lifeos.legal.terms_version')])],
            'accepted_privacy_version' => ['required', 'string', Rule::in([config('lifeos.legal.privacy_version')])],
            'time_zone' => ['nullable', 'string', 'max:64'],
            'locale' => ['nullable', 'string', 'max:35'],
        ];
    }

    public function messages(): array
    {
        return [
            'display_name.required' => 'Enter your name.',
            'email.email' => 'Enter a valid email address.',
            'password.confirmed' => "Passwords don't match.",
            'accepted_terms_version.in' => 'Accept the current terms to continue.',
            'accepted_privacy_version.in' => 'Accept the current privacy notice to continue.',
        ];
    }
}
