<?php

namespace App\Http\Requests;

use App\Services\Auth\ManagedAccounts;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/**
 * The search and filter of User Accounts, on the Specialist's Maintenance
 * page (with its tab) and the School Admin's User Accounts page.
 */
class FilterAccountsRequest extends FormRequest
{
    public const TABS = ['settings', 'accounts', 'limits'];

    /**
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'tab' => ['nullable', Rule::in(self::TABS)],
            'show' => ['nullable', Rule::in(ManagedAccounts::choicesFor($this->user()))],
            'search' => ['nullable', 'string', 'max:120'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'tab' => 'Choose System Settings, User Accounts or Purchase Limit Exceptions.',
            'show' => $this->user()->isSchoolAdmin()
                ? 'Choose All, Specialist, Cashier, Locked or Deactivated.'
                : 'Choose All, Students, STI Staff or Locked.',
            'search' => 'Search with 120 characters or fewer.',
        ];
    }

    public function tab(): string
    {
        return $this->filled('tab') ? $this->string('tab')->value() : 'settings';
    }

    public function show(): string
    {
        return $this->filled('show') ? $this->string('show')->value() : 'all';
    }

    public function search(): ?string
    {
        $search = trim((string) $this->input('search', ''));

        return $search === '' ? null : $search;
    }
}
