<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\User;
use Illuminate\Foundation\Http\Middleware\PreventRequestForgery;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Support\EnforcedCsrfToken;
use Tests\TestCase;

class WebRegistrationTest extends TestCase
{
    use RefreshDatabase;

    private function registration(): array
    {
        return ['first_name' => ' Anna Maria ', 'last_name' => ' Żółć-Kowalska ', 'email' => ' ANNA@EXAMPLE.COM ', 'medical_specialization' => 'Protetyka', 'nip' => '526-025-02-74', 'password' => 'Password123!', 'password_confirmation' => 'Password123!'];
    }

    public function test_registration_requires_csrf_and_creates_a_prosthetist_without_logging_in_or_issuing_tokens(): void
    {
        config(['session.driver' => 'database']);
        $this->app->bind(PreventRequestForgery::class, EnforcedCsrfToken::class);
        $this->postJson('/api/web/register', $this->registration())->assertStatus(419);
        $csrf = $this->get('/sanctum/csrf-cookie')->assertNoContent();
        $this->withCredentials()
            ->withCookie(config('session.cookie'), $csrf->getCookie(config('session.cookie'))->getValue())
            ->withHeader('X-XSRF-TOKEN', urldecode($csrf->getCookie('XSRF-TOKEN', decrypt: false)->getValue()))
            ->postJson('/api/web/register', $this->registration())->assertOk()->assertJsonMissingPath('token');
        $user = User::where('email', 'anna@example.com')->firstOrFail();
        $this->assertSame(UserRole::PROSTHETIST, $user->role);
        $this->assertSame('Anna Maria Żółć-Kowalska', $user->name);
        $this->assertSame('5260250274', $user->nip);
        $this->assertSame('Protetyka', $user->medical_specialization);
        $this->assertNotNull($user->specialist_code);
        $this->assertTrue(Hash::check('Password123!', $user->password));
        $this->assertDatabaseCount('personal_access_tokens', 0);
        $this->assertGuest('web');
    }

    public function test_registration_rejects_role_and_invalid_details_and_accepts_repeated_nip(): void
    {
        $this->postJson('/api/web/register', [...$this->registration(), 'role' => 'admin'])->assertUnprocessable()->assertJsonValidationErrors('role');
        $this->postJson('/api/web/register', [...$this->registration(), 'first_name' => '   ', 'last_name' => '   ', 'email' => 'anna..maria@example.com', 'nip' => 'abc', 'medical_specialization' => '   '])->assertUnprocessable()->assertJsonValidationErrors(['first_name', 'last_name', 'email', 'nip', 'medical_specialization']);
        $this->postJson('/api/web/register', [...$this->registration(), 'nip' => '1234567890'])->assertUnprocessable()->assertJsonValidationErrors('nip');
        $this->postJson('/api/web/register', $this->registration())->assertOk();
        $this->postJson('/api/web/register', [...$this->registration(), 'email' => 'other@example.com'])->assertOk();
    }

    public function test_new_and_existing_emails_receive_the_same_response_and_existing_accounts_are_preserved(): void
    {
        $patient = User::factory()->create(['email' => 'patient@example.com'])->refresh();
        $original = $patient->getRawOriginal();
        foreach (['pl', 'en'] as $locale) {
            $this->withHeader('Accept-Language', $locale);
            $expected = ['message' => __('web_auth.registration_received', [], $locale)];
            $this->postJson('/api/web/register', [...$this->registration(), 'email' => $locale.'@example.com'])
                ->assertOk()->assertExactJson($expected);
            $this->postJson('/api/web/register', [...$this->registration(), 'email' => ' PATIENT@EXAMPLE.COM '])
                ->assertOk()->assertExactJson($expected);
            $this->assertGuest('web');
        }
        $this->assertSame($original, $patient->refresh()->getRawOriginal());
        $this->assertDatabaseCount('users', 3);
        $this->assertDatabaseCount('personal_access_tokens', 0);
    }

    public function test_invalid_field_types_are_validation_errors(): void
    {
        $this->postJson('/api/web/register', [...$this->registration(), 'first_name' => [], 'last_name' => [], 'email' => [], 'medical_specialization' => [], 'nip' => []])
            ->assertUnprocessable()->assertJsonValidationErrors(['first_name', 'last_name', 'email', 'medical_specialization', 'nip']);
        $initialLocale = app()->getLocale();
        foreach (['pl' => 'Podaj wartość tekstową.', 'en' => 'Enter a text value.'] as $locale => $message) {
            $this->withHeader('Accept-Language', $locale)
                ->postJson('/api/web/login', ['email' => ['invalid'], 'password' => 'Password123!'])
                ->assertUnprocessable()->assertJsonValidationErrors('email')->assertJsonPath('errors.email.0', $message);
            $this->withHeader('Accept-Language', $locale)
                ->postJson('/api/web/register', [...$this->registration(), 'first_name' => ['invalid']])
                ->assertUnprocessable()->assertJsonValidationErrors('first_name')->assertJsonPath('errors.first_name.0', $message);
            $this->assertSame($initialLocale, app()->getLocale());
        }
    }

    #[DataProvider('invalidPasswords')]
    public function test_each_password_requirement_is_enforced(string $password, string $confirmation): void
    {
        $this->postJson('/api/web/register', [...$this->registration(), 'password' => $password, 'password_confirmation' => $confirmation])->assertUnprocessable()->assertJsonValidationErrors('password');
    }

    public static function invalidPasswords(): iterable
    {
        foreach (['Short1!', 'lowercase123!', 'UPPERCASE123!', 'NoNumbersHere!', 'NoSymbols12345', 'ПАРОЛЬabcdefgh123!'] as $password) {
            yield $password => [$password, $password];
        }
        yield 'confirmation' => ['Password123!', 'different'];
    }
}
