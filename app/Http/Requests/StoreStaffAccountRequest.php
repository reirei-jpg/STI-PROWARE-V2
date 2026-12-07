<?php

namespace App\Http\Requests;

use App\Actions\Fortify\CreateNewUser;
use App\Enums\UserRole;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

/**
 * A new PROWARE Specialist or Cashier account, added by the School Admin.
 */
class StoreStaffAccountRequest extends FormRequest
{
    /**
     * As a person's name (User::NAME_PATTERN), with numbers too, e.g.
     * "Cashier 2".
     */
    private const NAME_PATTERN = "/^\pL[\pL\pN\s.'-]*$/u";

    protected function prepareForValidation(): void
    {
        $this->merge([
            'name' => preg_replace('/\s+/', ' ', trim((string) $this->input('name'))),
            'email' => Str::lower(trim((string) $this->input('email'))),
        ]);
    }

    /**
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'role' => ['required', Rule::in([UserRole::Specialist->value, UserRole::Cashier->value])],
            'name' => ['required', 'string', 'max:120', 'regex:'.self::NAME_PATTERN],
            'email' => ['bail', 'required', 'string', 'email', 'max:255', 'unique:users,email'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'role' => 'Choose PROWARE Specialist or Cashier.',
            'name.required' => 'Enter the full name.',
            'name.max' => 'The name may not be longer than 120 characters.',
            'name.regex' => 'The name may only contain letters, numbers, spaces, periods, hyphens and apostrophes.',
            'email.required' => 'Enter the STI email.',
            'email.email' => 'Enter a valid email address.',
            'email.max' => 'The email may not be longer than 255 characters.',
            'email.unique' => 'An account already uses this email.',
        ];
    }

    /**
     * @return array<int, \Closure(Validator): void>
     */
    public function after(): array
    {
        return [
            function (Validator $validator): void {
                if (! $validator->errors()->has('email') && ! CreateNewUser::isStiEmail((string) $this->input('email'))) {
                    $validator->errors()->add('email', 'Use an STI email, ending in sti.edu.ph.');
                }
            },
        ];
    }
}
