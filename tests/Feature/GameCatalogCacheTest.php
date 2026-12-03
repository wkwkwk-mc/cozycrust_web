<?php

use App\Services\GameCatalogService;
use Database\Seeders\GameDataSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\File;

uses(RefreshDatabase::class);

const CLIENT_EXPORT_CACHE_KEY = 'cozycrust.catalog.v2.client_export';

beforeEach(function (): void {
    // The catalog cache is disabled in the "testing" environment, so run these as "local"
    // against an isolated file-cache directory.
    $this->cacheDir = storage_path('framework/testing/catalog-cache-'.uniqid());
    config(['cache.stores.file.path' => $this->cacheDir]);
    Cache::forgetDriver('file');
    $this->app->detectEnvironment(fn (): string => 'local');
});

afterEach(function (): void {
    File::deleteDirectory($this->cacheDir);
});

it('does not cache an empty catalog before the database is seeded', function (): void {
    expect((new GameCatalogService)->exportClientCatalogs()['decorItems'])->toBeEmpty()
        ->and(Cache::store('file')->get(CLIENT_EXPORT_CACHE_KEY))->toBeNull();

    $this->seed(GameDataSeeder::class);

    expect((new GameCatalogService)->exportClientCatalogs()['decorItems'])->toHaveCount(160)
        ->and(Cache::store('file')->get(CLIENT_EXPORT_CACHE_KEY))->toBeArray();
});

it('ignores a stale empty catalog that is already in the cache', function (): void {
    $this->seed(GameDataSeeder::class);
    Cache::store('file')->put(CLIENT_EXPORT_CACHE_KEY, ['decorItems' => []], 3600);
    Cache::store('file')->put('cozycrust.catalog.v2.decor_items', [], 3600);

    expect((new GameCatalogService)->exportClientCatalogs()['decorItems'])->toHaveCount(160);
});

it('refreshes the catalog cache when seeding and when running cache:clear', function (): void {
    $this->seed(GameDataSeeder::class);
    (new GameCatalogService)->exportClientCatalogs();
    expect(Cache::store('file')->get(CLIENT_EXPORT_CACHE_KEY))->toBeArray();

    $this->seed(GameDataSeeder::class);
    expect(Cache::store('file')->get(CLIENT_EXPORT_CACHE_KEY))->toBeNull();

    (new GameCatalogService)->exportClientCatalogs();
    Artisan::call('cache:clear');
    expect(Cache::store('file')->get(CLIENT_EXPORT_CACHE_KEY))->toBeNull();
});
