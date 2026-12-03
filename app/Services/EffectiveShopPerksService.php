<?php

namespace App\Services;

use App\Models\SaveSlot;

class EffectiveShopPerksService
{
    public function __construct(private readonly GameCatalogService $catalog) {}

    /**
     * @return array<string, mixed>
     */
    public function chefRankForLevel(int $level): array
    {
        $lv = max(1, min(99, $level));
        $pay = min(0.60, max(0.0, ($lv - 1) * 0.02));
        $calm = min(0.22, max(0.0, intdiv($lv - 1, 2) * 0.015));

        if ($lv >= 21) {
            return [
                'level' => $lv,
                'title' => 'Grandmaster Pizzaiolo',
                'craftPayBonusPct' => $pay,
                'calmBonusPct' => $calm,
                'nextRankLevel' => 21,
                'nextRankTitle' => 'Max Rank Reached',
            ];
        }
        if ($lv >= 15) {
            return [
                'level' => $lv,
                'title' => 'District Head Chef',
                'craftPayBonusPct' => $pay,
                'calmBonusPct' => $calm,
                'nextRankLevel' => 21,
                'nextRankTitle' => 'Grandmaster Pizzaiolo',
            ];
        }
        if ($lv >= 10) {
            return [
                'level' => $lv,
                'title' => 'Maple Street Maestro',
                'craftPayBonusPct' => $pay,
                'calmBonusPct' => $calm,
                'nextRankLevel' => 15,
                'nextRankTitle' => 'District Head Chef',
            ];
        }
        if ($lv >= 6) {
            return [
                'level' => $lv,
                'title' => 'Brick Oven Artisan',
                'craftPayBonusPct' => $pay,
                'calmBonusPct' => $calm,
                'nextRankLevel' => 10,
                'nextRankTitle' => 'Maple Street Maestro',
            ];
        }
        if ($lv >= 3) {
            return [
                'level' => $lv,
                'title' => 'Corner Dough Hand',
                'craftPayBonusPct' => $pay,
                'calmBonusPct' => $calm,
                'nextRankLevel' => 6,
                'nextRankTitle' => 'Brick Oven Artisan',
            ];
        }

        return [
            'level' => $lv,
            'title' => 'Apprentice Baker',
            'craftPayBonusPct' => $pay,
            'calmBonusPct' => $calm,
            'nextRankLevel' => 3,
            'nextRankTitle' => 'Corner Dough Hand',
        ];
    }

