<?php

namespace App\Services;

use App\Models\PlayerProfile;
use App\Models\SaveSlot;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class SaveSlotService
{
    public const int SLOT_COUNT = 3;

    public function __construct(
        private readonly GameCatalogService $catalog,
        private readonly EffectiveShopPerksService $perksService,
        private readonly StoryProgressionService $storyService,
    ) {}

    public function resolveOrCreateProfile(?string $deviceToken, ?User $user = null): PlayerProfile
    {
        $profile = null;
        if ($user !== null) {
            $profile = PlayerProfile::with('user.account')->where('user_id', $user->id)->first();
        } elseif ($deviceToken !== null && $deviceToken !== '') {
            $profile = PlayerProfile::with('user.account')
                ->where('device_token', $deviceToken)
                ->whereNull('user_id')
                ->first();
        }

        if ($profile === null) {
            $profile = PlayerProfile::create([
                'device_token' => $this->generateUniqueDeviceToken(),
                'user_id' => $user?->id,
                'active_slot_number' => 1,
                'transfer_code' => null,
                'settings_json' => PlayerProfile::defaultSettings(),
                'last_seen_at' => now(),
            ]);
            $this->ensureSlotsExist($profile);
            $profile->loadMissing('user.account');
        } elseif ($profile->last_seen_at === null || $profile->last_seen_at->lt(now()->subMinutes(5))) {
            $profile->forceFill(['last_seen_at' => now()])->saveQuietly();
        }

        return $profile;
    }

    private function generateUniqueDeviceToken(): string
    {
        do {
            $token = Str::random(40);
        } while (PlayerProfile::where('device_token', $token)->exists());

        return $token;
    }

    public function ensureSlotsExist(PlayerProfile $profile): void
    {
        $existing = SaveSlot::where('player_profile_id', $profile->id)
            ->pluck('slot_number')
            ->all();
        for ($i = 1; $i <= self::SLOT_COUNT; $i++) {
            if (! in_array($i, $existing, true)) {
                $slot = $this->createDefaultSlot($profile, $i);
                $this->syncNormalizedTables($slot, 'slot_init', "Slot {$i}");
            }
        }
    }

    public function createDefaultSlot(PlayerProfile $profile, int $slotNumber): SaveSlot
    {
        return SaveSlot::create([
            'player_profile_id' => $profile->id,
            'slot_number' => $slotNumber,
            'is_empty' => true,
            'has_started' => false,
            'player_name' => '',
            'pizzeria_name' => '',
            'profile_setup_done' => false,
            'current_day' => 1,
            'story_day_offset' => 0,
            'current_chapter' => 1,
            'coins' => 55,
            'gems' => 3,
            'chef_level' => 1,
            'chef_xp' => 0,
            'total_pizzas_served' => 0,
            'total_orders_served' => 0,
            'current_perfect_streak' => 0,
            'best_perfect_streak' => 0,
            'lifetime_coins_earned' => 0,
            'zero_waste_days_streak' => 0,
            'best_zero_waste_streak' => 0,
            'fever_pies_served' => 0,
            'fast_rush_orders' => 0,
            'state_json' => SaveSlot::defaultStateJson(),
        ]);
    }

    public function activeSlot(PlayerProfile $profile): SaveSlot
    {
        $slotNum = max(1, min(self::SLOT_COUNT, (int) $profile->active_slot_number));
        $slot = SaveSlot::where('player_profile_id', $profile->id)
            ->where('slot_number', $slotNum)
            ->first();

        if ($slot === null) {
            $this->ensureSlotsExist($profile);
            $slot = SaveSlot::where('player_profile_id', $profile->id)
                ->where('slot_number', $slotNum)
                ->firstOrFail();
        }

        return $slot;
    }

    public function resetSlot(SaveSlot $slot, bool $markStarted = false): SaveSlot
    {
        $slot->update([
            'is_empty' => ! $markStarted,
            'has_started' => $markStarted,
            'player_name' => '',
            'pizzeria_name' => '',
            'profile_setup_done' => false,
            'current_day' => 1,
            'story_day_offset' => 0,
            'current_chapter' => 1,
            'coins' => 55,
            'gems' => 3,
            'chef_level' => 1,
            'chef_xp' => 0,
            'total_pizzas_served' => 0,
            'total_orders_served' => 0,
            'current_perfect_streak' => 0,
            'best_perfect_streak' => 0,
            'lifetime_coins_earned' => 0,
            'zero_waste_days_streak' => 0,
            'best_zero_waste_streak' => 0,
            'fever_pies_served' => 0,
            'fast_rush_orders' => 0,
            'state_json' => SaveSlot::defaultStateJson(),
        ]);
        $slot->ledgers()->delete();
        $slot->affinities()->delete();
        $slot->decor()->delete();
        $slot->kitchenSkins()->delete();
        $slot->exteriorSkins()->delete();
        $slot->gardenPlots()->delete();
        $slot->upgrades()->delete();
        $slot->staff()->delete();
        $slot->achievements()->delete();
        $this->syncNormalizedTables($slot, $markStarted ? 'new_game' : 'delete_slot', "Slot {$slot->slot_number}");

        return $slot->fresh() ?? $slot;
    }

    public function normalizeStoryProgression(SaveSlot $slot): SaveSlot
    {
        $changed = false;

        $level = max(1, min(99, (int) $slot->chef_level));
        $xp = max(0, (int) $slot->chef_xp);
        while ($level < 99 && $xp >= GameCatalogService::xpNeededForLevel($level)) {
            $xp -= GameCatalogService::xpNeededForLevel($level);
            $level++;
        }
        if ($level !== (int) $slot->chef_level || $xp !== (int) $slot->chef_xp) {
            $slot->chef_level = $level;
            $slot->chef_xp = $xp;
            $changed = true;
        }

        $chapters = $this->catalog->chapters();
        $state = $slot->state_json ?? SaveSlot::defaultStateJson();
        $completed = $state['completedChapters'] ?? [];

        if ($chapters->isNotEmpty()) {
            $storyDay = (int) $slot->current_day - (int) $slot->story_day_offset;
            $completedSet = array_flip($completed);
            $firstUncompleted = null;
            foreach ($chapters as $ch) {
                if (! isset($completedSet[(int) $ch->chapter_number])) {
                    $firstUncompleted = $ch;
                    break;
                }
            }

            if ($firstUncompleted !== null) {
                if ($storyDay < $firstUncompleted->start_day || $storyDay > $firstUncompleted->end_day) {
                    $slot->story_day_offset = (int) $slot->current_day - (int) $firstUncompleted->start_day;
                    $slot->current_chapter = (int) $firstUncompleted->chapter_number;
                    $changed = true;
                } else {
                    $expectedCh = $this->catalog->chapterForDay($storyDay)?->chapter_number ?? 1;
                    if ((int) $slot->current_chapter !== (int) $expectedCh) {
                        $slot->current_chapter = (int) $expectedCh;
                        $changed = true;
                    }
                }
            }
        }

        $ing = $state['unlockedIngredients'] ?? ['pepperoni', 'mushroom', 'basil'];
        $ingSet = array_flip($ing);
        $completedSet = array_flip($completed);
        foreach ($this->catalog->ingredients() as $item) {
            if (
                ! isset($ingSet[$item->id])
                && ($slot->chef_level >= $item->unlock_level
                    || $slot->current_chapter >= $item->unlock_chapter
                    || isset($completedSet[$item->unlock_chapter - 1]))
            ) {
                $ing[] = $item->id;
                $ingSet[$item->id] = true;
                $changed = true;
            }
        }

        $rec = $state['unlockedRecipes'] ?? ['classic_cheese', 'pepperoni_classic', 'margherita'];
        $recSet = array_flip($rec);
        foreach ($this->catalog->recipes() as $recipe) {
            if (isset($recSet[$recipe->id])) {
                continue;
            }
            $hasAll = true;
            foreach (($recipe->toppings_json ?? []) as $t) {
                if (! isset($ingSet[$t['toppingId'] ?? ''])) {
                    $hasAll = false;
                    break;
                }
            }
            if ($hasAll && ($slot->chef_level >= $recipe->unlock_level || $slot->current_chapter >= $recipe->unlock_chapter)) {
                $rec[] = $recipe->id;
                $recSet[$recipe->id] = true;
                $changed = true;
            }
        }

        if ($changed) {
            $state['unlockedIngredients'] = array_values(array_unique($ing));
            $state['unlockedRecipes'] = array_values(array_unique($rec));
            $slot->state_json = $state;
            $slot->save();
            $this->syncNormalizedTables($slot, 'story_sync', "ch{$slot->current_chapter}:lv{$slot->chef_level}");
        }

        return $slot;
    }

    /**
     * @param  list<array<string, mixed>>  $unlockQueue
     */
    public function evaluateLoyaltyMilestones(SaveSlot $slot, string $characterId, array &$unlockQueue): void
    {
        $char = $this->catalog->characterById($characterId);
        if ($char === null || $char->id !== $characterId || $char->keepsake_id === null) {
            return;
        }
        $state = $slot->state_json ?? SaveSlot::defaultStateJson();
        $aff = (int) (($state['characterAffinity'] ?? [])[$characterId] ?? 0);
        $keeps = $state['unlockedKeepsakes'] ?? [];
        $sigs = $state['unlockedSignatures'] ?? [];
        $bonusGems = 0;

        if ($aff >= GameCatalogService::KEEPSAKE_AFFINITY_GOAL && ! in_array($char->keepsake_id, $keeps, true)) {
            $keeps[] = $char->keepsake_id;
            $bonusGems += 1;
            $unlockQueue[] = [
                'category' => 'Friendship Gift',
                'title' => $char->keepsake_title,
                'subtitle' => $this->storyService->personalizeText((string) $char->keepsake_description, $slot)." ({$char->keepsake_perk_label} permanently!)",
                'assetPath' => 'assets/images/ui/icon_keepsake.webp',
                'bonusCoins' => 0,
                'bonusGems' => 1,
            ];
        }

        if ($aff >= GameCatalogService::SIGNATURE_AFFINITY_GOAL && $char->signature_id !== null && ! in_array($char->signature_id, $sigs, true)) {
            $sigs[] = $char->signature_id;
            $bonusGems += 2;
            $unlockQueue[] = [
                'category' => 'Special Order Unlocked',
                'title' => $char->signature_name,
                'subtitle' => 'Best-friend special order unlocked in your Maple Street rotation!',
                'assetPath' => "assets/images/characters/{$characterId}_happy.webp",
                'bonusCoins' => 0,
                'bonusGems' => 2,
            ];
        }

        if ($bonusGems > 0) {
            $state['unlockedKeepsakes'] = array_values(array_unique($keeps));
            $state['unlockedSignatures'] = array_values(array_unique($sigs));
            $slot->gems += $bonusGems;
            $slot->state_json = $state;
        }
    }

    /**
     * @param  list<array<string, mixed>>  $unlockQueue
     * @param  list<array<string, mixed>>  $tutorialQueue
     */
    public function evaluateIngredientAndRecipeUnlocks(SaveSlot $slot, array &$unlockQueue, array &$tutorialQueue): void
    {
        $state = $slot->state_json ?? SaveSlot::defaultStateJson();
        $completedSet = array_flip($state['completedChapters'] ?? []);
        $seen = array_flip($state['seenTutorials'] ?? []);
        $ing = $state['unlockedIngredients'] ?? ['pepperoni', 'mushroom', 'basil'];
        $ingSet = array_flip($ing);

        foreach ($this->catalog->ingredients() as $item) {
            if (
                ! isset($ingSet[$item->id])
                && ($slot->chef_level >= $item->unlock_level
                    || $slot->current_chapter >= $item->unlock_chapter
                    || isset($completedSet[$item->unlock_chapter - 1]))
            ) {
                $ing[] = $item->id;
                $ingSet[$item->id] = true;
                $unlockQueue[] = [
                    'category' => 'New Topping',
                    'title' => $item->name,
                    'subtitle' => $item->description,
                    'assetPath' => $item->asset_path,
                    'bonusCoins' => 0,
                    'bonusGems' => 0,
                ];
                $tipId = "tut_ing_{$item->id}";
                if (! isset($seen[$tipId])) {
                    $tutorialQueue[] = [
                        'id' => $tipId,
                        'badge' => 'Topping Guide',
                        'title' => "How to Use {$item->name}",
                        'body' => $item->description,
                        'tipLine' => "Use {$item->standard_portion} pieces for each pizza that calls for {$item->name}. A portion costs {$item->cost_per_portion} coins.",
                        'assetPath' => $item->asset_path,
                    ];
                }
            }
        }

        $rec = $state['unlockedRecipes'] ?? ['classic_cheese', 'pepperoni_classic', 'margherita'];
        $recSet = array_flip($rec);
        foreach ($this->catalog->recipes() as $recipe) {
            if (isset($recSet[$recipe->id])) {
                continue;
            }
            $hasAll = true;
            foreach (($recipe->toppings_json ?? []) as $t) {
                if (! isset($ingSet[$t['toppingId'] ?? ''])) {
                    $hasAll = false;
                    break;
                }
            }
            if ($hasAll && ($slot->chef_level >= $recipe->unlock_level || $slot->current_chapter >= $recipe->unlock_chapter)) {
                $rec[] = $recipe->id;
                $recSet[$recipe->id] = true;
                $unlockQueue[] = [
                    'category' => 'New Recipe',
                    'title' => $recipe->name,
                    'subtitle' => $recipe->description,
                    'assetPath' => "assets/images/ui/recipe_{$recipe->id}.webp",
                    'bonusCoins' => 0,
                    'bonusGems' => 0,
                ];
                $tipId = "tut_rec_{$recipe->id}";
                if (! isset($seen[$tipId])) {
                    $toppings = $recipe->toppings_json ?? [];
                    $sauceLbl = match ($recipe->sauce) {
                        'pesto' => 'Basil Pesto',
                        'whiteGarlic' => 'Garlic Cream',
                        'none' => 'No Sauce',
                        default => 'Tomato Sauce',
                    };
                    $doughLbl = $recipe->dough === 'wheat' ? 'Wheat Dough' : 'Classic Dough';
                    $toppingsText = $toppings === []
                        ? "No toppings needed (just {$sauceLbl} + Cheese)."
                        : 'Exact amounts: '.implode(', ', array_map(function (array $t): string {
                            $name = $this->catalog->ingredientById($t['toppingId'])?->name ?? str_replace('_', ' ', $t['toppingId']);
                            $zone = match ($t['zone'] ?? 'full') {
                                'leftHalf' => ' (Left Half)',
                                'rightHalf' => ' (Right Half)',
                                'topLeft' => ' (Top Left)',
                                'topRight' => ' (Top Right)',
                                'bottomLeft' => ' (Bottom Left)',
                                'bottomRight' => ' (Bottom Right)',
                                default => '',
                            };

                            return "{$name} x".($t['targetCount'] ?? 6).$zone;
                        }, $toppings)).'.';

                    $tutorialQueue[] = [
                        'id' => $tipId,
                        'badge' => 'Recipe Guide',
                        'title' => $recipe->name,
                        'body' => trim($recipe->description.' '.$toppingsText),
                        'tipLine' => "{$doughLbl} + {$sauceLbl} (90%+) + ".($recipe->has_cheese ? 'Cheese (90%+)' : 'No Cheese')." | Cut: {$recipe->default_slices} slices.",
                        'assetPath' => "assets/images/ui/recipe_{$recipe->id}.webp",
                    ];
                }
            }
        }

        $state['unlockedIngredients'] = array_values(array_unique($ing));
        $state['unlockedRecipes'] = array_values(array_unique($rec));
        $slot->state_json = $state;
    }

    /**
     * @param  array<string, mixed>  $perks
     * @return array<string, int>
     */
    private function computeAllStats(SaveSlot $slot, array $perks): array
    {
        $state = $slot->state_json ?? SaveSlot::defaultStateJson();

        return [
            'totalPizzasServed' => (int) $slot->total_pizzas_served,
            'bestPerfectStreak' => (int) $slot->best_perfect_streak,
            'lifetimeCoinsEarned' => (int) $slot->lifetime_coins_earned,
            'currentDay' => max(0, (int) $slot->current_day - 1),
            'ownedDecorCount' => count($state['ownedDecorIds'] ?? SaveSlot::defaultOwnedDecor()),
            'hiredStaffCount' => count($state['hiredStaffLevels'] ?? []),
            'totalUpgradesBought' => array_sum(array_map('intval', array_diff_key($state['upgradeTiers'] ?? [], ['dining_annex' => true]))),
            'totalFriendsPoints' => array_sum(array_map('intval', $state['characterAffinity'] ?? [])),
            'completedChaptersCount' => count($state['completedChapters'] ?? []),
            'bestZeroWasteStreak' => (int) $slot->best_zero_waste_streak,
            'feverPiesServed' => (int) $slot->fever_pies_served,
            'fastRushOrders' => (int) $slot->fast_rush_orders,
            'unlockedKeepsakesCount' => count($state['unlockedKeepsakes'] ?? []),
            'unlockedToppingBuddiesCount' => count($state['unlockedToppingBuddies'] ?? []),
            'completedBundlesCount' => (int) ($perks['prestige']['completedPacksCount'] ?? 0),
            'shopPrestigeStars' => (int) ($perks['prestige']['stars'] ?? 1),
            'chefLevel' => (int) $slot->chef_level,
            'totalStaffLevels' => array_sum(array_map('intval', $state['hiredStaffLevels'] ?? [])),
            'totalOrdersServed' => (int) $slot->total_orders_served,
        ];
    }

    /**
     * @param  array<string, mixed>  $perks
     */
    public function statValue(SaveSlot $slot, array $perks, string $statKey): int
    {
        $stats = $this->computeAllStats($slot, $perks);

        return $stats[$statKey] ?? 0;
    }

    /**
     * @param  array<string, mixed>  $perks
     * @param  array<string, int>|null  $precomputedStats
     */
    public function claimableAchievementCount(SaveSlot $slot, array $perks, ?array $precomputedStats = null): int
    {
        $state = $slot->state_json ?? SaveSlot::defaultStateJson();
        $claimedMap = $state['claimedAchievementStages'] ?? [];
        $stats = $precomputedStats ?? $this->computeAllStats($slot, $perks);
        $count = 0;

        foreach ($this->catalog->achievements() as $ach) {
            $claimed = (int) ($claimedMap[$ach->id] ?? 0);
            $stages = $ach->stages_json ?? [];
            if ($claimed >= count($stages)) {
                continue;
            }
            $nextStage = $stages[$claimed];
            if (($stats[$ach->stat_key] ?? 0) >= (int) ($nextStage['targetValue'] ?? 0)) {
                $count++;
            }
        }

        return $count;
    }

    /**
     * @param  array<string, mixed>|null  $latestLedger
     */
    public function syncNormalizedTables(
        SaveSlot $slot,
        string $eventType,
        string $detail = '',
        ?array $latestLedger = null,
    ): void {
        $state = $slot->state_json ?? SaveSlot::defaultStateJson();
        $slot->is_empty = ! $slot->has_started
            && ! $slot->profile_setup_done
            && (int) $slot->current_day === 1
            && (int) $slot->total_orders_served === 0;

        $ev = strtolower($eventType);
        $isFullSync = $ev === ''
            || str_contains($ev, 'init')
            || str_contains($ev, 'reset')
            || str_contains($ev, 'new_game')
            || str_contains($ev, 'delete')
            || str_contains($ev, 'import')
            || str_contains($ev, 'migrate');

        $syncAffinities = $isFullSync || str_contains($ev, 'order') || str_contains($ev, 'story') || str_contains($ev, 'choice') || str_contains($ev, 'affinity');
        $syncDecor = $isFullSync || str_contains($ev, 'decor') || str_contains($ev, 'pack') || str_contains($ev, 'bundle') || str_contains($ev, 'shop');
        $syncKitchenSkins = $isFullSync || str_contains($ev, 'kitchen_skin') || str_contains($ev, 'shop');
        $syncExteriorSkins = $isFullSync || str_contains($ev, 'exterior_skin') || str_contains($ev, 'shop');
        $syncUpgrades = $isFullSync || str_contains($ev, 'upgrade');
        $syncStaff = $isFullSync || str_contains($ev, 'staff');
        $syncAchievements = $isFullSync || str_contains($ev, 'achiev') || str_contains($ev, 'medal');

        DB::transaction(function () use (
            $slot,
            $state,
            $eventType,
            $detail,
            $latestLedger,
            $syncAffinities,
            $syncDecor,
            $syncKitchenSkins,
            $syncExteriorSkins,
            $syncUpgrades,
            $syncStaff,
            $syncAchievements,
        ): void {
            $slot->save();

            if ($syncAffinities) {
                $this->diffSyncAffinities($slot, $state);
            }

            if ($syncDecor) {
                $this->diffSyncDecor($slot, $state);
            }

            if ($syncKitchenSkins) {
                $this->diffSyncKitchenSkins($slot, $state);
            }

            if ($syncExteriorSkins) {
                $this->diffSyncExteriorSkins($slot, $state);
            }

            if ($syncUpgrades) {
                $this->diffSyncUpgrades($slot, $state);
            }

            if ($syncStaff) {
                $this->diffSyncStaff($slot, $state);
            }

            if ($syncAchievements) {
                $this->diffSyncAchievements($slot, $state);
            }

            if ($latestLedger !== null) {
                DB::table('daily_ledgers')->updateOrInsert(
                    ['save_slot_id' => $slot->id, 'day' => (int) $latestLedger['day']],
                    [
                        'orders_served' => (int) ($latestLedger['ordersServed'] ?? 0),
                        'perfect_orders' => (int) ($latestLedger['perfectOrders'] ?? 0),
                        'sales_coins' => (int) ($latestLedger['salesCoins'] ?? 0),
                        'tip_coins' => (int) ($latestLedger['tipCoins'] ?? 0),
                        'ingredient_cost' => (int) ($latestLedger['ingredientCost'] ?? 0),
                        'rent_cost' => (int) ($latestLedger['rentCost'] ?? 0),
                        'xp_gained' => (int) ($latestLedger['xpGained'] ?? 0),
                        'tossed_pizzas' => (int) ($latestLedger['tossedPizzas'] ?? 0),
                        'reviews_json' => json_encode($latestLedger['reviews'] ?? [], JSON_THROW_ON_ERROR),
                    ]
                );
            }

            DB::table('event_logs')->insert([
                'save_slot_id' => $slot->id,
                'event_type' => substr($eventType, 0, 64),
                'detail' => substr("slot{$slot->slot_number}:{$detail}", 0, 255),
                'created_at' => now(),
            ]);
        });
    }

    /**
     * @param  array<string, mixed>  $state
     */
    private function diffSyncAffinities(SaveSlot $slot, array $state): void
    {
        $affinities = $state['characterAffinity'] ?? [];
        if ($affinities === []) {
            return;
        }

        $keepsakesSet = array_flip($state['unlockedKeepsakes'] ?? []);
        $sigsSet = array_flip($state['unlockedSignatures'] ?? []);
        $existing = DB::table('save_slot_character_affinities')
            ->where('save_slot_id', $slot->id)
            ->get()
            ->keyBy('character_id');

        $toInsert = [];
        foreach ($affinities as $charId => $pts) {
            $char = $this->catalog->characterById($charId);
            if ($char === null || $char->id !== $charId) {
                continue;
            }
            $points = (int) $pts;
            $keepsake = $char->keepsake_id !== null && isset($keepsakesSet[$char->keepsake_id]);
            $signature = $char->signature_id !== null && isset($sigsSet[$char->signature_id]);
            $row = $existing->get($charId);

            if ($row === null) {
                $toInsert[] = [
                    'save_slot_id' => $slot->id,
                    'character_id' => $charId,
                    'points' => $points,
                    'keepsake_unlocked' => $keepsake,
                    'signature_unlocked' => $signature,
                ];
            } elseif (
                (int) $row->points !== $points
                || (bool) $row->keepsake_unlocked !== $keepsake
                || (bool) $row->signature_unlocked !== $signature
            ) {
                DB::table('save_slot_character_affinities')
                    ->where('save_slot_id', $slot->id)
                    ->where('character_id', $charId)
                    ->update([
                        'points' => $points,
                        'keepsake_unlocked' => $keepsake,
                        'signature_unlocked' => $signature,
                    ]);
            }
        }

        if ($toInsert !== []) {
            DB::table('save_slot_character_affinities')->insert($toInsert);
        }
    }

    /**
     * @param  array<string, mixed>  $state
     */
    private function diffSyncDecor(SaveSlot $slot, array $state): void
    {
        $equippedById = [];
        foreach (($state['equippedDecor'] ?? []) as $slotName => $decorId) {
            $equippedById[$decorId] = $slotName;
        }

        $ownedIds = array_values(array_unique($state['ownedDecorIds'] ?? SaveSlot::defaultOwnedDecor()));
        $desired = [];
        foreach ($ownedIds as $did) {
            if ($this->catalog->decorById($did) === null) {
                continue;
            }
            $desired[$did] = $equippedById[$did] ?? null;
        }

        $existing = DB::table('save_slot_decor')
            ->where('save_slot_id', $slot->id)
            ->pluck('equipped_slot', 'decor_id')
            ->all();

        $toDelete = array_diff(array_keys($existing), array_keys($desired));
        if ($toDelete !== []) {
            DB::table('save_slot_decor')
                ->where('save_slot_id', $slot->id)
                ->whereIn('decor_id', $toDelete)
                ->delete();
        }

        $toInsert = [];
        foreach ($desired as $did => $equippedSlot) {
            if (! array_key_exists($did, $existing)) {
                $toInsert[] = [
                    'save_slot_id' => $slot->id,
                    'decor_id' => $did,
                    'equipped_slot' => $equippedSlot,
                ];
            } elseif ($existing[$did] !== $equippedSlot) {
                DB::table('save_slot_decor')
                    ->where('save_slot_id', $slot->id)
                    ->where('decor_id', $did)
                    ->update(['equipped_slot' => $equippedSlot]);
            }
        }

        if ($toInsert !== []) {
            DB::table('save_slot_decor')->insert($toInsert);
        }
    }

    /**
     * @param  array<string, mixed>  $state
     */
    private function diffSyncKitchenSkins(SaveSlot $slot, array $state): void
    {
        $equipped = array_merge(
            SaveSlot::defaultEquippedKitchenSkins(),
            $state['equippedKitchenSkins'] ?? [],
        );
        $equippedById = [];
        foreach ($equipped as $slotName => $skinId) {
            $equippedById[$skinId] = $slotName;
        }

        $ownedIds = array_values(array_unique(array_merge(
            SaveSlot::defaultOwnedKitchenSkins(),
            $state['ownedKitchenSkinIds'] ?? [],
        )));
        $desired = [];
        foreach ($ownedIds as $sid) {
            if ($this->catalog->kitchenSkinById($sid) === null) {
                continue;
            }
            $desired[$sid] = $equippedById[$sid] ?? null;
        }

        $existing = DB::table('save_slot_kitchen_skins')
            ->where('save_slot_id', $slot->id)
            ->pluck('equipped_slot', 'kitchen_skin_id')
            ->all();

        $toDelete = array_diff(array_keys($existing), array_keys($desired));
        if ($toDelete !== []) {
            DB::table('save_slot_kitchen_skins')
                ->where('save_slot_id', $slot->id)
                ->whereIn('kitchen_skin_id', $toDelete)
                ->delete();
        }

        $toInsert = [];
        foreach ($desired as $sid => $equippedSlot) {
            if (! array_key_exists($sid, $existing)) {
                $toInsert[] = [
                    'save_slot_id' => $slot->id,
                    'kitchen_skin_id' => $sid,
                    'equipped_slot' => $equippedSlot,
                ];
            } elseif ($existing[$sid] !== $equippedSlot) {
                DB::table('save_slot_kitchen_skins')
                    ->where('save_slot_id', $slot->id)
                    ->where('kitchen_skin_id', $sid)
                    ->update(['equipped_slot' => $equippedSlot]);
            }
        }

        if ($toInsert !== []) {
            DB::table('save_slot_kitchen_skins')->insert($toInsert);
        }
    }

    /**
     * @param  array<string, mixed>  $state
     */
    private function diffSyncExteriorSkins(SaveSlot $slot, array $state): void
    {
        $equipped = array_merge(
            SaveSlot::defaultEquippedExteriorSkins(),
            $state['equippedExteriorSkins'] ?? [],
        );
        $equippedById = [];
        foreach ($equipped as $slotName => $skinId) {
            $equippedById[$skinId] = $slotName;
        }

        $ownedIds = array_values(array_unique(array_merge(
            SaveSlot::defaultOwnedExteriorSkins(),
            $state['ownedExteriorSkinIds'] ?? [],
        )));
        $desired = [];
        foreach ($ownedIds as $sid) {
            if ($this->catalog->exteriorSkinById($sid) === null) {
                continue;
            }
            $desired[$sid] = $equippedById[$sid] ?? null;
        }

        $existing = DB::table('save_slot_exterior_skins')
            ->where('save_slot_id', $slot->id)
            ->pluck('equipped_slot', 'exterior_skin_id')
            ->all();

        $toDelete = array_diff(array_keys($existing), array_keys($desired));
        if ($toDelete !== []) {
            DB::table('save_slot_exterior_skins')
                ->where('save_slot_id', $slot->id)
                ->whereIn('exterior_skin_id', $toDelete)
                ->delete();
        }

        $toInsert = [];
        foreach ($desired as $sid => $equippedSlot) {
            if (! array_key_exists($sid, $existing)) {
                $toInsert[] = [
                    'save_slot_id' => $slot->id,
                    'exterior_skin_id' => $sid,
                    'equipped_slot' => $equippedSlot,
                ];
            } elseif ($existing[$sid] !== $equippedSlot) {
                DB::table('save_slot_exterior_skins')
                    ->where('save_slot_id', $slot->id)
                    ->where('exterior_skin_id', $sid)
                    ->update(['equipped_slot' => $equippedSlot]);
            }
        }

        if ($toInsert !== []) {
            DB::table('save_slot_exterior_skins')->insert($toInsert);
        }
    }

    /**
     * @return list<array<string, mixed>>
     */
    public function ensureGardenPlots(SaveSlot $slot): array
    {
        $existing = DB::table('save_slot_garden_plots')
            ->where('save_slot_id', $slot->id)
            ->orderBy('plot_index')
            ->get()
            ->keyBy('plot_index');

        $defaults = ['basil', 'tomato', 'garlic', 'jalapeno'];
        $toInsert = [];
        foreach ($defaults as $idx => $crop) {
            if (! $existing->has($idx)) {
                $toInsert[] = [
                    'save_slot_id' => $slot->id,
                    'plot_index' => $idx,
                    'crop_id' => $idx < 2 ? $crop : null,
                    'growth_stage' => $idx === 0 ? 3 : ($idx === 1 ? 1 : 0),
                    'last_watered_day' => 0,
                    'last_watered_at' => null,
                    'harvest_count' => 0,
                ];
            }
        }
        if ($toInsert !== []) {
            DB::table('save_slot_garden_plots')->insert($toInsert);
            $existing = DB::table('save_slot_garden_plots')
                ->where('save_slot_id', $slot->id)
                ->orderBy('plot_index')
                ->get()
                ->keyBy('plot_index');
        }

        $out = [];
        foreach ($existing as $row) {
            $out[] = [
                'plotIndex' => (int) $row->plot_index,
                'cropId' => $row->crop_id,
                'growthStage' => (int) $row->growth_stage,
                'lastWateredDay' => (int) $row->last_watered_day,
                'harvestCount' => (int) $row->harvest_count,
            ];
        }

        return $out;
    }

    /**
     * @param  array<string, mixed>  $state
     */
    private function diffSyncUpgrades(SaveSlot $slot, array $state): void
    {
        $tiers = $state['upgradeTiers'] ?? [];
        if ($tiers === []) {
            return;
        }

        $catalogUpgrades = $this->catalog->upgrades();
        $existing = DB::table('save_slot_upgrades')
            ->where('save_slot_id', $slot->id)
            ->pluck('tier', 'upgrade_id')
            ->all();

        $toInsert = [];
        foreach ($tiers as $upgId => $tier) {
            if ($catalogUpgrades->get($upgId) === null) {
                continue;
            }
            $tierInt = (int) $tier;
            if (! array_key_exists($upgId, $existing)) {
                $toInsert[] = [
                    'save_slot_id' => $slot->id,
                    'upgrade_id' => $upgId,
                    'tier' => $tierInt,
                ];
            } elseif ((int) $existing[$upgId] !== $tierInt) {
                DB::table('save_slot_upgrades')
                    ->where('save_slot_id', $slot->id)
                    ->where('upgrade_id', $upgId)
                    ->update(['tier' => $tierInt]);
            }
        }

        if ($toInsert !== []) {
            DB::table('save_slot_upgrades')->insert($toInsert);
        }
    }

    /**
     * @param  array<string, mixed>  $state
     */
    private function diffSyncStaff(SaveSlot $slot, array $state): void
    {
        $levels = $state['hiredStaffLevels'] ?? [];
        if ($levels === []) {
            return;
        }

        $catalogStaff = $this->catalog->staffMembers();
        $activeStaffSet = array_flip($state['activeStaffIds'] ?? []);
        $existing = DB::table('save_slot_staff')
            ->where('save_slot_id', $slot->id)
            ->get()
            ->keyBy('staff_id');

        $toInsert = [];
        foreach ($levels as $staffId => $lv) {
            if ($catalogStaff->get($staffId) === null) {
                continue;
            }
            $levelInt = (int) $lv;
            $onShift = isset($activeStaffSet[$staffId]);
            $row = $existing->get($staffId);

            if ($row === null) {
                $toInsert[] = [
                    'save_slot_id' => $slot->id,
                    'staff_id' => $staffId,
                    'level' => $levelInt,
                    'on_shift' => $onShift,
                ];
            } elseif ((int) $row->level !== $levelInt || (bool) $row->on_shift !== $onShift) {
                DB::table('save_slot_staff')
                    ->where('save_slot_id', $slot->id)
                    ->where('staff_id', $staffId)
                    ->update([
                        'level' => $levelInt,
                        'on_shift' => $onShift,
                    ]);
            }
        }

        if ($toInsert !== []) {
            DB::table('save_slot_staff')->insert($toInsert);
        }
    }

    /**
     * @param  array<string, mixed>  $state
     */
    private function diffSyncAchievements(SaveSlot $slot, array $state): void
    {
        $claimed = $state['claimedAchievementStages'] ?? [];
        if ($claimed === []) {
            return;
        }

        $catalogAch = $this->catalog->achievements();
        $existing = DB::table('save_slot_achievements')
            ->where('save_slot_id', $slot->id)
            ->pluck('claimed_stage', 'achievement_id')
            ->all();

        $toInsert = [];
        foreach ($claimed as $achId => $stage) {
            if ($catalogAch->get($achId) === null) {
                continue;
            }
            $stageInt = (int) $stage;
            if (! array_key_exists($achId, $existing)) {
                $toInsert[] = [
                    'save_slot_id' => $slot->id,
                    'achievement_id' => $achId,
                    'claimed_stage' => $stageInt,
                ];
            } elseif ((int) $existing[$achId] !== $stageInt) {
                DB::table('save_slot_achievements')
                    ->where('save_slot_id', $slot->id)
                    ->where('achievement_id', $achId)
                    ->update(['claimed_stage' => $stageInt]);
            }
        }

        if ($toInsert !== []) {
            DB::table('save_slot_achievements')->insert($toInsert);
        }
    }

    /**
     * @return array<string, mixed>
     */
    public function slotToClientState(SaveSlot $slot): array
    {
        $state = $slot->state_json ?? SaveSlot::defaultStateJson();
        $perks = $this->perksService->fromSlot($slot);
        $stats = $this->computeAllStats($slot, $perks);
        $storyDay = (int) $slot->current_day - (int) $slot->story_day_offset;
        $currentChapter = (int) $slot->current_chapter;
        $completedSet = array_flip($state['completedChapters'] ?? []);
        $choicePtsMap = $state['chapterChoicePoints'] ?? [];
        $orderPtsMap = $state['chapterStoryOrderPoints'] ?? [];
        $perfectPiesMap = $state['chapterPerfectPies'] ?? [];

        $chapterMastery = [];
        foreach ($this->catalog->chapters() as $ch) {
            $chNum = (int) $ch->chapter_number;
            $key = (string) $chNum;
            $craftGoal = $this->storyService->chapterCraftGoal($chNum);

            if (isset($completedSet[$chNum])) {
                $chapterMastery[$key] = [
                    'pct' => 100,
                    'choiceScore' => (int) ($choicePtsMap[$key] ?? 30),
                    'orderScore' => (int) ($orderPtsMap[$key] ?? 35),
                    'perfectPies' => max($craftGoal, (int) ($perfectPiesMap[$key] ?? $craftGoal)),
                    'craftGoal' => $craftGoal,
                    'inRetryShift' => false,
                    'failedChoiceBeatId' => null,
                    'failedOrderBeatId' => null,
                ];
            } elseif ($chNum > $currentChapter) {
                $chapterMastery[$key] = [
                    'pct' => 0,
                    'choiceScore' => 0,
                    'orderScore' => 0,
                    'perfectPies' => 0,
                    'craftGoal' => $craftGoal,
                    'inRetryShift' => false,
                    'failedChoiceBeatId' => null,
                    'failedOrderBeatId' => null,
                ];
            } else {
                $chapterMastery[$key] = [
                    'pct' => $this->storyService->chapterMasteryPct($slot, $chNum),
                    'choiceScore' => $this->storyService->chapterChoiceScoreOf($slot, $chNum),
                    'orderScore' => $this->storyService->chapterStoryOrderScoreOf($slot, $chNum),
                    'perfectPies' => $this->storyService->chapterPerfectPiesOf($slot, $chNum),
                    'craftGoal' => $craftGoal,
                    'inRetryShift' => $this->storyService->isChapterInRetryShift($ch, $slot),
                    'failedChoiceBeatId' => $this->storyService->failedChoiceBeatForChapter($ch, $slot)?->id,
                    'failedOrderBeatId' => $this->storyService->failedOrderBeatForChapter($ch, $slot)?->id,
                ];
            }
        }

        return [
            'slotNumber' => (int) $slot->slot_number,
            'isEmpty' => (bool) $slot->is_empty,
            'hasStarted' => (bool) $slot->has_started,
            'playerName' => (string) $slot->player_name,
            'pizzeriaName' => (string) $slot->pizzeria_name,
            'displayPlayerName' => $this->storyService->displayPlayerName($slot),
            'displayPizzeriaName' => $this->storyService->displayPizzeriaName($slot),
            'profileSetupDone' => (bool) $slot->profile_setup_done,
            'currentDay' => (int) $slot->current_day,
            'storyDayOffset' => (int) $slot->story_day_offset,
            'storyDay' => $storyDay,
            'currentChapter' => $currentChapter,
            'coins' => (int) $slot->coins,
            'gems' => (int) $slot->gems,
            'chefLevel' => (int) $slot->chef_level,
            'chefXp' => (int) $slot->chef_xp,
            'xpNeeded' => GameCatalogService::xpNeededForLevel((int) $slot->chef_level),
            'totalPizzasServed' => (int) $slot->total_pizzas_served,
            'totalOrdersServed' => (int) $slot->total_orders_served,
            'currentPerfectStreak' => (int) $slot->current_perfect_streak,
            'bestPerfectStreak' => (int) $slot->best_perfect_streak,
            'isComboFever' => (int) $slot->current_perfect_streak >= 3,
            'lifetimeCoinsEarned' => (int) $slot->lifetime_coins_earned,
            'zeroWasteDaysStreak' => (int) $slot->zero_waste_days_streak,
            'bestZeroWasteStreak' => (int) $slot->best_zero_waste_streak,
            'feverPiesServed' => (int) $slot->fever_pies_served,
            'fastRushOrders' => (int) $slot->fast_rush_orders,
            'completedStoryBeats' => $state['completedStoryBeats'] ?? [],
            'attemptedStoryOrders' => $state['attemptedStoryOrders'] ?? [],
            'perfectStoryOrders' => $state['perfectStoryOrders'] ?? [],
            'beatChoiceScores' => $state['beatChoiceScores'] ?? [],
            'chapterRetryUnlocked' => $state['chapterRetryUnlocked'] ?? [],
            'completedChapters' => $state['completedChapters'] ?? [],
            'chapterChoicePoints' => $choicePtsMap,
            'chapterStoryOrderPoints' => $orderPtsMap,
            'chapterPerfectPies' => $perfectPiesMap,
            'unlockedIngredients' => $state['unlockedIngredients'] ?? ['pepperoni', 'mushroom', 'basil'],
            'unlockedRecipes' => $state['unlockedRecipes'] ?? ['classic_cheese', 'pepperoni_classic', 'margherita'],
            'ownedDecorIds' => $state['ownedDecorIds'] ?? SaveSlot::defaultOwnedDecor(),
            'saveGeneration' => $state['saveGeneration'] ?? (string) $slot->id,
            'pantryUnits' => (int) ($state['pantryUnits'] ?? 100),
            'serviceGuests' => $state['serviceGuests'] ?? [],
            'restockSpend' => (int) ($state['restockSpend'] ?? 0),
            'decorPositions' => $state['decorPositions'] ?? [],
            'equippedDecor' => $state['equippedDecor'] ?? SaveSlot::defaultEquippedDecor(),
            'ownedKitchenSkinIds' => array_values(array_unique(array_merge(
                SaveSlot::defaultOwnedKitchenSkins(),
                $state['ownedKitchenSkinIds'] ?? [],
            ))),
            'equippedKitchenSkins' => array_merge(
                SaveSlot::defaultEquippedKitchenSkins(),
                $state['equippedKitchenSkins'] ?? [],
            ),
            'ownedExteriorSkinIds' => array_values(array_unique(array_merge(
                SaveSlot::defaultOwnedExteriorSkins(),
                $state['ownedExteriorSkinIds'] ?? [],
            ))),
            'equippedExteriorSkins' => array_merge(
                SaveSlot::defaultEquippedExteriorSkins(),
                $state['equippedExteriorSkins'] ?? [],
            ),
            'gardenPlots' => $this->ensureGardenPlots($slot),
            'viralBuzzDay' => (int) ($state['viralBuzzDay'] ?? 0),
            'upgradeTiers' => array_merge($state['upgradeTiers'] ?? SaveSlot::defaultUpgradeTiers(), ['dining_annex' => 1]),
            'hiredStaffLevels' => $state['hiredStaffLevels'] ?? [],
            'activeStaffIds' => $state['activeStaffIds'] ?? [],
            'seenTutorials' => $state['seenTutorials'] ?? [],
            'claimedAchievementStages' => $state['claimedAchievementStages'] ?? [],
            'claimedDailyQuests' => $state['claimedDailyQuests'] ?? [],
            'characterAffinity' => $state['characterAffinity'] ?? ['nonno_bruno' => 10],
            'unlockedKeepsakes' => $state['unlockedKeepsakes'] ?? [],
            'unlockedSignatures' => $state['unlockedSignatures'] ?? [],
            'unlockedToppingBuddies' => $state['unlockedToppingBuddies'] ?? [],
            'recentDays' => $state['recentDays'] ?? [],
            'perks' => $perks,
            'claimableAchievementCount' => $this->claimableAchievementCount($slot, $perks, $stats),
            'chapterMastery' => $chapterMastery,
            'stats' => $stats,
        ];
    }

    /**
     * @return list<array<string, mixed>>
     */
    public function listSlotSummaries(PlayerProfile $profile): array
    {
        $slots = $profile->saveSlots()->get();
        if ($slots->count() < self::SLOT_COUNT) {
            $this->ensureSlotsExist($profile);
            $slots = $profile->saveSlots()->get();
        }

        $out = [];
        foreach ($slots as $slot) {
            $empty = ! $slot->has_started && ! $slot->profile_setup_done && (int) $slot->current_day === 1 && (int) $slot->total_orders_served === 0;
            $out[] = [
                'slotId' => (int) $slot->slot_number,
                'isEmpty' => $empty,
                'playerName' => $this->storyService->displayPlayerName($slot),
                'pizzeriaName' => $this->storyService->displayPizzeriaName($slot),
                'currentDay' => (int) $slot->current_day,
                'currentChapter' => (int) $slot->current_chapter,
                'coins' => (int) $slot->coins,
                'gems' => (int) $slot->gems,
                'chefLevel' => (int) $slot->chef_level,
                'ownedDecorCount' => count($slot->state_json['ownedDecorIds'] ?? SaveSlot::defaultOwnedDecor()),
                'updatedAtMs' => $slot->updated_at ? $slot->updated_at->getTimestampMs() : 0,
            ];
        }

        return $out;
    }

    /**
     * @return array<string, mixed>
     */
    public function buildBootstrapPayload(PlayerProfile $profile, bool $includeCatalogs = true): array
    {
        $profile->loadMissing('user.account');
        $slot = $this->normalizeStoryProgression($this->activeSlot($profile));
        $user = $profile->user;

        $payload = [
            'profile' => [
                'activeSlotId' => (int) $profile->active_slot_number,
                'linkedUser' => $user ? [
                    'id' => $user->id,
                    'username' => $user->account?->username ?? $user->name,
                    'name' => $user->name,
                    'email' => $user->email,
                    'emailVerified' => $user->email_verified_at !== null,
                ] : null,
            ],
            'settings' => array_merge(PlayerProfile::defaultSettings(), $profile->settings_json ?? []),
            'state' => $this->slotToClientState($slot),
            'slots' => $this->listSlotSummaries($profile),
        ];

        if ($includeCatalogs) {
            $payload['catalogs'] = $this->catalog->exportClientCatalogs();
        }

        return $payload;
    }
}
