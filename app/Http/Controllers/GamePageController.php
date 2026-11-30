<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\ResolvesPlayerProfile;
use App\Models\User;
use App\Services\SaveSlotService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Auth;

class GamePageController extends Controller
{
    use ResolvesPlayerProfile;

    public function index(Request $request, SaveSlotService $saveSlotService): Response
    {
        $user = Auth::user();

        if (! $user instanceof User) {
            return response()->view('game.index', [
                'bootstrap' => [
                    'authenticated' => false,
                    'profile' => null,
                    'settings' => null,
                    'state' => null,
                    'slots' => [],
                    'catalogs' => null,
                ],
            ]);
        }

        $profile = $saveSlotService->resolveOrCreateProfile(null, $user);
        $bootstrap = $saveSlotService->buildBootstrapPayload($profile, true);
        $bootstrap['authenticated'] = true;

        return response()
            ->view('game.index', [
                'bootstrap' => $bootstrap,
            ])
            ->cookie(
                'cozy_device_token',
                $profile->device_token,
                60 * 24 * 365,
                '/',
                config('session.domain'),
                $this->isSecureCookieContext($request),
                true,
                false,
                'lax'
            );
    }

    public function manifest(): JsonResponse
    {
        return response()->json([
            'name' => 'Cozy Crust',
            'short_name' => 'Cozy Crust',
            'description' => 'Cozy Crust 2D pizzeria cooking, narrative storyline, and shop management game.',
            'start_url' => '/',
            'display' => 'fullscreen',
            'orientation' => 'any',
            'background_color' => '#FAF4EA',
            'theme_color' => '#E07A5F',
            'icons' => [
                [
                    'src' => '/assets/images/branding/app_icon.webp',
                    'sizes' => '512x512',
                    'type' => 'image/webp',
                    'purpose' => 'any maskable',
                ],
            ],
        ], 200, ['Content-Type' => 'application/manifest+json']);
    }
}