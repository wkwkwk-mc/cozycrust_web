<?php

use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

it('serves the game manifest in either orientation', function (): void {
    $this->get('/manifest.webmanifest')->assertOk()->assertJson([
        'name' => 'Cozy Crust',
        'display' => 'fullscreen',
        'orientation' => 'any',
    ]);
});

it('opens the game and its API on desktops and tablets', function (string $agent): void {
    $this->withHeaders(['User-Agent' => $agent])
        ->get('/')->assertOk()->assertSee('window.__COZY_BOOTSTRAP__', false);
    $this->getJson('/api/v1/bootstrap')->assertOk()->assertJsonStructure(['state', 'catalogs']);
})->with([
    'Windows desktop' => 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/128.0.0.0 Safari/537.36',
    'Mac or iPad in desktop mode' => 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) AppleWebKit/605.1.15 Version/17.0 Safari/605.1.15',
    'iPad' => 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1',
    'iPad with Macintosh and Mobile tokens' => 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/605.1.15',
    'Android tablet' => 'Mozilla/5.0 (Linux; Android 13; K) AppleWebKit/537.36 Chrome/128.0.0.0 Safari/537.36',
]);

it('directs phone players to a desktop or tablet', function (array $headers): void {
    $this->withHeaders($headers)->get('/')->assertForbidden()->assertSee('desktop, laptop, or tablet');
    $this->getJson('/api/v1/bootstrap')->assertForbidden()->assertJsonPath('code', 'DESKTOP_TABLET_ONLY');
})->with([
    'iPhone' => [['User-Agent' => 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1']],
    'Android phone' => [['User-Agent' => 'Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 Chrome/128.0.0.0 Mobile Safari/537.36']],
    'mobile client hint' => [['Sec-CH-UA-Mobile' => '?1']],
]);
