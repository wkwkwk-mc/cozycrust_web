<?php

use App\Models\Character;
use App\Models\DailyChallengeRun;
use App\Models\SaveSlot;
use App\Models\SaveSlotExteriorSkin;
use App\Models\SaveSlotGardenPlot;
use App\Models\SaveSlotKitchenSkin;
use App\Models\User;
use App\Services\StoryProgressionService;
use Database\Seeders\GameDataSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(GameDataSeeder::class);
    $this->actingAs(User::factory()->create());
    $this->getJson('/api/v1/bootstrap')->assertOk();
    $this->slot = SaveSlot::where('slot_number', 1)->firstOrFail();
});

it('opens with the story ticket and deals unique introduced visitors throughout the season', function (): void {
    $story = app(StoryProgressionService::class);
    $cast = Character::pluck('unlock_day', 'id');
    foreach ([1, 3, 7, 13, 37, 49, 139, 270] as $day) {
        $this->slot->current_day = $day;
        $orders = $story->buildDayPayload($this->slot)['orders'];
        expect(array_unique(array_column($orders, 'characterId')))->toHaveCount(count($orders))
            ->and(array_unique(array_column($orders, 'greetingLine')))->toHaveCount(count($orders));
        foreach ($orders as $order) {
            $id = $order['characterId'];
            expect($cast[$id] ?? 1)->toBeLessThanOrEqual($day);
            expect(is_file(public_path("assets/images/characters/{$id}_neutral.webp")))->toBeTrue();
        }
    }
    $this->postJson('/api/v1/day/start')->assertOk()->assertJsonPath('dayData.orders.0.id', 'story_ch1_d1');
});

it('charges deliveries once, consumes stock on service, and carries an unfinished encounter forward', function (): void {
    $this->slot->update(['state_json' => [...$this->slot->state_json, 'pantryUnits' => 5]]);
    $receipt = ['units' => 20, 'receipt' => (string) Str::uuid()];
    foreach ([1, 2] as $_) {
        $this->postJson('/api/v1/shop/pantry/restock', $receipt)->assertOk()
            ->assertJsonPath('state.coins', 45)->assertJsonPath('state.pantryUnits', 25);
    }
    $day = $this->postJson('/api/v1/day/start')->json('dayData');
    $ticket = collect($day['orders'])->first(fn ($o) => str_starts_with($o['characterId'], 'guest_'));
    $submitted = ['order' => $ticket, 'builtPizzas' => [['dough' => 'classic']], 'ingredientSpend' => 5,
        'patienceRemainingRatio' => 0.8, 'submissionId' => (string) Str::uuid()];
    $result = $this->postJson('/api/v1/order/complete', $submitted)->assertOk()->json();
    expect($result['state']['pantryUnits'])->toBe(20)
        ->and($result['state']['coins'])->toBe(45 + $result['boostedCoins'] + $result['grade']['tipEarned'])
        ->and($result['state']['characterAffinity'])->not->toHaveKey($ticket['characterId']);
    $this->postJson('/api/v1/order/complete', $submitted)->assertOk()->assertJsonPath('state.pantryUnits', 20);
    $again = $this->postJson('/api/v1/day/start')->assertOk()->json('dayData.orders');
    expect(array_column($again, 'characterId'))->not->toContain($ticket['characterId']);
    $summary = ['day' => 1, 'ordersServed' => 1, 'perfectOrders' => 0, 'salesCoins' => 0,
        'tipCoins' => 0, 'ingredientCost' => 0, 'rentCost' => 30, 'xpGained' => 0, 'tossedPizzas' => 0];
    $this->postJson('/api/v1/day/complete', ['summary' => $summary])->assertOk()
        ->assertJsonPath('state.currentDay', 2)->assertJsonPath('state.storyDay', 1)->assertJsonPath('summary.ingredientCost', 10);
});

it('can recover at zero coins and keeps stock when shelves expand', function (): void {
    $this->slot->update(['coins' => 0, 'state_json' => [...$this->slot->state_json, 'pantryUnits' => 0]]);
    $this->postJson('/api/v1/shop/pantry/restock', ['units' => 24, 'receipt' => (string) Str::uuid(), 'community' => true])
        ->assertOk()->assertJsonPath('state.pantryUnits', 24)->assertJsonPath('state.coins', 0);
    $this->postJson('/api/v1/shop/pantry/restock', ['units' => 24, 'receipt' => (string) Str::uuid(), 'community' => true])->assertUnprocessable();
    $this->slot->update(['coins' => 1500]);
    $this->postJson('/api/v1/shop/upgrade/buy', ['upgradeId' => 'pantry_shelves'])->assertOk()
        ->assertJsonPath('state.upgradeTiers.pantry_shelves', 1)->assertJsonPath('state.pantryUnits', 24);
    $this->postJson('/api/v1/shop/pantry/restock', ['units' => 150, 'receipt' => (string) Str::uuid()])
        ->assertOk()->assertJsonPath('state.pantryUnits', 150);
});

