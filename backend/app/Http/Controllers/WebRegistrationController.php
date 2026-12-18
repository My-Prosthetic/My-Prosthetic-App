<?php

namespace App\Http\Controllers;

use App\Enums\UserRole;
use App\Http\Requests\WebRegisterRequest;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Hash;

class WebRegistrationController extends Controller
{
    public function __invoke(WebRegisterRequest $request): JsonResponse
    {
        $this->createUserIfMissing($request->validated());

        return response()->json(['message' => __('web_auth.registration_received')], Response::HTTP_OK);
    }

    private function createUserIfMissing(array $data): void
    {
        $passwordHash = Hash::make($data['password']);
        if (User::where('email', $data['email'])->exists()) {
            return;
        }

        $users = User::query();
        $values = $users->fillForInsert([[
            'name' => $data['first_name'].' '.$data['last_name'],
            'email' => $data['email'],
            'medical_specialization' => $data['medical_specialization'],
            'nip' => $data['nip'],
            'password' => $passwordHash,
            'role' => UserRole::PROSTHETIST,
        ]]);
        $users->toBase()->insertOrIgnoreReturning($values, ['id'], uniqueBy: 'email');
    }
}
