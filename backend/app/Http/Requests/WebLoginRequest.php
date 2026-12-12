<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class WebLoginRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        $email = $this->input('email');
        $this->merge([
            'email' => is_string($email) ? strtolower(trim($email)) : $email,
        ]);
    }

    /**
     * @return array<string, array<int, string>>
     */
    public function rules(): array
    {
        return [
            'email' => ['required', 'string', 'email', 'max:255'],
            'password' => ['required', 'string'],
            'role' => ['prohibited'],
        ];
    }

    public function messages(): array
    {
        return [
            'required' => 'Uzupełnij to pole.',
            'string' => 'Podaj wartość tekstową.',
            'email.email' => 'Podaj prawidłowy adres email.',
            'email.max' => 'Wpisz maksymalnie :max znaków.',
            'role.prohibited' => 'Nie można wybrać roli konta.',
        ];
    }
}
