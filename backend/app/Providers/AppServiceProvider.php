<?php

namespace App\Providers;

use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;
use Illuminate\Support\Str;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        //
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        RateLimiter::for('auth', function (Request $request): Limit {
            $email = Str::lower(trim((string) $request->input('email')));

            return Limit::perMinute((int) config('auth.login_rate_limit', 5))
                ->by($email.'|'.$request->ip());
        });

        RateLimiter::for('password-reset-request', function (Request $request): array {
            $email = hash('sha256', Str::lower(trim((string) $request->input('email'))));

            return [
                Limit::perMinute(1)->by('reset-request-minute:'.$email),
                Limit::perHour(5)->by('reset-request-hour:'.$email),
                Limit::perMinute(12)->by('reset-request-ip:'.$request->ip()),
            ];
        });
        RateLimiter::for('password-reset-verify', function (Request $request): array {
            $email = hash('sha256', Str::lower(trim((string) $request->input('email'))));

            return [
                Limit::perMinute(10)->by('reset-verify-email:'.$email),
                Limit::perMinute(30)->by('reset-verify-ip:'.$request->ip()),
            ];
        });
        RateLimiter::for('specialist-search', function (Request $request): Limit {
            return Limit::perMinute((int) config('sharing.specialist_search_rate_limit', 30))
                ->by($request->user()?->getAuthIdentifier() ?? $request->ip());
        });
        RateLimiter::for('sync', function (Request $request): Limit {
            return Limit::perMinute((int) config('sync.rate_limit', 30))
                ->by($request->user()?->getAuthIdentifier() ?? $request->ip());
        });
        RateLimiter::for('attachments', function (Request $request): Limit {
            return Limit::perMinute((int) config('attachments.rate_limit', 30))
                ->by($request->user()?->getAuthIdentifier() ?? $request->ip());
        });
    }
}
