<?php

namespace App\Services\Auth;

use DomainException;
use Firebase\JWT\JWK;
use Firebase\JWT\JWT;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;
use InvalidArgumentException;
use UnexpectedValueException;

class AppleTokenVerifier
{
    // TODO: Validate against Apple-issued tokens once an Apple Developer account is available.
    public function verify(string $idToken): array
    {
        $clientId = config('services.apple.client_id');

        if (empty($clientId)) {
            abort(500, 'Apple authentication is misconfigured.');
        }

        $keys = $this->publicKeys();

        try {
            $payload = (array) JWT::decode($idToken, $keys);
        } catch (UnexpectedValueException|DomainException|InvalidArgumentException $e) {
            throw ValidationException::withMessages([
                'id_token' => ['Invalid Apple ID token.'],
            ]);
        }

        if (
            ($payload['iss'] ?? null) !== 'https://appleid.apple.com'
            || ($payload['aud'] ?? null) !== $clientId
            || empty($payload['sub'])
            || empty($payload['exp'])
            || (
                ! empty($payload['email'])
                && ! in_array($payload['email_verified'] ?? null, [true, 'true'], true)
            )
        ) {
            throw ValidationException::withMessages([
                'id_token' => ['Invalid Apple ID token.'],
            ]);
        }

        return [
            'provider_user_id' => (string) $payload['sub'],
            'email' => ! empty($payload['email']) ? $payload['email'] : null,
            'name' => null, // Apple does not provide a name in the ID token
        ];
    }

    private function publicKeys(): array
    {
        try {
            $jwks = Cache::remember('oauth.apple.jwks', now()->addHour(), function (): array {
                $response = Http::timeout(10)->get('https://appleid.apple.com/auth/keys');

                if (! $response->successful() || empty($response->json('keys'))) {
                    Log::error('Apple JWKS request failed', [
                        'status' => $response->status(),
                    ]);

                    abort(503, 'Apple authentication is temporarily unavailable.');
                }

                return $response->json();
            });

            return JWK::parseKeySet($jwks, 'RS256');
        } catch (ConnectionException|UnexpectedValueException|DomainException|InvalidArgumentException $e) {
            abort(503, 'Apple authentication is temporarily unavailable.');
        }
    }
}
