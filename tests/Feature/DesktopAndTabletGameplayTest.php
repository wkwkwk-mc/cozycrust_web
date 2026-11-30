<?php

use Database\Seeders\GameDataSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

function desktopHeaders(string $token): array
{
    return [
        'User-Agent' => 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/128.0.0.0 Safari/537.36',
        'X-Cozy-Device-Token' => $token,
    ];
}

it('plays a complete day 1 loop from profile setup to end of day and persists normalized tables', function (): void {
    $this->seed(GameDataSeeder::class);
    $headers = desktopHeaders('device-loop-1');

    // 1. Bootstrap returns catalogs, 3 slots, and default active slot 1
    $boot = $this->withHeaders($headers)
        ->getJson('/api/v1/bootstrap')
        ->assertStatus(200)
        ->json();

    expect($boot['profile']['activeSlotId'])->toBe(1)
        ->and($boot['slots'])->toHaveCount(3)
        ->and($boot['state']['coins'])->toBe(55)
        ->and($boot['catalogs']['chapters'])->toHaveCount(45);

    // 2. Profile setup + ensure started
    $setup = $this->withHeaders($headers)
        ->postJson('/api/v1/profile/setup', [
            'playerName' => 'Bella',
            'pizzeriaName' => 'Maple Hearth',
        ])
        ->assertStatus(200)
        ->json();

    expect($setup['state']['profileSetupDone'])->toBeTrue()
        ->and($setup['state']['displayPlayerName'])->toBe('Bella')
        ->and($setup['state']['displayPizzeriaName'])->toBe('Maple Hearth');

    // 3. Start Day 1
    $dayStart = $this->withHeaders($headers)
        ->postJson('/api/v1/day/start')
        ->assertStatus(200)
        ->json();

    expect($dayStart['dayData']['day'])->toBe(1)
        ->and($dayStart['dayData']['storyBeat']['id'])->toBe('ch1_day1_open')
        ->and(count($dayStart['dayData']['orders']))->toBeGreaterThanOrEqual(3);

    // 4. Record story choice & complete beat
    $choice = $this->withHeaders($headers)
        ->postJson('/api/v1/story/choice', [
            'chapterNumber' => 1,
            'choicePoints' => 30,
            'beatId' => 'ch1_day1_open',
            'characterId' => 'nonno_bruno',
            'affinityDelta' => 4,
        ])
        ->assertStatus(200)
        ->json();

    expect($choice['state']['chapterChoicePoints']['1'])->toBe(30)
        ->and($choice['state']['characterAffinity']['nonno_bruno'])->toBe(14);

    $this->withHeaders($headers)
        ->postJson('/api/v1/story/beat-complete', ['beatId' => 'ch1_day1_open'])
        ->assertStatus(200);

    // 5. Complete Day 1 featured order with perfect coat/bake/cut
    $evenCoat = [];
    for ($ringIdx = 0; $ringIdx < 3; $ringIdx++) {
        $r = [0.27, 0.53, 0.73][$ringIdx];
        $cnt = [7, 13, 18][$ringIdx];
        for ($k = 0; $k < $cnt; $k++) {
            $a = $k * (2 * M_PI / $cnt);
            $evenCoat[] = ['dx' => round(cos($a) * $r, 3), 'dy' => round(sin($a) * $r, 3)];
        }
    }
    $evenCoat[] = ['dx' => 0.0, 'dy' => 0.0];

    $firstOrder = $dayStart['dayData']['orders'][0];
    $orderRes = $this->withHeaders($headers)
        ->postJson('/api/v1/order/complete', [
            'order' => $firstOrder,
            'builtPizzas' => [[
                'dough' => $firstOrder['pizzas'][0]['dough'] ?? 'classic',
                'sauce' => $firstOrder['pizzas'][0]['sauce'] ?? 'tomato',
                'sauceStrokes' => $evenCoat,
                'cheeseStrokes' => ($firstOrder['pizzas'][0]['wantCheese'] ?? true) ? $evenCoat : [],
                'toppings' => [],
                'bakeProgress' => 0.72,
                'sliceCount' => $firstOrder['pizzas'][0]['targetSlices'] ?? 6,
            ]],
            'patienceRemainingRatio' => 0.90,
            'ingredientSpend' => 4,
            'isDelivery' => false,
            'weatherTipBonus' => 0.0,
        ])
        ->assertStatus(200)
        ->json();

    expect($orderRes['grade']['outcome'])->toBe('perfect')
        ->and($orderRes['state']['totalOrdersServed'])->toBe(1)
        ->and($orderRes['state']['currentPerfectStreak'])->toBe(1);

    // 6. Claim daily quest & finish day
    $this->withHeaders($headers)
        ->postJson('/api/v1/quest/claim', [
            'questId' => 'dq_1_serve',
            'rewardCoins' => 19,
            'rewardGems' => 1,
        ])
        ->assertStatus(200)
        ->assertJsonPath('state.gems', 4);

    $eod = $this->withHeaders($headers)
        ->postJson('/api/v1/day/complete', [
            'summary' => [
                'day' => 1,
                'ordersServed' => 1,
                'perfectOrders' => 1,
                'salesCoins' => $orderRes['boostedCoins'],
                'tipCoins' => $orderRes['grade']['tipEarned'],
                'ingredientCost' => $orderRes['discountedSpend'],
                'rentCost' => 22,
                'xpGained' => $orderRes['xpGain'],
                'tossedPizzas' => 0,
                'reviews' => [],
            ],
        ])
        ->assertStatus(200)
        ->json();

    expect($eod['state']['currentDay'])->toBe(2)
        ->and($eod['state']['bestZeroWasteStreak'])->toBe(1);
});

