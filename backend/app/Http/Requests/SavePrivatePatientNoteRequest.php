<?php

namespace App\Http\Requests;

use App\Enums\UserRole;
use App\Models\PrivatePatientNote;
use App\Models\User;
use Illuminate\Foundation\Http\FormRequest;

class SavePrivatePatientNoteRequest extends FormRequest
{
    public function authorize(): bool
    {
        $user = $this->user();

        return $user instanceof User && $user->role === UserRole::PROSTHETIST;
    }

    /** @return array<string, array<int, string>> */
    public function rules(): array
    {
        return ['content' => ['present', 'nullable', 'string', 'max:'.PrivatePatientNote::MAX_CONTENT_LENGTH]];
    }
}
