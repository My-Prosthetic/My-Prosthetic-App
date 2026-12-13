<?php

namespace App\Http\Controllers;

use App\Enums\UserRole;
use App\Http\Requests\OAuthLoginRequest;
use App\Http\Resources\UserResource;
use App\Models\ExternalIdentity;
use App\Models\User;
use App\Services\Auth\AppleTokenVerifier;
use App\Services\Auth\FacebookTokenVerifier;
use App\Services\Auth\GoogleTokenVerifier;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\Response;

class OAuthController extends Controller
{
    public function login(
        OAuthLoginRequest $request,
        GoogleTokenVerifier $googleVerifier,
        FacebookTokenVerifier $facebookVerifier,
        AppleTokenVerifier $appleVerifier
    ): JsonResponse {
        $data = $request->validated();
        /** @var 'google'|'facebook'|'apple' $provider */
        $provider = $data['provider'];

        $identity = match ($provider) {
            'google' => $googleVerifier->verify($data['id_token']),
            'facebook' => $facebookVerifier->verify($data['access_token']),
            'apple' => $appleVerifier->verify($data['id_token']),
        };

        $externalIdentity = ExternalIdentity::query()
            ->where('provider', $provider)
            ->where('provider_user_id', $identity['provider_user_id'])
            ->first();

        if ($externalIdentity) {
            $user = $externalIdentity->user;

            if (! $user) {
                Log::warning('OAuth identity without an existing user', [
                    'external_identity_id' => $externalIdentity->id,
                    'provider' => $provider,
                ]);

                throw ValidationException::withMessages([
                    $provider === 'facebook' ? 'access_token' : 'id_token' => 'This account is no longer available.',
                ]);
            }

            $externalIdentity->update(['last_login_at' => now()]);

            $token = $user->createToken(
                $data['device_name'] ?? 'mobile'
            )->plainTextToken;

            return UserResource::make($user)
                ->additional([
                    'token' => $token,
                    'token_type' => 'Bearer',
                ])
                ->response()
                ->setStatusCode(Response::HTTP_OK);
        }

        if ($provider === 'apple' && empty($identity['email'])) {
            throw ValidationException::withMessages([
                'id_token' => 'Unable to retrieve an Apple account email.',
            ]);
        }

        // Do not automatically link an existing email account.
        $existingUser = User::query()
            ->where('email', $identity['email'])
            ->first();

        if ($existingUser) {
            return response()->json([
                'message' => 'An account with this email already exists. Please sign in using your existing method.',
            ], 409);
        }

        // Create the user and provider identity atomically.
        $user = DB::transaction(function () use ($data, $identity, $provider) {
            $user = User::create([
                'name' => $identity['name']
                    ?? $data['name']
                    ?? Str::before($identity['email'], '@'),
                'email' => $identity['email'],
                'password' => null,
                'role' => UserRole::PATIENT,
            ]);

            ExternalIdentity::create([
                'user_id' => $user->id,
                'provider' => $provider,
                'provider_user_id' => $identity['provider_user_id'],
                'last_login_at' => now(),
            ]);

            return $user;
        });

        $token = $user->createToken(
            $data['device_name'] ?? 'mobile'
        )->plainTextToken;

        return UserResource::make($user)
            ->additional([
                'token' => $token,
                'token_type' => 'Bearer',
            ])
            ->response()
            ->setStatusCode(Response::HTTP_CREATED);
    }
}
