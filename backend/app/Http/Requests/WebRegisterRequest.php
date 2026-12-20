<?php

namespace App\Http\Requests;

use App\Rules\PasswordRules;
use Closure;
use Illuminate\Contracts\Validation\Validator;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\Response;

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
            'email' => is_string($email) ? strtolower(trim($email)) : $email,
            'nip' => is_string($nip) ? preg_replace('/[\s-]+/u', '', $nip) : $nip,
        ]);
    }

    public function rules(): array
    {
        return [
            'first_name' => ['required', 'string', 'max:127'],
            'last_name' => ['required', 'string', 'max:127'],
            'email' => ['required', 'string', 'email', 'max:255'],
            'medical_specialization' => ['required', 'string', 'max:255'],
            'nip' => ['bail', 'required', 'string', 'regex:/^[0-9]{10}$/', function (string $attribute, mixed $value, Closure $fail): void {
                $sum = 0;
                foreach ([6, 5, 7, 2, 3, 4, 5, 6, 7] as $index => $weight) {
                    $sum += $weight * (int) $value[$index];
                }
                if ($sum % 11 !== (int) $value[9]) {
                    $fail(__('web_auth.validation.nip_checksum'));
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
            'required' => __('web_auth.validation.required'),
            'string' => __('web_auth.validation.string'),
            'max' => __('web_auth.validation.max'),
            'email.email' => __('web_auth.validation.email'),
            'nip.regex' => __('web_auth.validation.nip_format'),
            'password.min' => __('web_auth.validation.password_min'),
            'password.mixed' => __('web_auth.validation.password_mixed'),
            'password.numbers' => __('web_auth.validation.password_numbers'),
            'password.regex' => __('web_auth.validation.password_pattern'),
            'password.confirmed' => __('web_auth.validation.password_confirmed'),
            'role.prohibited' => __('web_auth.validation.role'),
        ];
    }

    protected function failedValidation(Validator $validator): void
    {
        throw new HttpResponseException(response()->json([
            'message' => __('web_auth.validation_failed'),
            'errors' => $validator->errors(),
        ], Response::HTTP_UNPROCESSABLE_ENTITY));
    }
}
