<?php

namespace App\Providers;

use App\Services\GameCatalogService;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Database\Events\MigrationsEnded;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    public function register(): void {}

    public function boot(): void
    {
        $appUrl = (string) config('app.url', '');

        if (
            (! $this->app->environment(['local', 'testing']) && $this->app->environment('production'))
            || str_starts_with($appUrl, 'https://')
        ) {
            URL::forceScheme('https');
        }

        RateLimiter::for('auth-otp-send', function (Request $request) {
            $email = strtolower(trim((string) $request->input('email', '')));

            return [
                Limit::perMinute(2)->by('otp-send:'.$request->ip().'|'.$email),
                Limit::perHour(10)->by('otp-send-hr:'.$request->ip()),
            ];
        });

        RateLimiter::for('auth-otp-verify', function (Request $request) {
            $email = strtolower(trim((string) $request->input('email', '')));

            return Limit::perMinute(8)->by('otp-verify:'.$request->ip().'|'.$email);
        });

        RateLimiter::for('auth-login', function (Request $request) {
            $identifier = strtolower(trim((string) $request->input('login', '')));

            return Limit::perMinute(10)->by('login:'.$request->ip().'|'.$identifier);
        });

        // Keep the file-cached game catalog in sync with the database: migrations (incl. migrate:fresh)
        // change the catalog tables, and `php artisan cache:clear` should clear it regardless of CACHE_STORE.
        Event::listen(MigrationsEnded::class, fn () => GameCatalogService::clearCache());
        Event::listen('cache:cleared', fn () => GameCatalogService::clearCache());
    }
}
