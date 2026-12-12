<?php

namespace App\Http\Requests;

use App\Models\User;
use App\Rules\PasswordRules;
use Closure;
use Illuminate\Contracts\Validation\Validator;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Validation\Rule;

class WebRegisterRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        $email = $this->input('email');
        $nip = $this->input('nip');
        $this->merge([
            'email' => is_string($email) ? strtolower($email) : $email,
            'nip' => is_string($nip) ? preg_replace('/[\s-]+/u', '', $nip) : $nip,
        ]);
    }

    public function rules(): array
    {
        return [
            'first_name' => ['required', 'string', 'max:127'],
            'last_name' => ['required', 'string', 'max:127'],
            'email' => ['required', 'string', 'email', 'max:255', Rule::unique(User::class, 'email')],
            'medical_specialization' => ['required', 'string', 'max:255'],
            'nip' => ['bail', 'required', 'string', 'regex:/^[0-9]{10}$/', function (string $attribute, mixed $value, Closure $fail): void {
                $sum = 0;
                foreach ([6, 5, 7, 2, 3, 4, 5, 6, 7] as $index => $weight) {
                    $sum += $weight * (int) $value[$index];
                }
                if ($sum % 11 !== (int) $value[9]) {
                    $fail('NIP ma nieprawidłową sumę kontrolną.');
                }
            }],
            'password' => [...PasswordRules::new(), 'regex:/[A-Z]/', 'regex:/[a-z]/', 'regex:/[0-9]/'],
            'password_confirmation' => ['required', 'string'],
            'role' => ['prohibited'],
        ];
    }

    public function messages(): array
    {
        return [
            'required' => 'Uzupełnij to pole.',
            'string' => 'Podaj wartość tekstową.',
            'max.string' => 'Wpisz maksymalnie :max znaków.',
            'email.email' => 'Podaj prawidłowy adres email.',
            'email.unique' => 'Konto z tym adresem email już istnieje.',
            'nip.regex' => 'NIP musi zawierać 10 cyfr.',
            'password.min' => 'Hasło musi mieć co najmniej :min znaków.',
            'password.mixed' => 'Hasło musi zawierać małą i wielką literę.',
            'password.numbers' => 'Hasło musi zawierać co najmniej jedną cyfrę.',
            'password.regex' => 'Hasło musi zawierać litery A–Z i a–z, cyfrę oraz znak specjalny.',
            'password.confirmed' => 'Hasła muszą być takie same.',
            'role.prohibited' => 'Nie można wybrać roli konta.',
        ];
    }

    protected function failedValidation(Validator $validator): void
    {
        if (isset($validator->failed()['email']['Unique'])) {
            throw new HttpResponseException(response()->json([
                'message' => 'An account with this email already exists.',
                'code' => 'account_exists',
                'errors' => $validator->errors(),
            ], 422));
        }

        parent::failedValidation($validator);
    }
}
