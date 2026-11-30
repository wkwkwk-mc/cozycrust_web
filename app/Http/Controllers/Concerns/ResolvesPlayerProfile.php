<?php

namespace App\Http\Controllers\Concerns;

use App\Models\PlayerProfile;
use App\Models\User;
use App\Services\SaveSlotService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;

trait ResolvesPlayerProfile
{
    protected function resolveProfile(Request $request, SaveSlotService $saveSlotService): PlayerProfile
    {
        $user = Auth::user();
        if (! $user instanceof User) {
            abort(401, 'Please sign in to play Cozy Crust.');
        }

        return $saveSlotService->resolveOrCreateProfile(null, $user);
    }

    protected function isSecureCookieContext(?Request $request = null): bool
    {
        $req = $request ?? request();

        return $req->isSecure() || str_starts_with((string) config('app.url', ''), 'https://');
    }

    /**
     * @param  array<string, mixed>  $data
     */
    protected function jsonWithDeviceCookie(array $data, PlayerProfile $profile, int $status = 200): JsonResponse
    {
        return response()
            ->json($data, $status)
            ->cookie(
                'cozy_device_token',
                $profile->device_token,
                60 * 24 * 365,
                '/',
                config('session.domain'),
                $this->isSecureCookieContext(),
                true,
                false,
                'lax'
            );
    }
}