it('prices only missing set pieces in gems and persists snapped furniture positions', function (): void {
    $this->slot->update(['current_chapter' => 45, 'coins' => 0, 'gems' => 400]);
    $pack = ['packId' => 'pack_rainy_cafe'];
    $first = $this->postJson('/api/v1/shop/pack/buy', $pack)->assertOk()->assertJsonPath('state.coins', 0)->json('state');
    expect($first['gems'])->toBeLessThan(400);
    $this->postJson('/api/v1/shop/pack/buy', $pack)->assertOk()->assertJsonPath('state.gems', $first['gems']);
    $this->postJson('/api/v1/shop/decor/equip', ['decorId' => 'top_espresso', 'position' => 2])
        ->assertOk()->assertJsonPath('state.decorPositions.counterRight', 2);
});

it('resumes at the furthest active time and ignores late clock updates from an older save', function (): void {
    $start = $this->postJson('/api/v1/day/start')->assertOk()->json();
    $clock = [
        'day' => 1, 'slotNumber' => 1, 'generation' => $start['state']['saveGeneration'],
        'elapsedMs' => 360000, 'ticketId' => $start['dayData']['orders'][0]['id'],
    ];
    $this->postJson('/api/v1/day/clock', $clock)->assertOk();
    $this->postJson('/api/v1/day/clock', [...$clock, 'elapsedMs' => 500])->assertOk();
    $this->postJson('/api/v1/day/clock', [...$clock, 'generation' => 'old-slot', 'ticketId' => null])->assertOk();
    $this->postJson('/api/v1/day/start')->assertOk()
        ->assertJsonPath('dayData.clock.elapsedMs', 360000)
        ->assertJsonPath('dayData.clock.ticketId', $clock['ticketId']);

    $fresh = $this->postJson('/api/v1/day/start', ['startAtOpening' => true])->assertOk()
        ->assertJsonPath('dayData.clock.elapsedMs', 0)
        ->assertJsonPath('dayData.clock.ticketId', null)
        ->json('dayData.clock');
    expect($fresh['openingId'])->toBeString()->not->toBeEmpty();

    // A stale 8 PM checkpoint from the previous shift opening must be ignored.
    $this->postJson('/api/v1/day/clock', [...$clock, 'elapsedMs' => 330000])->assertOk();
    $this->postJson('/api/v1/day/start')->assertOk()
        ->assertJsonPath('dayData.clock.elapsedMs', 0)
        ->assertJsonPath('dayData.clock.openingId', $fresh['openingId']);
});

it('includes the expanded four-table dining room by default', function (): void {
    $this->getJson('/api/v1/bootstrap')->assertOk()
        ->assertJsonPath('state.upgradeTiers.dining_annex', 1);

    $this->slot->update(['coins' => 1000]);
    $this->postJson('/api/v1/shop/upgrade/buy', ['upgradeId' => 'dining_annex'])->assertUnprocessable();
    expect($this->slot->fresh()->coins)->toBe(1000);
});

