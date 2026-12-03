<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Concerns\ResolvesPlayerProfile;
use App\Http\Controllers\Controller;
use App\Models\SaveSlot;
use App\Services\EffectiveShopPerksService;
use App\Services\GameCatalogService;
use App\Services\SaveSlotService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class ShopManagementController extends Controller
{
    use ResolvesPlayerProfile;

    private const array OPTIONAL_DECOR_SLOTS = [
        'ceilingLights',
        'windowLights',
        'floorSign',
        'pet',
        'mascot',
    ];

    public function restock(Request $request, SaveSlotService $saves): JsonResponse
    {
        $input = $request->validate([
            'units' => ['required', 'integer', 'between:1,250'],
            'receipt' => ['required', 'uuid'],
            'community' => ['sometimes', 'boolean'],
        ]);
        $profile = $this->resolveProfile($request, $saves);
        $active = $saves->activeSlot($profile);
        $slot = DB::transaction(function () use ($active, $input): SaveSlot {
            $slot = SaveSlot::whereKey($active->id)->lockForUpdate()->firstOrFail();
            $state = $slot->state_json ?? [];
            $receipts = $state['pantryReceipts'] ?? [];
            if (in_array($input['receipt'], $receipts, true)) {
                return $slot;
            }
            $capacity = 100 + 50 * (int) ($state['upgradeTiers']['pantry_shelves'] ?? 0);
            $stock = (int) ($state['pantryUnits'] ?? 100);
            $units = min($capacity - $stock, (int) $input['units']);
            $cost = (int) ceil($units / 2);
            if ($input['community'] ?? false) {
                abort_unless($stock + 2 * $slot->coins < 24 && $units <= 24 - $stock, 422, 'Your pantry can cover a regular order.');
                $cost = 0;
            }
            abort_if($units <= 0 || $cost > $slot->coins, 422, 'Check your balance and pantry space.');
            $slot->coins -= $cost;
            $state['pantryUnits'] = $stock + $units;
            $state['restockSpend'] = ($state['restockSpend'] ?? 0) + $cost;
            $state['pantryReceipts'] = array_slice([...$receipts, $input['receipt']], -80);
            $slot->state_json = $state;
            $slot->save();

            return $slot;
        });

        return $this->jsonWithDeviceCookie(['state' => $saves->slotToClientState($slot)], $profile);
    }

    public function purchaseDecor(
        Request $request,
        SaveSlotService $saveSlotService,
        GameCatalogService $catalog,
    ): JsonResponse {
        $validated = $request->validate([
            'decorId' => ['required', 'string', 'max:80'],
        ]);

        $item = $catalog->decorById($validated['decorId']);
        if ($item === null) {
            return response()->json(['message' => 'Decor item not found.'], 404);
        }

        $profile = $this->resolveProfile($request, $saveSlotService);
        $activeSlot = $saveSlotService->activeSlot($profile);

        $result = DB::transaction(function () use ($activeSlot, $item, $saveSlotService): array {
            $slot = SaveSlot::where('id', $activeSlot->id)->lockForUpdate()->firstOrFail();
            $state = $slot->state_json ?? SaveSlot::defaultStateJson();
            $owned = $state['ownedDecorIds'] ?? SaveSlot::defaultOwnedDecor();
            $equipped = $state['equippedDecor'] ?? SaveSlot::defaultEquippedDecor();

            if (in_array($item->id, $owned, true)) {
                $equipped[$item->slot] = $item->id;
                $state['equippedDecor'] = $equipped;
                $slot->state_json = $state;
                $saveSlotService->syncNormalizedTables($slot, 'equip_decor', $item->id);

                return ['slot' => $slot->fresh() ?? $slot];
            }

            $completedChapters = $state['completedChapters'] ?? [];
            if ($slot->current_chapter < $item->required_chapter && ! in_array($item->required_chapter - 1, $completedChapters, true)) {
                return ['error' => "Requires Chapter {$item->required_chapter}.", 'status' => 422];
            }
            if ($slot->coins < $item->price_coins || $slot->gems < $item->price_gems) {
                return ['error' => 'Not enough coins or gems.', 'status' => 422];
            }

            $owned[] = $item->id;
            $equipped[$item->slot] = $item->id;
            $slot->coins -= (int) $item->price_coins;
            $slot->gems -= (int) $item->price_gems;
            $state['ownedDecorIds'] = array_values(array_unique($owned));
            $state['equippedDecor'] = $equipped;
            $slot->state_json = $state;
            $saveSlotService->syncNormalizedTables($slot, 'buy_decor', $item->id);

            return ['slot' => $slot->fresh() ?? $slot];
        });

        if (isset($result['error'])) {
            return response()->json(['message' => $result['error']], $result['status']);
        }

        return $this->jsonWithDeviceCookie([
            'success' => true,
            'state' => $saveSlotService->slotToClientState($result['slot']),
        ], $profile);
    }

    public function equipDecor(
        Request $request,
        SaveSlotService $saveSlotService,
        GameCatalogService $catalog,
    ): JsonResponse {
        $validated = $request->validate([
            'decorId' => ['required', 'string', 'max:80'],
            'position' => ['sometimes', 'integer', 'between:0,2'],
        ]);

        $item = $catalog->decorById($validated['decorId']);
        if ($item === null) {
            return response()->json(['message' => 'Decor item not found.'], 404);
        }

        $profile = $this->resolveProfile($request, $saveSlotService);
        $activeSlot = $saveSlotService->activeSlot($profile);

        $result = DB::transaction(function () use ($activeSlot, $item, $saveSlotService, $validated): array {
            $slot = SaveSlot::where('id', $activeSlot->id)->lockForUpdate()->firstOrFail();
            $state = $slot->state_json ?? SaveSlot::defaultStateJson();
            $owned = $state['ownedDecorIds'] ?? SaveSlot::defaultOwnedDecor();

            if (! in_array($item->id, $owned, true)) {
                return ['error' => 'You do not own this decor item yet.', 'status' => 422];
            }

            $equipped = $state['equippedDecor'] ?? SaveSlot::defaultEquippedDecor();
            $equipped[$item->slot] = $item->id;
            $state['equippedDecor'] = $equipped;
            if (isset($validated['position'])) {
                $state['decorPositions'][$item->slot] = (int) $validated['position'];
            }
            $slot->state_json = $state;
            $saveSlotService->syncNormalizedTables($slot, 'equip_decor', $item->id);

            return ['slot' => $slot->fresh() ?? $slot];
        });

        if (isset($result['error'])) {
            return response()->json(['message' => $result['error']], $result['status']);
        }

        return $this->jsonWithDeviceCookie([
            'success' => true,
            'state' => $saveSlotService->slotToClientState($result['slot']),
        ], $profile);
    }

    public function unequipDecor(Request $request, SaveSlotService $saveSlotService): JsonResponse
    {
        $validated = $request->validate([
            'slot' => ['required', 'string', 'max:40'],
        ]);

        $slotName = $validated['slot'];
        if (! in_array($slotName, self::OPTIONAL_DECOR_SLOTS, true)) {
            return response()->json(['message' => 'That decor slot cannot be unequipped.'], 422);
        }

        $profile = $this->resolveProfile($request, $saveSlotService);
        $activeSlot = $saveSlotService->activeSlot($profile);

        $updatedSlot = DB::transaction(function () use ($activeSlot, $slotName, $saveSlotService): SaveSlot {
            $slot = SaveSlot::where('id', $activeSlot->id)->lockForUpdate()->firstOrFail();
            $state = $slot->state_json ?? SaveSlot::defaultStateJson();
            $equipped = $state['equippedDecor'] ?? SaveSlot::defaultEquippedDecor();
            unset($equipped[$slotName]);
            $state['equippedDecor'] = $equipped;
            $slot->state_json = $state;
            $saveSlotService->syncNormalizedTables($slot, 'unequip_decor', $slotName);

            return $slot->fresh() ?? $slot;
        });

        return $this->jsonWithDeviceCookie([
            'success' => true,
            'state' => $saveSlotService->slotToClientState($updatedSlot),
        ], $profile);
    }

    public function purchaseKitchenSkin(
        Request $request,
        SaveSlotService $saveSlotService,
        GameCatalogService $catalog,
    ): JsonResponse {
        $validated = $request->validate([
            'skinId' => ['required', 'string', 'max:80'],
        ]);

        $skin = $catalog->kitchenSkinById($validated['skinId']);
        if ($skin === null) {
            return response()->json(['message' => 'Kitchen skin not found.'], 404);
        }

        $profile = $this->resolveProfile($request, $saveSlotService);
        $activeSlot = $saveSlotService->activeSlot($profile);

        $result = DB::transaction(function () use ($activeSlot, $skin, $saveSlotService): array {
            $slot = SaveSlot::where('id', $activeSlot->id)->lockForUpdate()->firstOrFail();
            $state = $slot->state_json ?? SaveSlot::defaultStateJson();
            $owned = array_values(array_unique(array_merge(
                SaveSlot::defaultOwnedKitchenSkins(),
                $state['ownedKitchenSkinIds'] ?? [],
            )));
            $equipped = array_merge(
                SaveSlot::defaultEquippedKitchenSkins(),
                $state['equippedKitchenSkins'] ?? [],
            );

            if (in_array($skin->id, $owned, true)) {
                $equipped[$skin->slot] = $skin->id;
                $state['ownedKitchenSkinIds'] = $owned;
                $state['equippedKitchenSkins'] = $equipped;
                $slot->state_json = $state;
                $saveSlotService->syncNormalizedTables($slot, 'equip_kitchen_skin', $skin->id);

                return ['slot' => $slot->fresh() ?? $slot];
            }

            $completedChapters = $state['completedChapters'] ?? [];
            if ($slot->current_chapter < $skin->required_chapter && ! in_array($skin->required_chapter - 1, $completedChapters, true)) {
                return ['error' => "Requires Chapter {$skin->required_chapter}.", 'status' => 422];
            }
            if ($slot->coins < $skin->price_coins || $slot->gems < $skin->price_gems) {
                return ['error' => 'Not enough coins or gems.', 'status' => 422];
            }

            $owned[] = $skin->id;
            $equipped[$skin->slot] = $skin->id;
            $slot->coins -= (int) $skin->price_coins;
            $slot->gems -= (int) $skin->price_gems;
            $state['ownedKitchenSkinIds'] = array_values(array_unique($owned));
            $state['equippedKitchenSkins'] = $equipped;
            $slot->state_json = $state;
            $saveSlotService->syncNormalizedTables($slot, 'buy_kitchen_skin', $skin->id);

            return ['slot' => $slot->fresh() ?? $slot];
        });

        if (isset($result['error'])) {
            return response()->json(['message' => $result['error']], $result['status']);
        }

        return $this->jsonWithDeviceCookie([
            'success' => true,
            'state' => $saveSlotService->slotToClientState($result['slot']),
        ], $profile);
    }

    public function equipKitchenSkin(
        Request $request,
        SaveSlotService $saveSlotService,
        GameCatalogService $catalog,
    ): JsonResponse {
        $validated = $request->validate([
            'skinId' => ['required', 'string', 'max:80'],
        ]);

        $skin = $catalog->kitchenSkinById($validated['skinId']);
        if ($skin === null) {
            return response()->json(['message' => 'Kitchen skin not found.'], 404);
        }

        $profile = $this->resolveProfile($request, $saveSlotService);
        $activeSlot = $saveSlotService->activeSlot($profile);

        $result = DB::transaction(function () use ($activeSlot, $skin, $saveSlotService): array {
            $slot = SaveSlot::where('id', $activeSlot->id)->lockForUpdate()->firstOrFail();
            $state = $slot->state_json ?? SaveSlot::defaultStateJson();
            $owned = array_values(array_unique(array_merge(
                SaveSlot::defaultOwnedKitchenSkins(),
                $state['ownedKitchenSkinIds'] ?? [],
            )));

            if (! in_array($skin->id, $owned, true)) {
                return ['error' => 'You do not own this kitchen skin yet.', 'status' => 422];
            }

            $equipped = array_merge(
                SaveSlot::defaultEquippedKitchenSkins(),
                $state['equippedKitchenSkins'] ?? [],
            );
            $equipped[$skin->slot] = $skin->id;
            $state['ownedKitchenSkinIds'] = $owned;
            $state['equippedKitchenSkins'] = $equipped;
            $slot->state_json = $state;
            $saveSlotService->syncNormalizedTables($slot, 'equip_kitchen_skin', $skin->id);

            return ['slot' => $slot->fresh() ?? $slot];
        });

        if (isset($result['error'])) {
            return response()->json(['message' => $result['error']], $result['status']);
        }

        return $this->jsonWithDeviceCookie([
            'success' => true,
            'state' => $saveSlotService->slotToClientState($result['slot']),
        ], $profile);
    }

    public function purchaseExteriorSkin(
        Request $request,
        SaveSlotService $saveSlotService,
        GameCatalogService $catalog,
    ): JsonResponse {
        $validated = $request->validate([
            'skinId' => ['required', 'string', 'max:80'],
        ]);

        $skin = $catalog->exteriorSkinById($validated['skinId']);
        if ($skin === null) {
            return response()->json(['message' => 'Exterior skin not found.'], 404);
        }

        $profile = $this->resolveProfile($request, $saveSlotService);
        $activeSlot = $saveSlotService->activeSlot($profile);

        $result = DB::transaction(function () use ($activeSlot, $skin, $saveSlotService): array {
            $slot = SaveSlot::where('id', $activeSlot->id)->lockForUpdate()->firstOrFail();
            $state = $slot->state_json ?? SaveSlot::defaultStateJson();
            $owned = array_values(array_unique(array_merge(
                SaveSlot::defaultOwnedExteriorSkins(),
                $state['ownedExteriorSkinIds'] ?? [],
            )));
            $equipped = array_merge(
                SaveSlot::defaultEquippedExteriorSkins(),
                $state['equippedExteriorSkins'] ?? [],
            );

            if (in_array($skin->id, $owned, true)) {
                $equipped[$skin->slot] = $skin->id;
                $state['ownedExteriorSkinIds'] = $owned;
                $state['equippedExteriorSkins'] = $equipped;
                $slot->state_json = $state;
                $saveSlotService->syncNormalizedTables($slot, 'equip_exterior_skin', $skin->id);

                return ['slot' => $slot->fresh() ?? $slot];
            }

            $completedChapters = $state['completedChapters'] ?? [];
            if ($slot->current_chapter < $skin->required_chapter && ! in_array($skin->required_chapter - 1, $completedChapters, true)) {
                return ['error' => "Requires Chapter {$skin->required_chapter}.", 'status' => 422];
            }
            if ($slot->coins < $skin->price_coins || $slot->gems < $skin->price_gems) {
                return ['error' => 'Not enough coins or gems.', 'status' => 422];
            }

            $owned[] = $skin->id;
            $equipped[$skin->slot] = $skin->id;
            $slot->coins -= (int) $skin->price_coins;
            $slot->gems -= (int) $skin->price_gems;
            $state['ownedExteriorSkinIds'] = array_values(array_unique($owned));
            $state['equippedExteriorSkins'] = $equipped;
            $slot->state_json = $state;
            $saveSlotService->syncNormalizedTables($slot, 'buy_exterior_skin', $skin->id);

            return ['slot' => $slot->fresh() ?? $slot];
        });

        if (isset($result['error'])) {
            return response()->json(['message' => $result['error']], $result['status']);
        }

        return $this->jsonWithDeviceCookie([
            'success' => true,
            'state' => $saveSlotService->slotToClientState($result['slot']),
        ], $profile);
    }

    public function equipExteriorSkin(
        Request $request,
        SaveSlotService $saveSlotService,
        GameCatalogService $catalog,
    ): JsonResponse {
        $validated = $request->validate([
            'skinId' => ['required', 'string', 'max:80'],
        ]);

        $skin = $catalog->exteriorSkinById($validated['skinId']);
        if ($skin === null) {
            return response()->json(['message' => 'Exterior skin not found.'], 404);
        }

        $profile = $this->resolveProfile($request, $saveSlotService);
        $activeSlot = $saveSlotService->activeSlot($profile);

        $result = DB::transaction(function () use ($activeSlot, $skin, $saveSlotService): array {
            $slot = SaveSlot::where('id', $activeSlot->id)->lockForUpdate()->firstOrFail();
            $state = $slot->state_json ?? SaveSlot::defaultStateJson();
            $owned = array_values(array_unique(array_merge(
                SaveSlot::defaultOwnedExteriorSkins(),
                $state['ownedExteriorSkinIds'] ?? [],
            )));

            if (! in_array($skin->id, $owned, true)) {
                return ['error' => 'You do not own this storefront item yet.', 'status' => 422];
            }

            $equipped = array_merge(
                SaveSlot::defaultEquippedExteriorSkins(),
                $state['equippedExteriorSkins'] ?? [],
            );
            $equipped[$skin->slot] = $skin->id;
            $state['ownedExteriorSkinIds'] = $owned;
            $state['equippedExteriorSkins'] = $equipped;
            $slot->state_json = $state;
            $saveSlotService->syncNormalizedTables($slot, 'equip_exterior_skin', $skin->id);

            return ['slot' => $slot->fresh() ?? $slot];
        });

        if (isset($result['error'])) {
            return response()->json(['message' => $result['error']], $result['status']);
        }

        return $this->jsonWithDeviceCookie([
            'success' => true,
            'state' => $saveSlotService->slotToClientState($result['slot']),
        ], $profile);
    }

    public function purchaseSeasonalPack(
        Request $request,
        SaveSlotService $saveSlotService,
        GameCatalogService $catalog,
    ): JsonResponse {
        $validated = $request->validate([
            'packId' => ['required', 'string', 'max:64'],
        ]);

        $pack = $catalog->seasonalPacks()->get($validated['packId']);
        if ($pack === null) {
            return response()->json(['message' => 'Seasonal pack not found.'], 404);
        }

        $profile = $this->resolveProfile($request, $saveSlotService);
        $activeSlot = $saveSlotService->activeSlot($profile);

        $result = DB::transaction(function () use ($activeSlot, $pack, $saveSlotService, $catalog): array {
            $slot = SaveSlot::where('id', $activeSlot->id)->lockForUpdate()->firstOrFail();
            $state = $slot->state_json ?? SaveSlot::defaultStateJson();
            $owned = $state['ownedDecorIds'] ?? SaveSlot::defaultOwnedDecor();
            $ownedSet = array_flip($owned);

            $missing = 0;
            $reqChapter = 1;
            foreach (($pack->decor_ids_json ?? []) as $did) {
                $item = $catalog->decorById($did);
                if ($item === null) {
                    continue;
                }
                if ($item->required_chapter > $reqChapter) {
                    $reqChapter = $item->required_chapter;
                }
                if (! isset($ownedSet[$did])) {
                    $missing++;
                }
            }

            $equipped = $state['equippedDecor'] ?? SaveSlot::defaultEquippedDecor();
            if ($missing <= 0) {
                foreach (($pack->decor_ids_json ?? []) as $did) {
                    $item = $catalog->decorById($did);
                    if ($item !== null) {
                        $equipped[$item->slot] = $item->id;
                    }
                }
                $state['equippedDecor'] = $equipped;
                $slot->state_json = $state;
                $saveSlotService->syncNormalizedTables($slot, 'apply_pack', $pack->id);

                return [
                    'slot' => $slot->fresh() ?? $slot,
                    'unlocks' => [],
                ];
            }

            $completedChapters = $state['completedChapters'] ?? [];
            if ($slot->current_chapter < $reqChapter && ! in_array($reqChapter - 1, $completedChapters, true)) {
                return ['error' => "Requires Chapter {$reqChapter}.", 'status' => 422];
            }

            $fullPrice = $catalog->fullPackGemPrice($pack);
            $gemCost = (int) ceil($fullPrice * $missing / max(1, count($pack->decor_ids_json ?? [])));

            if ($slot->gems < $gemCost) {
                return ['error' => 'Not enough gems for this set.', 'status' => 422];
            }

            foreach (($pack->decor_ids_json ?? []) as $did) {
                $owned[] = $did;
                $item = $catalog->decorById($did);
                if ($item !== null) {
                    $equipped[$item->slot] = $item->id;
                }
            }

            $slot->gems -= $gemCost;
            $state['ownedDecorIds'] = array_values(array_unique($owned));
            $state['equippedDecor'] = $equipped;
            $slot->state_json = $state;
            $saveSlotService->syncNormalizedTables($slot, 'buy_pack', $pack->id);

            return [
                'slot' => $slot->fresh() ?? $slot,
                'unlocks' => [
                    [
                        'category' => 'Seasonal Pack Equipped',
                        'title' => $pack->title,
                        'subtitle' => "Added {$missing} cozy decor pieces and styled your shop!",
                        'assetPath' => 'assets/images/ui/icon_bundle.webp',
                        'bonusCoins' => 0,
                        'bonusGems' => 0,
                    ],
                ],
            ];
        });

        if (isset($result['error'])) {
            return response()->json(['message' => $result['error']], $result['status']);
        }

        return $this->jsonWithDeviceCookie([
            'success' => true,
            'state' => $saveSlotService->slotToClientState($result['slot']),
            'unlocks' => $result['unlocks'],
        ], $profile);
    }

    public function applySeasonalPack(
        Request $request,
        SaveSlotService $saveSlotService,
        GameCatalogService $catalog,
    ): JsonResponse {
        $validated = $request->validate([
            'packId' => ['required', 'string', 'max:64'],
        ]);

        $pack = $catalog->seasonalPacks()->get($validated['packId']);
        if ($pack === null) {
            return response()->json(['message' => 'Seasonal pack not found.'], 404);
        }

        $profile = $this->resolveProfile($request, $saveSlotService);
        $activeSlot = $saveSlotService->activeSlot($profile);

        $result = DB::transaction(function () use ($activeSlot, $pack, $saveSlotService, $catalog): array {
            $slot = SaveSlot::where('id', $activeSlot->id)->lockForUpdate()->firstOrFail();
            $state = $slot->state_json ?? SaveSlot::defaultStateJson();
            $ownedSet = array_flip($state['ownedDecorIds'] ?? SaveSlot::defaultOwnedDecor());
            $equipped = $state['equippedDecor'] ?? SaveSlot::defaultEquippedDecor();

            $applied = 0;
            foreach (($pack->decor_ids_json ?? []) as $did) {
                if (! isset($ownedSet[$did])) {
                    continue;
                }
                $item = $catalog->decorById($did);
                if ($item !== null) {
                    $equipped[$item->slot] = $item->id;
                    $applied++;
                }
            }
            if ($applied === 0) {
                return ['error' => 'Own at least one piece of this pack first.', 'status' => 422];
            }

            $state['equippedDecor'] = $equipped;
            $slot->state_json = $state;
            $saveSlotService->syncNormalizedTables($slot, 'apply_pack', $pack->id);

            return ['slot' => $slot->fresh() ?? $slot];
        });

        if (isset($result['error'])) {
            return response()->json(['message' => $result['error']], $result['status']);
        }

        return $this->jsonWithDeviceCookie([
            'success' => true,
            'state' => $saveSlotService->slotToClientState($result['slot']),
        ], $profile);
    }

    public function purchaseUpgrade(
        Request $request,
        SaveSlotService $saveSlotService,
        GameCatalogService $catalog,
    ): JsonResponse {
        $validated = $request->validate([
            'upgradeId' => ['required', 'string', 'max:64'],
        ]);

        $upgrade = $catalog->upgrades()->get($validated['upgradeId']);
        if ($upgrade === null) {
            return response()->json(['message' => 'Upgrade not found.'], 404);
        }

        $profile = $this->resolveProfile($request, $saveSlotService);
        $activeSlot = $saveSlotService->activeSlot($profile);

        $result = DB::transaction(function () use ($activeSlot, $upgrade, $saveSlotService): array {
            $slot = SaveSlot::where('id', $activeSlot->id)->lockForUpdate()->firstOrFail();
            $state = $slot->state_json ?? SaveSlot::defaultStateJson();
            $tiers = $state['upgradeTiers'] ?? SaveSlot::defaultUpgradeTiers();
            if ($upgrade->id === 'dining_annex') {
                return ['error' => 'The expanded dining room is already included by default.', 'status' => 422];
            }
            $currentTier = (int) ($tiers[$upgrade->id] ?? 0);

            if ($currentTier >= $upgrade->max_tier) {
                return ['error' => 'Upgrade is already at max tier.', 'status' => 422];
            }

            $cost = (int) (($upgrade->tier_costs_json ?? [])[$currentTier] ?? 0);
            if ($slot->coins < $cost) {
                return ['error' => 'Not enough coins.', 'status' => 422];
            }

            $nextTier = $currentTier + 1;
            $tiers[$upgrade->id] = $nextTier;
            $slot->coins -= $cost;
            $state['upgradeTiers'] = $tiers;
            $slot->state_json = $state;
            $saveSlotService->syncNormalizedTables($slot, 'buy_upgrade', "{$upgrade->id}:{$nextTier}");

            return [
                'slot' => $slot->fresh() ?? $slot,
                'unlocks' => [
                    [
                        'category' => 'Equipment Upgrade',
                        'title' => "{$upgrade->name} Tier {$nextTier}",
                        'subtitle' => ($upgrade->tier_benefits_json ?? [])[$currentTier] ?? '',
                        'assetPath' => $upgrade->icon_asset,
                        'bonusCoins' => 0,
                        'bonusGems' => 0,
                    ],
                ],
            ];
        });

        if (isset($result['error'])) {
            return response()->json(['message' => $result['error']], $result['status']);
        }

        return $this->jsonWithDeviceCookie([
            'success' => true,
            'state' => $saveSlotService->slotToClientState($result['slot']),
            'unlocks' => $result['unlocks'],
        ], $profile);
    }

    public function hireOrUpgradeStaff(
        Request $request,
        SaveSlotService $saveSlotService,
        GameCatalogService $catalog,
    ): JsonResponse {
        $validated = $request->validate([
            'staffId' => ['required', 'string', 'max:64'],
        ]);

        $member = $catalog->staffMembers()->get($validated['staffId']);
        if ($member === null) {
            return response()->json(['message' => 'Staff member not found.'], 404);
        }

        $profile = $this->resolveProfile($request, $saveSlotService);
        $activeSlot = $saveSlotService->activeSlot($profile);

        $result = DB::transaction(function () use ($activeSlot, $member, $saveSlotService): array {
            $slot = SaveSlot::where('id', $activeSlot->id)->lockForUpdate()->firstOrFail();
            if ($slot->current_day < $member->unlock_day) {
                return ['error' => "Unlocks on Day {$member->unlock_day}.", 'status' => 422];
            }

            $state = $slot->state_json ?? SaveSlot::defaultStateJson();
            $levels = $state['hiredStaffLevels'] ?? [];
            $currentLvl = (int) ($levels[$member->id] ?? 0);
            $perks = $member->level_perks_json ?? [];
            if ($currentLvl >= count($perks)) {
                return ['error' => 'Staff member is already at max level.', 'status' => 422];
            }

            $coinCost = $currentLvl === 0
                ? (int) $member->hire_coins
                : (int) (($member->upgrade_costs_json ?? [])[$currentLvl - 1] ?? 0);
            $gemCost = $currentLvl === 0 ? (int) $member->hire_gems : 0;

            if ($slot->coins < $coinCost || $slot->gems < $gemCost) {
                return ['error' => 'Not enough coins or gems.', 'status' => 422];
            }

            $nextLvl = $currentLvl + 1;
            $levels[$member->id] = $nextLvl;
            $active = $state['activeStaffIds'] ?? [];
            if (! in_array($member->id, $active, true)) {
                $active[] = $member->id;
            }

            $slot->coins -= $coinCost;
            $slot->gems -= $gemCost;
            $state['hiredStaffLevels'] = $levels;
            $state['activeStaffIds'] = $active;
            $slot->state_json = $state;
            $saveSlotService->syncNormalizedTables($slot, 'staff_hire', "{$member->id}:{$nextLvl}");

            return [
                'slot' => $slot->fresh() ?? $slot,
                'unlocks' => [
                    [
                        'category' => $currentLvl === 0 ? 'New Assistant Hired' : 'Staff Trained',
                        'title' => "{$member->name} (Lv {$nextLvl})",
                        'subtitle' => $perks[$currentLvl] ?? '',
                        'assetPath' => $member->asset_path,
                        'bonusCoins' => 0,
                        'bonusGems' => 0,
                    ],
                ],
            ];
        });

        if (isset($result['error'])) {
            return response()->json(['message' => $result['error']], $result['status']);
        }

        return $this->jsonWithDeviceCookie([
            'success' => true,
            'state' => $saveSlotService->slotToClientState($result['slot']),
            'unlocks' => $result['unlocks'],
        ], $profile);
    }

    public function toggleStaffShift(Request $request, SaveSlotService $saveSlotService): JsonResponse
    {
        $validated = $request->validate([
            'staffId' => ['required', 'string', 'max:64'],
        ]);

        $profile = $this->resolveProfile($request, $saveSlotService);
        $activeSlot = $saveSlotService->activeSlot($profile);
        $staffId = $validated['staffId'];

        $result = DB::transaction(function () use ($activeSlot, $staffId, $saveSlotService): array {
            $slot = SaveSlot::where('id', $activeSlot->id)->lockForUpdate()->firstOrFail();
            $state = $slot->state_json ?? SaveSlot::defaultStateJson();

            if ((int) (($state['hiredStaffLevels'] ?? [])[$staffId] ?? 0) <= 0) {
                return ['error' => 'Hire this assistant first.', 'status' => 422];
            }

            $active = $state['activeStaffIds'] ?? [];
            if (in_array($staffId, $active, true)) {
                $active = array_values(array_filter($active, static fn (string $id): bool => $id !== $staffId));
            } else {
                $active[] = $staffId;
            }

            $state['activeStaffIds'] = $active;
            $slot->state_json = $state;
            $saveSlotService->syncNormalizedTables($slot, 'staff_toggle', $staffId);

            return ['slot' => $slot->fresh() ?? $slot];
        });

        if (isset($result['error'])) {
            return response()->json(['message' => $result['error']], $result['status']);
        }

        return $this->jsonWithDeviceCookie([
            'success' => true,
            'state' => $saveSlotService->slotToClientState($result['slot']),
        ], $profile);
    }

    public function purchaseToppingBuddy(
        Request $request,
        SaveSlotService $saveSlotService,
        GameCatalogService $catalog,
    ): JsonResponse {
        $validated = $request->validate([
            'ingredientId' => ['required', 'string', 'max:64'],
        ]);

        $item = $catalog->ingredientById($validated['ingredientId']);
        if ($item === null) {
            return response()->json(['message' => 'Ingredient not found.'], 404);
        }

        $profile = $this->resolveProfile($request, $saveSlotService);
        $activeSlot = $saveSlotService->activeSlot($profile);

        $result = DB::transaction(function () use ($activeSlot, $item, $saveSlotService): array {
            $slot = SaveSlot::where('id', $activeSlot->id)->lockForUpdate()->firstOrFail();
            $state = $slot->state_json ?? SaveSlot::defaultStateJson();
            $unlockedIng = $state['unlockedIngredients'] ?? [];
            $buddies = $state['unlockedToppingBuddies'] ?? [];

            if (! in_array($item->id, $unlockedIng, true) || in_array($item->id, $buddies, true)) {
                return ['error' => 'Topping buddy unavailable.', 'status' => 422];
            }

            if ($slot->coins < $item->buddy_coin_cost || $slot->gems < $item->buddy_gem_cost) {
                return ['error' => 'Not enough coins or gems.', 'status' => 422];
            }

            $buddies[] = $item->id;
            $slot->coins -= (int) $item->buddy_coin_cost;
            $slot->gems -= (int) $item->buddy_gem_cost;
            $state['unlockedToppingBuddies'] = array_values(array_unique($buddies));
            $slot->state_json = $state;
            $saveSlotService->syncNormalizedTables($slot, 'buy_buddy', $item->id);

            return [
                'slot' => $slot->fresh() ?? $slot,
                'unlocks' => [
                    [
                        'category' => 'Topping Buddy Unlocked',
                        'title' => "{$item->name} Auto-Buddy",
                        'subtitle' => "Tap Full, Left, or Right in the kitchen for instant crisp {$item->name} rings!",
                        'assetPath' => $item->asset_path,
                        'bonusCoins' => 0,
                        'bonusGems' => 0,
                    ],
                ],
            ];
        });

        if (isset($result['error'])) {
            return response()->json(['message' => $result['error']], $result['status']);
        }

        return $this->jsonWithDeviceCookie([
            'success' => true,
            'state' => $saveSlotService->slotToClientState($result['slot']),
            'unlocks' => $result['unlocks'],
        ], $profile);
    }

    public function claimAchievementStage(
        Request $request,
        SaveSlotService $saveSlotService,
        GameCatalogService $catalog,
        EffectiveShopPerksService $perksService,
    ): JsonResponse {
        $validated = $request->validate([
            'achievementId' => ['required', 'string', 'max:64'],
        ]);

        $ach = $catalog->achievements()->get($validated['achievementId']);
        if ($ach === null) {
            return response()->json(['message' => 'Achievement not found.'], 404);
        }

        $profile = $this->resolveProfile($request, $saveSlotService);
        $activeSlot = $saveSlotService->activeSlot($profile);

        $result = DB::transaction(function () use ($activeSlot, $ach, $saveSlotService, $perksService): array {
            $slot = SaveSlot::where('id', $activeSlot->id)->lockForUpdate()->firstOrFail();
            $perks = $perksService->fromSlot($slot);
            $state = $slot->state_json ?? SaveSlot::defaultStateJson();
            $claimedMap = $state['claimedAchievementStages'] ?? [];
            $claimed = (int) ($claimedMap[$ach->id] ?? 0);
            $stages = $ach->stages_json ?? [];

            if ($claimed >= count($stages)) {
                return ['error' => 'All stages already claimed.', 'status' => 422];
            }

            $nextStage = $stages[$claimed];
            $currentStat = $saveSlotService->statValue($slot, $perks, $ach->stat_key);
            if ($currentStat < (int) ($nextStage['targetValue'] ?? 0)) {
                return ['error' => 'Achievement target not reached yet.', 'status' => 422];
            }

            $stageNum = (int) $nextStage['stage'];
            $rewardCoins = (int) $nextStage['rewardCoins'];
            $rewardGems = (int) $nextStage['rewardGems'];
            $claimedMap[$ach->id] = $stageNum;

            $slot->coins += $rewardCoins;
            $slot->gems += $rewardGems;
            $state['claimedAchievementStages'] = $claimedMap;
            $slot->state_json = $state;
            $saveSlotService->syncNormalizedTables($slot, 'claim_achievement', "{$ach->id}:{$stageNum}");

            $medalStage = min(5, max(1, $stageNum));

            return [
                'slot' => $slot->fresh() ?? $slot,
                'unlocks' => [
                    [
                        'category' => "Stage {$nextStage['roman']} Complete",
                        'title' => $ach->title,
                        'subtitle' => $ach->description,
                        'assetPath' => "assets/images/ui/medal_tier_{$medalStage}.webp",
                        'bonusCoins' => $rewardCoins,
                        'bonusGems' => $rewardGems,
                    ],
                ],
            ];
        });

        if (isset($result['error'])) {
            return response()->json(['message' => $result['error']], $result['status']);
        }

        return $this->jsonWithDeviceCookie([
            'success' => true,
            'state' => $saveSlotService->slotToClientState($result['slot']),
            'unlocks' => $result['unlocks'],
        ], $profile);
    }
}
