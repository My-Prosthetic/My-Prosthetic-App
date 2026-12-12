<?php

namespace App\Http\Controllers;

use App\Enums\UserRole;
use App\Http\Requests\WebRegisterRequest;
use App\Models\User;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\JsonResponse;

class WebRegistrationController extends Controller
{
    public function __invoke(WebRegisterRequest $request): JsonResponse
    {
        $data = $request->validated();
        try {
            User::create([
                'name' => $data['first_name'].' '.$data['last_name'],
                'first_name' => $data['first_name'],
                'last_name' => $data['last_name'],
                'email' => $data['email'],
                'medical_specialization' => $data['medical_specialization'],
                'nip' => $data['nip'],
                'password' => $data['password'],
                'role' => UserRole::PROSTHETIST,
            ]);
        } catch (UniqueConstraintViolationException $exception) {
            if (! User::where('email', $data['email'])->exists()) {
                throw $exception;
            }

            return response()->json([
                'message' => __('web_auth.account_exists'),
                'code' => 'account_exists',
                'errors' => ['email' => [__('web_auth.account_exists')]],
            ], 422);
        }

        return response()->json(['message' => __('web_auth.created')], 201);
    }
}
