<?php

use App\Models\User;
use Database\Seeders\GameDataSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

it('serves the game manifest in either orientation', function (): void {
    $this->get('/manifest.webmanifest')->assertOk()->assertJson([
        'name' => 'Cozy Crust',
        'display' => 'fullscreen',
        'orientation' => 'any',
    ]);
});

it('opens the game shell and serves bootstrap API to authenticated players', function (string $agent): void {
    $this->seed(GameDataSeeder::class);

    $this->withHeaders(['User-Agent' => $agent])
        ->get('/')->assertOk()
        ->assertSee('window.__COZY_BOOTSTRAP__', false)
        ->assertSee('data-fullscreen-toggle', false)
        ->assertSee('kitchen-top-strip', false)
        ->assertSee('id="rotate-gate"', false)
        ->assertSee('id="fullscreen-gate"', false)
        ->assertSee('id="btn-reenter-fullscreen"', false);

    $this->withHeaders(['User-Agent' => $agent])
        ->getJson('/api/v1/bootstrap')->assertUnauthorized();

    $this->actingAs(User::factory()->create())
        ->withHeaders(['User-Agent' => $agent])
        ->getJson('/api/v1/bootstrap')->assertOk()->assertJsonStructure(['state', 'catalogs']);
})->with([
    'Windows desktop' => 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/128.0.0.0 Safari/537.36',
    'Mac or iPad in desktop mode' => 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) AppleWebKit/605.1.15 Version/17.0 Safari/605.1.15',
    'iPad' => 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1',
    'iPad with Macintosh and Mobile tokens' => 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/605.1.15',
    'Android tablet' => 'Mozilla/5.0 (Linux; Android 13; K) AppleWebKit/537.36 Chrome/128.0.0.0 Safari/537.36',
    'iPhone mobile' => 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Version/17.5 Mobile/15E148 Safari/604.1',
    'Android phone mobile' => 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/128.0.0.0 Mobile Safari/537.36',
]);