it('purchases and equips customizable prep and slice kitchen skins via foreign-keyed tables', function (): void {
    $this->getJson('/api/v1/bootstrap')->assertOk()
        ->assertJsonPath('state.equippedKitchenSkins.prepSkin', 'prep_classic_stainless')
        ->assertJsonPath('state.equippedKitchenSkins.sliceSkin', 'slice_warm_oak')
        ->assertJsonCount(12, 'catalogs.kitchenSkins');

    $this->postJson('/api/v1/shop/kitchen-skin/buy', ['skinId' => 'prep_blush_patisserie'])
        ->assertUnprocessable();

    $this->slot->update(['current_chapter' => 4, 'coins' => 2500, 'gems' => 10]);

    $bought = $this->postJson('/api/v1/shop/kitchen-skin/buy', ['skinId' => 'prep_blush_patisserie'])
        ->assertOk()
        ->assertJsonPath('state.equippedKitchenSkins.prepSkin', 'prep_blush_patisserie')
        ->assertJsonPath('state.coins', 1820)
        ->json('state');

    expect($bought['perks']['tipMultiplier'])->toBeGreaterThan(1.0)
        ->and(SaveSlotKitchenSkin::where('save_slot_id', $this->slot->id)
            ->where('kitchen_skin_id', 'prep_blush_patisserie')
            ->where('equipped_slot', 'prepSkin')
            ->exists())->toBeTrue();

    $this->postJson('/api/v1/shop/kitchen-skin/equip', ['skinId' => 'prep_classic_stainless'])
        ->assertOk()
        ->assertJsonPath('state.equippedKitchenSkins.prepSkin', 'prep_classic_stainless');

    $this->postJson('/api/v1/shop/kitchen-skin/buy', ['skinId' => 'slice_blush_bakery'])
        ->assertOk()
        ->assertJsonPath('state.equippedKitchenSkins.sliceSkin', 'slice_blush_bakery')
        ->assertJsonPath('state.coins', 1200);
});

it('grades half-and-half sauces, dietary allergies, side add-ons, rush bonuses, and VIP critic viral buzz', function (): void {
    $this->slot->update(['current_day' => 4, 'coins' => 200, 'gems' => 5]);

    $leftStrokes = [];
    $rightStrokes = [];
    foreach ([-0.6, -0.35, -0.15] as $x) {
        foreach ([-0.5, -0.2, 0.1, 0.4] as $y) {
            $leftStrokes[] = ['dx' => $x, 'dy' => $y, 'sauce' => 'tomato'];
            $rightStrokes[] = ['dx' => -$x, 'dy' => $y, 'sauce' => 'pesto'];
        }
    }

    $vipOrder = [
        'id' => 'vip_split_order',
        'characterId' => 'guest_nico',
        'isVipCritic' => true,
        'dietaryTag' => 'dairy_free',
        'sideItemId' => 'garlic_knots',
        'serviceDay' => 4,
        'pizzas' => [[
            'dough' => 'classic',
            'sauce' => 'tomato',
            'sauceLeft' => 'tomato',
            'sauceRight' => 'pesto',
            'wantCheese' => false,
            'cheeseZone' => 'none',
            'toppings' => [],
            'bakePreference' => 'regular',
            'targetSlices' => 6,
            'basePay' => 24,
            'recipeName' => 'Split Marinara Pesto Pie',
        ]],
    ];

    $res = $this->postJson('/api/v1/order/complete', [
        'submissionId' => (string) Str::uuid(),
        'serviceDay' => 4,
        'order' => $vipOrder,
        'builtPizzas' => [[
            'dough' => 'classic',
            'sauce' => 'tomato',
            'sauceStrokes' => array_merge($leftStrokes, $rightStrokes),
            'cheeseStrokes' => [],
            'toppings' => [],
            'bakeProgress' => 0.74,
            'sliceCount' => 6,
        ]],
        'patienceRemainingRatio' => 0.85,
        'ingredientSpend' => 6,
        'isDelivery' => false,
        'packedSideId' => 'garlic_knots',
        'isRushHour' => true,
        'hearthStokeBonus' => 0.04,
    ])->assertOk()->json();

    expect($res['grade']['outcome'])->toBe('perfect')
        ->and($res['grade']['sideBonusCoins'])->toBeGreaterThan(0)
        ->and($res['grade']['rushBonusCoins'])->toBeGreaterThan(0)
        ->and($res['vipGemBonus'])->toBe(2)
        ->and($res['viralBuzzGranted'])->toBeTrue()
        ->and($res['state']['gems'])->toBe(7)
        ->and($res['state']['viralBuzzDay'])->toBe(5);

    $this->slot->refresh();
    $this->slot->update(['current_day' => 5]);
    $this->getJson('/api/v1/bootstrap')->assertOk()
        ->assertJsonPath('state.perks.viralBuzzActive', true);
});

