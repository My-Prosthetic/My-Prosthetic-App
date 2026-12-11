<?php

namespace Tests\Feature;

use App\Models\ExternalIdentity;
use App\Models\User;
use Firebase\JWT\JWT;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use OpenSSLAsymmetricKey;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class AppleOAuthLoginTest extends TestCase
{
    use RefreshDatabase;

    private const KEY_ID = 'apple-test-key';

    private OpenSSLAsymmetricKey $privateKey;

    /**
     * @var array{keys: list<array<string, string>>}
     */
    private array $jwks;

    protected function setUp(): void
    {
        parent::setUp();

        config()->set('services.apple.client_id', 'com.example.prosthetic');
        Cache::forget('oauth.apple.jwks');

        $privateKey = openssl_pkey_new([
            'private_key_type' => OPENSSL_KEYTYPE_RSA,
            'private_key_bits' => 2048,
        ]);

        if (! $privateKey instanceof OpenSSLAsymmetricKey) {
            throw new \RuntimeException('Unable to generate test RSA key.');
        }

        $details = openssl_pkey_get_details($privateKey);

        if (! is_array($details) || ! isset($details['rsa']['n'], $details['rsa']['e'])) {
            throw new \RuntimeException('Unable to read test RSA key details.');
        }

        $this->privateKey = $privateKey;
        $this->jwks = [
            'keys' => [[
                'kty' => 'RSA',
                'kid' => self::KEY_ID,
                'use' => 'sig',
                'alg' => 'RS256',
                'n' => $this->base64UrlEncode($details['rsa']['n']),
                'e' => $this->base64UrlEncode($details['rsa']['e']),
            ]],
        ];
    }

    public function test_apple_login_creates_a_user_with_the_supplied_name(): void
    {
        $this->fakeAppleKeys();

        $response = $this->postJson('/api/oauth/login', [
            'provider' => 'apple',
            'id_token' => $this->issueToken(['sub' => 'apple-user-with-name']),
            'name' => 'Apple User',
            'device_name' => 'test-device',
        ]);

        $response->assertCreated()
            ->assertJsonPath('data.name', 'Apple User')
            ->assertJsonPath('token_type', 'Bearer')
            ->assertJsonStructure(['token']);

        $this->assertDatabaseHas('users', [
            'email' => 'apple-user@example.com',
            'name' => 'Apple User',
            'role' => 'patient',
            'password' => null,
        ]);
        $this->assertDatabaseHas('external_identities', [
            'provider' => 'apple',
            'provider_user_id' => 'apple-user-with-name',
        ]);
        $this->assertDatabaseCount('personal_access_tokens', 1);
    }

    public function test_apple_login_uses_the_email_local_part_when_name_is_missing(): void
    {
        $this->fakeAppleKeys();

        $response = $this->postJson('/api/oauth/login', [
            'provider' => 'apple',
            'id_token' => $this->issueToken([
                'sub' => 'apple-user-without-name',
                'email' => 'relay@privaterelay.appleid.com',
            ]),
        ]);

        $response->assertCreated()
            ->assertJsonPath('data.name', 'relay');

        $this->assertDatabaseHas('users', [
            'email' => 'relay@privaterelay.appleid.com',
            'name' => 'relay',
        ]);
    }

    public function test_apple_login_reuses_the_sub_without_changing_user_details(): void
    {
        $this->fakeAppleKeys();

        $firstResponse = $this->postJson('/api/oauth/login', [
            'provider' => 'apple',
            'id_token' => $this->issueToken(['sub' => 'stable-apple-sub']),
            'name' => 'Original Name',
        ]);

        $firstResponse->assertCreated();
        $user = User::query()->where('email', 'apple-user@example.com')->firstOrFail();

        $response = $this->postJson('/api/oauth/login', [
            'provider' => 'apple',
            'id_token' => $this->issueToken([
                'sub' => 'stable-apple-sub',
                'email' => 'different@example.com',
            ]),
            'name' => 'Changed Name',
        ]);

        $response->assertOk()
            ->assertJsonPath('data.name', 'Original Name');

        $this->assertDatabaseCount('users', 1);
        $this->assertDatabaseCount('external_identities', 1);
        $this->assertDatabaseHas('users', [
            'id' => $user->id,
            'email' => 'apple-user@example.com',
            'name' => 'Original Name',
        ]);
        $this->assertNotNull(
            ExternalIdentity::query()->where('provider_user_id', 'stable-apple-sub')->value('last_login_at')
        );
    }

    public function test_apple_login_rejects_an_invalid_audience(): void
    {
        $this->assertInvalidToken(['aud' => 'com.example.other']);
    }

    public function test_apple_login_rejects_an_invalid_issuer(): void
    {
        $this->assertInvalidToken(['iss' => 'https://example.com']);
    }

    public function test_apple_login_rejects_an_expired_token(): void
    {
        $this->assertInvalidToken(['exp' => time() - 60]);
    }

    public function test_apple_login_rejects_a_token_without_expiration(): void
    {
        $this->fakeAppleKeys();

        $claims = [
            'iss' => 'https://appleid.apple.com',
            'aud' => 'com.example.prosthetic',
            'sub' => 'apple-user',
            'email' => 'apple-user@example.com',
            'email_verified' => 'true',
        ];

        $this->postJson('/api/oauth/login', [
            'provider' => 'apple',
            'id_token' => JWT::encode($claims, $this->privateKey, 'RS256', self::KEY_ID),
        ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['id_token']);
    }

    public function test_apple_login_rejects_an_unverified_email(): void
    {
        $this->assertInvalidToken(['email_verified' => 'false']);
    }

    public function test_apple_login_rejects_a_token_signed_by_an_unknown_key(): void
    {
        $this->fakeAppleKeys();

        $otherKey = openssl_pkey_new([
            'private_key_type' => OPENSSL_KEYTYPE_RSA,
            'private_key_bits' => 2048,
        ]);

        if (! $otherKey instanceof OpenSSLAsymmetricKey) {
            throw new \RuntimeException('Unable to generate alternate test RSA key.');
        }

        $response = $this->postJson('/api/oauth/login', [
            'provider' => 'apple',
            'id_token' => $this->issueToken([], $otherKey),
        ]);

        $response->assertUnprocessable()
            ->assertJsonValidationErrors(['id_token']);
    }

    public function test_apple_login_requires_an_id_token(): void
    {
        $this->postJson('/api/oauth/login', [
            'provider' => 'apple',
        ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['id_token']);
    }

    public function test_apple_login_rejects_a_new_user_without_an_email(): void
    {
        $this->fakeAppleKeys();

        $response = $this->postJson('/api/oauth/login', [
            'provider' => 'apple',
            'id_token' => $this->issueToken([
                'sub' => 'apple-user-without-email',
                'email' => null,
            ]),
        ]);

        $response->assertUnprocessable()
            ->assertJsonValidationErrors(['id_token']);

        $this->assertDatabaseCount('users', 0);
        $this->assertDatabaseCount('external_identities', 0);
    }

    public function test_apple_login_rejects_an_existing_email_without_linking_accounts(): void
    {
        User::factory()->create([
            'email' => 'apple-user@example.com',
        ]);
        $this->fakeAppleKeys();

        $response = $this->postJson('/api/oauth/login', [
            'provider' => 'apple',
            'id_token' => $this->issueToken(['sub' => 'apple-conflicting-user']),
        ]);

        $response->assertStatus(409)
            ->assertJsonPath('message', 'An account with this email already exists. Please sign in using your existing method.');

        $this->assertDatabaseCount('users', 1);
        $this->assertDatabaseCount('external_identities', 0);
    }

    #[DataProvider('linkedProviders')]
    public function test_apple_login_rejects_an_email_already_linked_to_another_provider(string $provider): void
    {
        $existing = User::factory()->create([
            'email' => 'apple-user@example.com',
        ]);

        ExternalIdentity::create([
            'user_id' => $existing->id,
            'provider' => $provider,
            'provider_user_id' => $provider.'-existing-sub',
            'last_login_at' => now(),
        ]);

        $this->fakeAppleKeys();

        $this->postJson('/api/oauth/login', [
            'provider' => 'apple',
            'id_token' => $this->issueToken(['sub' => 'apple-new-sub']),
        ])->assertStatus(409);

        $this->assertDatabaseCount('users', 1);
        $this->assertDatabaseCount('external_identities', 1);
    }

    /**
     * @return array<string, array{string}>
     */
    public static function linkedProviders(): array
    {
        return [
            'google' => ['google'],
            'facebook' => ['facebook'],
        ];
    }

    public function test_apple_login_fails_when_client_id_is_not_configured(): void
    {
        config()->set('services.apple.client_id', null);
        $this->fakeAppleKeys();

        $this->postJson('/api/oauth/login', [
            'provider' => 'apple',
            'id_token' => $this->issueToken(),
        ])->assertStatus(500);

        $this->assertDatabaseCount('users', 0);
    }

    public function test_apple_key_fetch_connection_errors_are_not_reported_as_invalid_tokens(): void
    {
        Http::fake([
            'https://appleid.apple.com/auth/keys' => function (): never {
                throw new ConnectionException('Apple keys are unavailable.');
            },
        ]);

        $this->postJson('/api/oauth/login', [
            'provider' => 'apple',
            'id_token' => 'token',
        ])
            ->assertServiceUnavailable()
            ->assertJsonMissingValidationErrors(['id_token']);
    }

    /**
     * @param  array<string, mixed>  $overrides
     */
    private function assertInvalidToken(array $overrides): void
    {
        $this->fakeAppleKeys();

        $this->postJson('/api/oauth/login', [
            'provider' => 'apple',
            'id_token' => $this->issueToken($overrides),
        ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['id_token']);
    }

    private function fakeAppleKeys(): void
    {
        Http::fake([
            'https://appleid.apple.com/auth/keys' => Http::response($this->jwks),
        ]);
    }

    /**
     * @param  array<string, mixed>  $overrides
     */
    private function issueToken(array $overrides = [], ?OpenSSLAsymmetricKey $signingKey = null): string
    {
        $claims = array_merge([
            'iss' => 'https://appleid.apple.com',
            'aud' => 'com.example.prosthetic',
            'exp' => time() + 3600,
            'sub' => 'apple-user',
            'email' => 'apple-user@example.com',
            'email_verified' => 'true',
        ], $overrides);

        return JWT::encode($claims, $signingKey ?? $this->privateKey, 'RS256', self::KEY_ID);
    }

    private function base64UrlEncode(string $value): string
    {
        return rtrim(strtr(base64_encode($value), '+/', '-_'), '=');
    }
}