    /**
     * @param  list<string>  $ownedDecorIds
     * @param  array<string, string>  $equippedDecor
     * @param  list<string>  $ownedKitchenSkinIds
     * @param  array<string, string>  $equippedKitchenSkins
     * @return array<string, mixed>
     */
    public function computePrestige(
        array $ownedDecorIds,
        array $equippedDecor,
        array $ownedKitchenSkinIds = [],
        array $equippedKitchenSkins = [],
        array $ownedExteriorSkinIds = [],
        array $equippedExteriorSkins = [],
    ): array {
        $ownedSet = array_flip($ownedDecorIds);
        $equippedIds = array_values(array_unique(array_values($equippedDecor)));
        $equippedSet = array_flip($equippedIds);
        $activeSets = [];
        $completedPacks = 0;

        foreach ($this->catalog->seasonalPacks() as $pack) {
            $eqMatches = 0;
            $ownedMatches = 0;
            $decorIds = $pack->decor_ids_json ?? [];
            foreach ($decorIds as $id) {
                if (isset($equippedSet[$id])) {
                    $eqMatches++;
                }
                if (isset($ownedSet[$id])) {
                    $ownedMatches++;
                }
            }
            if ($eqMatches >= $pack->set_bonus_min_pieces) {
                $activeSets[] = [
                    'id' => $pack->id,
                    'title' => $pack->title,
                    'setBonusLabel' => $pack->set_bonus_label,
                    'setTipBonusPct' => $pack->set_tip_bonus_pct,
                    'setPatienceBonusPct' => $pack->set_patience_bonus_pct,
                    'setOvenSpeedBonusPct' => $pack->set_oven_speed_bonus_pct,
                    'setXpBonusPct' => $pack->set_xp_bonus_pct,
                    'setExtraGuests' => $pack->set_extra_guests,
                ];
            }
            if ($ownedMatches >= count($decorIds)) {
                $completedPacks++;
            }
        }

        $equippedPoints = 0;
        foreach ($equippedIds as $id) {
            $item = $this->catalog->decorById($id);
            if ($item === null) {
                continue;
            }
            $equippedPoints += 8 + intdiv($item->price_coins, 45) + $item->price_gems * 8;
        }

        foreach (array_values(array_unique(array_values($equippedKitchenSkins))) as $skinId) {
            $skin = $this->catalog->kitchenSkinById($skinId);
            if ($skin === null || ($skin->price_coins === 0 && $skin->price_gems === 0)) {
                continue;
            }
            $equippedPoints += 8 + intdiv($skin->price_coins, 45) + $skin->price_gems * 8;
        }

        foreach (array_values(array_unique(array_values($equippedExteriorSkins))) as $extId) {
            $ext = $this->catalog->exteriorSkinById($extId);
            if ($ext === null || ($ext->price_coins === 0 && $ext->price_gems === 0)) {
                continue;
            }
            $equippedPoints += 8 + intdiv($ext->price_coins, 45) + $ext->price_gems * 8;
        }

        $extraKitchenOwned = max(0, count(array_unique($ownedKitchenSkinIds)) - count(SaveSlot::defaultOwnedKitchenSkins()));
        $extraExteriorOwned = max(0, count(array_unique($ownedExteriorSkinIds)) - count(SaveSlot::defaultOwnedExteriorSkins()));
        $collectionPoints = min(200, max(0, count($ownedSet) - 9) + $extraKitchenOwned + $extraExteriorOwned) * 6;
        $setPoints = count($activeSets) * 60 + $completedPacks * 35;
        $score = $equippedPoints + $collectionPoints + $setPoints;

        if ($score >= 1150) {
            $stars = 5;
            $title = 'Five-Star Legend';
            $nextTarget = 1150;
        } elseif ($score >= 760) {
            $stars = 4;
            $title = 'Artisan Landmark';
            $nextTarget = 1150;
        } elseif ($score >= 440) {
            $stars = 3;
            $title = 'Maple St. Favorite';
            $nextTarget = 760;
        } elseif ($score >= 210) {
            $stars = 2;
            $title = 'Neighborhood Gem';
            $nextTarget = 440;
        } else {
            $stars = 1;
            $title = 'Cozy Corner';
            $nextTarget = 210;
        }

        return [
            'cozyScore' => $score,
            'stars' => $stars,
            'tierTitle' => $title,
            'nextStarScore' => $nextTarget,
            'activeSets' => $activeSets,
            'completedPacksCount' => $completedPacks,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function fromSlot(SaveSlot $slot): array
    {
        $state = $slot->state_json ?? SaveSlot::defaultStateJson();
        $upgrades = $state['upgradeTiers'] ?? [];
        $staffLevels = $state['hiredStaffLevels'] ?? [];
        $activeStaff = array_flip($state['activeStaffIds'] ?? []);
        $ownedDecor = $state['ownedDecorIds'] ?? SaveSlot::defaultOwnedDecor();
        $equippedDecor = $state['equippedDecor'] ?? SaveSlot::defaultEquippedDecor();
        $ownedKitchenSkins = array_values(array_unique(array_merge(
            SaveSlot::defaultOwnedKitchenSkins(),
            $state['ownedKitchenSkinIds'] ?? [],
        )));
        $equippedKitchenSkins = array_merge(
            SaveSlot::defaultEquippedKitchenSkins(),
            $state['equippedKitchenSkins'] ?? [],
        );
        $ownedExteriorSkins = array_values(array_unique(array_merge(
            SaveSlot::defaultOwnedExteriorSkins(),
            $state['ownedExteriorSkinIds'] ?? [],
        )));
        $equippedExteriorSkins = array_merge(
            SaveSlot::defaultEquippedExteriorSkins(),
            $state['equippedExteriorSkins'] ?? [],
        );
        $viralBuzzActive = ((int) ($state['viralBuzzDay'] ?? 0)) === (int) $slot->current_day;
        $unlockedKeepsakes = $state['unlockedKeepsakes'] ?? [];

        $ovenTier = (int) ($upgrades['turbo_oven'] ?? 0);
        $doubleOvenTier = (int) ($upgrades['double_oven_rack'] ?? 0);
        $slicerTier = (int) ($upgrades['auto_slicer'] ?? 0);
        $ladleTier = (int) ($upgrades['smart_ladle'] ?? 0);
        $lampTier = (int) ($upgrades['warming_lamp'] ?? 0);
        $tipTier = (int) ($upgrades['golden_tip_jar'] ?? 0);
        $stoneDeckTier = (int) ($upgrades['stone_heat_deck'] ?? 0);
        $flourMillTier = (int) ($upgrades['artisan_flour_mill'] ?? 0);
        $prepCounterTier = (int) ($upgrades['express_prep_counter'] ?? 0);
        $vipBookTier = (int) ($upgrades['vip_reservation_book'] ?? 0);

        $staffLvl = static function (string $id) use ($staffLevels, $activeStaff): int {
            $lv = (int) ($staffLevels[$id] ?? 0);

            return ($lv > 0 && isset($activeStaff[$id])) ? $lv : 0;
        };

        $miloLvl = $staffLvl('milo');
        $pippaLvl = $staffLvl('pippa');
        $ginoLvl = $staffLvl('gino');
        $mochiLvl = $staffLvl('mochi');
        $adaLvl = $staffLvl('ada');

        $rank = $this->chefRankForLevel((int) $slot->chef_level);
        $prestige = $this->computePrestige(
            $ownedDecor,
            $equippedDecor,
            $ownedKitchenSkins,
            $equippedKitchenSkins,
            $ownedExteriorSkins,
            $equippedExteriorSkins,
        );

        $decorTipPct = 0.0;
        $decorPatiencePct = 0.0;
        $decorOvenPct = 0.0;
        $decorXpPct = 0.0;
        $decorGuests = 0;

        foreach ($equippedDecor as $decorId) {
            $item = $this->catalog->decorById($decorId);
            if ($item === null) {
                continue;
            }
            $decorTipPct += $item->tip_bonus_pct;
            $decorPatiencePct += $item->patience_bonus_pct;
            $decorOvenPct += $item->oven_speed_bonus_pct;
            $decorXpPct += $item->xp_bonus_pct;
            $decorGuests += $item->extra_guests;
        }

        foreach ($equippedKitchenSkins as $skinId) {
            $skin = $this->catalog->kitchenSkinById($skinId);
            if ($skin === null) {
                continue;
            }
            $decorTipPct += $skin->tip_bonus_pct;
            $decorPatiencePct += $skin->patience_bonus_pct;
            $decorOvenPct += $skin->oven_speed_bonus_pct;
            $decorXpPct += $skin->xp_bonus_pct;
        }

        foreach ($equippedExteriorSkins as $extId) {
            $ext = $this->catalog->exteriorSkinById($extId);
            if ($ext === null) {
                continue;
            }
            $decorTipPct += $ext->tip_bonus_pct;
            $decorPatiencePct += $ext->patience_bonus_pct;
        }

        if ($viralBuzzActive) {
            $decorTipPct += 0.25;
        }

        foreach ($prestige['activeSets'] as $activeSet) {
            $decorTipPct += $activeSet['setTipBonusPct'];
            $decorPatiencePct += $activeSet['setPatienceBonusPct'];
            $decorOvenPct += $activeSet['setOvenSpeedBonusPct'];
            $decorXpPct += $activeSet['setXpBonusPct'];
            $decorGuests += $activeSet['setExtraGuests'];
        }

        $keepsakeTipPct = 0.0;
        $keepsakePatiencePct = 0.0;
        $keepsakeXpPct = 0.0;
        foreach ($unlockedKeepsakes as $kid) {
            $char = $this->catalog->characterByKeepsakeId($kid);
            if ($char === null) {
                continue;
            }
            $keepsakeTipPct += $char->tip_bonus_pct;
            $keepsakePatiencePct += $char->patience_bonus_pct;
            $keepsakeXpPct += $char->xp_bonus_pct;
        }

        $ovenUpgradeMult = $ovenTier === 1 ? 1.14 : ($ovenTier === 2 ? 1.28 : ($ovenTier >= 3 ? 1.46 : 1.0));
        $dualDeckBoost = $doubleOvenTier >= 2 ? 1.15 : 1.0;
        $ginoSpeedBoost = $ginoLvl >= 4 ? 1.24 : ($ginoLvl >= 2 ? 1.12 : 1.0);
        $stoneSpeedBoost = $stoneDeckTier >= 3 ? 1.14 : ($stoneDeckTier >= 1 ? 1.06 : 1.0);

        $lampDrain = $lampTier === 1 ? 0.85 : ($lampTier === 2 ? 0.70 : ($lampTier >= 3 ? 0.54 : 1.0));
        $mochiDrain = match (true) {
            $mochiLvl >= 5 => 0.50,
            $mochiLvl === 4 => 0.57,
            $mochiLvl === 3 => 0.65,
            $mochiLvl === 2 => 0.74,
            $mochiLvl === 1 => 0.84,
            default => 1.0,
        };
        $decorDrain = 1.0 - min(0.52, max(0.0, $decorPatiencePct + $keepsakePatiencePct + $rank['calmBonusPct']));

        $tipUpgrade = $tipTier === 1 ? 0.16 : ($tipTier === 2 ? 0.34 : ($tipTier >= 3 ? 0.55 : 0.0));
        $mochiTip = match (true) {
            $mochiLvl >= 5 => 0.58,
            $mochiLvl === 4 => 0.46,
            $mochiLvl === 3 => 0.36,
            $mochiLvl === 2 => 0.24,
            $mochiLvl === 1 => 0.12,
            default => 0.0,
        };
        $pippaTip = $pippaLvl >= 5 ? 0.22 : ($pippaLvl >= 3 ? 0.10 : 0.0);
        $ginoTip = $ginoLvl >= 5 ? 0.12 : 0.0;
        $adaTip = $adaLvl >= 5 ? 0.24 : ($adaLvl >= 4 ? 0.14 : ($adaLvl >= 2 ? 0.07 : 0.0));
        $vipTip = $vipBookTier === 1 ? 0.10 : ($vipBookTier === 2 ? 0.22 : ($vipBookTier >= 3 ? 0.36 : 0.0));

        $baseBrush = $ladleTier === 1 ? 0.28 : ($ladleTier === 2 ? 0.34 : ($ladleTier >= 3 ? 0.39 : 0.23));
        $miloBrushBonus = $miloLvl >= 2 ? 0.05 : 0.0;
        $prepCounterBrush = $prepCounterTier >= 1 ? 0.03 * $prepCounterTier : 0.0;

        $tipGuests = $tipTier >= 3 ? 2 : ($tipTier >= 1 ? 1 : 0);
        $vipGuests = $vipBookTier >= 3 ? 2 : ($vipBookTier >= 1 ? 1 : 0);
        $adaGuests = $adaLvl >= 5 ? 1 : 0;

        $staffXpBonus = ($miloLvl >= 5 ? 0.12 : 0.0)
            + ($pippaLvl >= 4 ? 0.12 : 0.0)
            + ($adaLvl >= 3 ? 0.10 : 0.0);
        $prepXpBonus = $prepCounterTier * 0.08;
        $isComboFever = $slot->current_perfect_streak >= 3;
        $feverXpBoost = $isComboFever ? 0.25 : 0.0;

        $flourPayBoost = $flourMillTier * 0.06;
        $miloPayBoost = $miloLvl >= 4 ? 0.08 : 0.0;
        $vipPayBoost = $vipBookTier * 0.05;
        $ingredientDiscount = min(0.38, max(0.0, $flourMillTier * 0.12));

        return [
            'ovenSpeedMultiplier' => min(2.6, max(1.0, $ovenUpgradeMult * $dualDeckBoost * $ginoSpeedBoost * $stoneSpeedBoost * (1.0 + $decorOvenPct))),
            'ovenBurnGuard' => $ginoLvl >= 1,
            'hasDoubleOven' => $doubleOvenTier >= 1,
            'patienceDrainMultiplier' => min(1.0, max(0.20, $lampDrain * $mochiDrain * $decorDrain)),
            'tipMultiplier' => 1.0 + $tipUpgrade + $mochiTip + $pippaTip + $ginoTip + $adaTip + $vipTip + $decorTipPct + $keepsakeTipPct,
            'craftPayMultiplier' => 1.0 + $rank['craftPayBonusPct'] + $flourPayBoost + $miloPayBoost + $vipPayBoost,
            'ingredientCostMultiplier' => min(1.0, max(0.60, 1.0 - $ingredientDiscount)),
            'ovenSweetSpotBonus' => min(0.12, max(0.0, $stoneDeckTier * 0.03 + ($ginoLvl >= 5 ? 0.03 : 0.0))),
            'xpMultiplier' => 1.0 + $decorXpPct + $keepsakeXpPct + $staffXpBonus + $prepXpBonus + $feverXpBoost,
            'extraDailyGuests' => min(6, max(0, $tipGuests + $vipGuests + $adaGuests + $decorGuests)),
            'ladleBrushRadius' => min(0.48, max(0.23, $baseBrush + $miloBrushBonus + $prepCounterBrush)),
            'canQuickCoatBase' => $ladleTier >= 3 || $miloLvl >= 1,
            'showLiveToppingCounts' => $pippaLvl >= 1,
            'showSliceGuides' => $slicerTier >= 1 || $pippaLvl >= 2,
            'automaticCutting' => $adaLvl >= 1,
            'cuttingBoardTier' => $slicerTier,
            'autoCoatBaseOnStart' => $miloLvl >= 3,
            'isComboFever' => $isComboFever,
            'viralBuzzActive' => $viralBuzzActive,
            'chefRank' => $rank,
            'prestige' => $prestige,
        ];
    }
}