it('purchases and equips exterior storefront skins via foreign-keyed tables', function (): void {
    $this->getJson('/api/v1/bootstrap')->assertOk()
        ->assertJsonPath('state.equippedExteriorSkins.awning', 'awning_terracotta')
        ->assertJsonPath('state.equippedExteriorSkins.planter', 'planter_oak_herbs')
        ->assertJsonPath('state.equippedExteriorSkins.streetSign', 'street_sign_wood')
        ->assertJsonCount(9, 'catalogs.exteriorSkins');

    $this->slot->update(['current_chapter' => 6, 'coins' => 3000, 'gems' => 15]);

    $this->postJson('/api/v1/shop/exterior-skin/buy', ['skinId' => 'awning_blush_scallop'])
        ->assertOk()
        ->assertJsonPath('state.equippedExteriorSkins.awning', 'awning_blush_scallop');

    expect(SaveSlotExteriorSkin::where('save_slot_id', $this->slot->id)
        ->where('exterior_skin_id', 'awning_blush_scallop')
        ->where('equipped_slot', 'awning')
        ->exists())->toBeTrue();

    $this->postJson('/api/v1/shop/exterior-skin/equip', ['skinId' => 'awning_terracotta'])
        ->assertOk()
        ->assertJsonPath('state.equippedExteriorSkins.awning', 'awning_terracotta');
});

it('plants, waters, grows overnight, and harvests rooftop garden plots for free pantry stock', function (): void {
    $this->slot->update(['state_json' => [...$this->slot->state_json, 'pantryUnits' => 40]]);

    $this->postJson('/api/v1/garden/plant', ['plotIndex' => 0, 'cropId' => 'basil'])
        ->assertOk()
        ->assertJsonPath('state.gardenPlots.0.cropId', 'basil')
        ->assertJsonPath('state.gardenPlots.0.growthStage', 1);

    $this->postJson('/api/v1/garden/water', ['plotIndex' => 0])
        ->assertOk()
        ->assertJsonPath('state.gardenPlots.0.growthStage', 2);

    $this->postJson('/api/v1/garden/water', ['plotIndex' => 0])->assertUnprocessable();

    $summary = ['day' => 1, 'ordersServed' => 1, 'perfectOrders' => 1, 'salesCoins' => 25,
        'tipCoins' => 5, 'ingredientCost' => 0, 'rentCost' => 10, 'xpGained' => 10, 'tossedPizzas' => 0];
    $this->postJson('/api/v1/day/complete', ['summary' => $summary])->assertOk()
        ->assertJsonPath('state.gardenPlots.0.growthStage', 3);

    $harvest = $this->postJson('/api/v1/garden/harvest', ['plotIndex' => 0])
        ->assertOk()
        ->json();

    expect($harvest['pantryGained'])->toBe(18)
        ->and($harvest['state']['pantryUnits'])->toBe(58)
        ->and(SaveSlotGardenPlot::where('save_slot_id', $this->slot->id)->where('plot_index', 0)->value('crop_id'))->toBeNull();
});

it('serves today daily rush challenge, awards once-daily bonus, and ranks leaderboard entries', function (): void {
    $today = $this->getJson('/api/v1/challenge/today')
        ->assertOk()
        ->assertJsonCount(4, 'orders')
        ->assertJsonPath('rewardClaimedToday', false)
        ->json();

    expect($today['orders'][0]['isDailyChallenge'])->toBeTrue();

    $first = $this->postJson('/api/v1/challenge/submit', [
        'score' => 1480,
        'pizzasServed' => 4,
        'perfectOrders' => 4,
        'coinsEarned' => 112,
        'zeroWaste' => true,
        'elapsedSeconds' => 95,
    ])->assertOk()->json();

    expect($first['rewardGranted'])->toBeTrue()
        ->and($first['rewardCoins'])->toBe(120)
        ->and($first['rewardGems'])->toBe(5)
        ->and($first['rank'])->toBe(1)
        ->and(DailyChallengeRun::count())->toBe(1);

    $second = $this->postJson('/api/v1/challenge/submit', [
        'score' => 1620,
        'pizzasServed' => 4,
        'perfectOrders' => 4,
        'coinsEarned' => 120,
        'zeroWaste' => true,
        'elapsedSeconds' => 82,
    ])->assertOk()->json();

    expect($second['rewardGranted'])->toBeFalse()
        ->and($second['rewardCoins'])->toBe(0)
        ->and($second['leaderboard'][0]['score'])->toBe(1620);
});

it('persists independent ambient volume setting alongside music and sfx', function (): void {
    $this->postJson('/api/v1/settings', [
        'bgmVolume' => 0.65,
        'sfxVolume' => 0.80,
        'ambientVolume' => 0.72,
        'bgmMuted' => false,
        'sfxMuted' => false,
        'textSpeed' => 1.0,
        'hapticsEnabled' => true,
        'screenShakeEnabled' => true,
    ])->assertOk()
        ->assertJsonPath('settings.ambientVolume', 0.72);
});
