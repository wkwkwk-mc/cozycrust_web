<?php

use App\Models\Achievement;
use App\Models\Chapter;
use App\Models\Character;
use App\Models\DecorItem;
use App\Models\ExteriorSkin;
use App\Models\Ingredient;
use App\Models\KitchenSkin;
use App\Models\OrderTemplate;
use App\Models\Recipe;
use App\Models\SeasonalPack;
use App\Models\SideItem;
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
        ->and(DecorItem::count())->toBe(160)
        ->and(KitchenSkin::count())->toBe(12)
        ->and(SideItem::count())->toBe(6)
        ->and(ExteriorSkin::count())->toBe(9)
        ->and(SeasonalPack::count())->toBe(14)
        ->and(Upgrade::count())->toBe(12)
        ->and(StaffMember::count())->toBe(5)
        ->and(Achievement::count())->toBe(18);

    $ch1 = Chapter::with('beats')->find(1);
    expect($ch1)->not->toBeNull()
        ->and($ch1->beats)->toHaveCount(6)
        ->and($ch1->beats->first()->id)->toBe('ch1_day1_open');
});

it('supplies talking and seated animation frames for every independent walk-in', function (): void {
    $guests = json_decode(file_get_contents(database_path('data/walkins.json')), true, flags: JSON_THROW_ON_ERROR);
    $timings = json_decode(file_get_contents(resource_path('js/game/speechTimings.json')), true, flags: JSON_THROW_ON_ERROR);
    foreach ($guests as $guest) {
        $id = $guest['id'];
        $talk = $id.'_neutral_talk';
        $portrait = getimagesize(public_path("assets/images/characters/{$id}_neutral.webp"));
        $sheet = getimagesize(public_path("assets/images/characters/speech/{$talk}.webp"));
        expect($timings[$talk])->toHaveCount(4)
            ->and($sheet[0])->toBe($portrait[0] * count($timings[$talk]))
            ->and($sheet[1])->toBe($portrait[1]);

        $poses = [];
        foreach (range(0, 3) as $frame) {
            $path = public_path("assets/images/characters/{$id}_eat_f{$frame}.webp");
            expect(array_slice(getimagesize($path), 0, 2))->toBe([280, 280]);
            $poses[] = hash_file('sha256', $path);
        }
        expect(array_unique($poses))->toHaveCount(4);
    }
});

it('supplies four doorway poses for each arriving customer', function (): void {
    $this->seed(GameDataSeeder::class);
    $walkIns = json_decode(file_get_contents(database_path('data/walkins.json')), true, flags: JSON_THROW_ON_ERROR);
    $customers = Character::pluck('id')->merge(array_column($walkIns, 'id'));

    foreach ($customers as $id) {
        $sheet = getimagesize(public_path("assets/images/characters/{$id}_entry.webp"));
        expect(array_slice($sheet, 0, 2))->toBe([768, 288]);
    }
});

it('supplies a cutscene gaze that fits each speaking portrait', function (): void {
    $timings = json_decode(file_get_contents(resource_path('js/game/speechTimings.json')), true, flags: JSON_THROW_ON_ERROR);
    $atlas = json_decode(file_get_contents(resource_path('js/game/cutsceneEyes.json')), true, flags: JSON_THROW_ON_ERROR);
    [$sheetWidth, $sheetHeight] = getimagesize(public_path('assets/images/characters/cutscene_eyes.webp'));
    $tileWidth = $atlas['tileWidth'];
    $tileHeight = $atlas['tileHeight'];
    $tiles = [];

    expect($sheetWidth)->toBe($atlas['columns'] * $tileWidth);
    foreach ($timings as $talkKey => $frames) {
        $pose = str($talkKey)->beforeLast('_talk')->toString();
        expect($atlas['poses'])->toHaveKey($pose);
        [$tile, $x, $y] = $atlas['poses'][$pose];
        [$width, $height] = getimagesize(public_path("assets/images/characters/speech/{$talkKey}.webp"));
        $tiles[] = $tile;

        expect($height)->toBe($atlas['portraitSize'])
            ->and($width)->toBe(count($frames) * $height)
            ->and($x)->toBeBetween(0, $height - $tileWidth)
            ->and($y)->toBeBetween(0, $height - $tileHeight)
            ->and($tile)->toBeBetween(0, $atlas['columns'] * intdiv($sheetHeight, $tileHeight) - 1);
    }

    expect(array_unique($tiles))->toHaveCount(count($tiles));
});

it('supplies filled kitchen prep container sprites for every sauce, dough, cheese, and topping', function (): void {
    $this->seed(GameDataSeeder::class);

    $required = collect([
        'sauce_tomato',
        'sauce_pesto',
        'sauce_garlic',
        'dough_classic',
        'dough_wheat',
        'cheese',
    ])->merge(Ingredient::pluck('id'));

    foreach ($required as $key) {
        $path = public_path("assets/images/kitchen/bins/bin_{$key}.webp");
        expect(is_file($path))->toBeTrue("Missing kitchen container sprite: {$path}");
        $size = getimagesize($path);
        expect(array_slice($size, 0, 2))->toBe([256, 256]);
    }
});

it('supplies full-resolution kitchen prep, slice, and unique animated oven assets', function (): void {
    $this->seed(GameDataSeeder::class);

    foreach (KitchenSkin::all() as $skin) {
        $scene = public_path($skin->scene_asset);
        $preview = public_path($skin->preview_asset);
        expect(is_file($scene))->toBeTrue("Missing kitchen skin scene: {$scene}")
            ->and(is_file($preview))->toBeTrue("Missing kitchen skin preview: {$preview}")
            ->and(array_slice(getimagesize($scene), 0, 2))->toBe([1280, 720]);
    }

    $ovenHashes = [];
    foreach (DecorItem::where('slot', 'ovenSkin')->get() as $oven) {
        for ($f = 0; $f < 4; $f++) {
            $kPath = public_path("assets/images/kitchen/kitchen_bg_oven_{$oven->id}_f{$f}.webp");
            $rPath = public_path("assets/images/restaurant/{$oven->id}_f{$f}.webp");
            expect(is_file($kPath))->toBeTrue("Missing oven frame: {$kPath}")
                ->and(is_file($rPath))->toBeTrue("Missing oven shop thumb: {$rPath}")
                ->and(array_slice(getimagesize($kPath), 0, 2))->toBe([1280, 720])
                ->and(array_slice(getimagesize($rPath), 0, 2))->toBe([380, 320]);
        }
        $ovenHashes[] = hash_file('sha256', public_path("assets/images/kitchen/kitchen_bg_oven_{$oven->id}_f0.webp"));
    }

    expect(array_unique($ovenHashes))->toHaveCount(11);
});

it('supplies side item, garden crop, and exterior storefront sprites', function (): void {
    $this->seed(GameDataSeeder::class);

    foreach (SideItem::all() as $side) {
        $path = public_path($side->icon_asset);
        expect(is_file($path))->toBeTrue("Missing side item sprite: {$path}");
    }

    foreach (ExteriorSkin::all() as $ext) {
        expect(is_file(public_path($ext->scene_asset)))->toBeTrue("Missing exterior scene: {$ext->scene_asset}")
            ->and(is_file(public_path($ext->preview_asset)))->toBeTrue("Missing exterior preview: {$ext->preview_asset}");
    }

    foreach (['basil', 'tomato', 'garlic', 'jalapeno'] as $crop) {
        $path = public_path("assets/images/ui/garden_{$crop}.webp");
        expect(is_file($path))->toBeTrue("Missing garden crop sprite: {$path}");
    }
});
