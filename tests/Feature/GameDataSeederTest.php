<?php

use App\Models\Achievement;
use App\Models\Chapter;
use App\Models\Character;
use App\Models\DecorItem;
use App\Models\Ingredient;
use App\Models\OrderTemplate;
use App\Models\Recipe;
use App\Models\SeasonalPack;
use App\Models\StaffMember;
use App\Models\StoryBeat;
use App\Models\Upgrade;
use Database\Seeders\GameDataSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

it('seeds complete cozy crust story, catalogs, and assets', function (): void {
    $this->seed(GameDataSeeder::class);

    expect(Character::count())->toBe(12)
        ->and(Chapter::count())->toBe(45)
        ->and(StoryBeat::count())->toBe(270)
        ->and(OrderTemplate::count())->toBe(16)
        ->and(Ingredient::count())->toBe(20)
        ->and(Recipe::count())->toBe(18)
        ->and(DecorItem::count())->toBe(154)
        ->and(SeasonalPack::count())->toBe(12)
        ->and(Upgrade::count())->toBe(10)
        ->and(StaffMember::count())->toBe(5)
        ->and(Achievement::count())->toBe(18);

    $ch1 = Chapter::with('beats')->find(1);
    expect($ch1)->not->toBeNull()
        ->and($ch1->beats)->toHaveCount(6)
        ->and($ch1->beats->first()->id)->toBe('ch1_day1_open');
});