it('supports shop decor, upgrades, save slots, settings, and transfer code sync', function (): void {
    $this->seed(GameDataSeeder::class);
    $headers = desktopHeaders('device-shop-1');

    // Grant starting coins via quest claims so we can purchase decor & upgrades
    $this->withHeaders($headers)->postJson('/api/v1/quest/claim', [
        'questId' => 'test_grant_1',
        'rewardCoins' => 500,
        'rewardGems' => 2,
    ])->assertStatus(200);
    $this->withHeaders($headers)->postJson('/api/v1/quest/claim', [
        'questId' => 'test_grant_2',
        'rewardCoins' => 400,
        'rewardGems' => 0,
    ])->assertStatus(200);

    // Buy + equip wallpaper
    $buyDecor = $this->withHeaders($headers)
        ->postJson('/api/v1/shop/decor/buy', ['decorId' => 'wall_sage'])
        ->assertStatus(200)
        ->json();

    expect($buyDecor['state']['ownedDecorIds'])->toContain('wall_sage')
        ->and($buyDecor['state']['equippedDecor']['wallpaper'])->toBe('wall_sage');

    // Buy equipment upgrade
    $buyUpg = $this->withHeaders($headers)
        ->postJson('/api/v1/shop/upgrade/buy', ['upgradeId' => 'turbo_oven'])
        ->assertStatus(200)
        ->json();

    expect($buyUpg['state']['upgradeTiers']['turbo_oven'])->toBe(1)
        ->and($buyUpg['state']['perks']['ovenSpeedMultiplier'])->toBeGreaterThan(1.0);

    // Update settings
    $this->withHeaders($headers)
        ->postJson('/api/v1/settings', [
            'bgmVolume' => 0.35,
            'sfxVolume' => 0.85,
            'bgmMuted' => false,
            'sfxMuted' => false,
            'textSpeed' => 1.5,
            'hapticsEnabled' => false,
            'screenShakeEnabled' => true,
        ])
        ->assertStatus(200)
        ->assertJsonPath('settings.textSpeed', 1.5);

    // Switch slot 2, then load original profile via transfer code from another device
    $boot = $this->withHeaders($headers)->getJson('/api/v1/bootstrap')->json();
    $code = $boot['profile']['transferCode'];

    $this->withHeaders($headers)
        ->postJson('/api/v1/slots/switch', ['slotNumber' => 2])
        ->assertStatus(200)
        ->assertJsonPath('profile.activeSlotId', 2);

    $transferRes = $this->withHeaders(desktopHeaders('device-brand-new-999'))
        ->postJson('/api/v1/account/transfer', ['transferCode' => $code])
        ->assertStatus(200)
        ->json();

    expect($transferRes['profile']['transferCode'])->toBe($code)
        ->and($transferRes['profile']['activeSlotId'])->toBe(2);
});
