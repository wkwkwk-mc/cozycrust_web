<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Concerns\ResolvesPlayerProfile;
use App\Http\Controllers\Controller;
use App\Models\DailyChallengeRun;
use App\Models\SaveSlot;
use App\Models\SaveSlotGardenPlot;
use App\Services\GameCatalogService;
use App\Services\SaveSlotService;
use App\Services\StoryProgressionService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class PizzeriaExtrasController extends Controller
{
    use ResolvesPlayerProfile;

    private const array CROP_YIELDS = [
        'basil' => ['name' => 'Sweet Basil', 'units' => 18, 'xp' => 10],
        'tomato' => ['name' => 'Heirloom Tomatoes', 'units' => 24, 'xp' => 14],
        'garlic' => ['name' => 'Roasted Garlic', 'units' => 22, 'xp' => 12],
        'jalapeno' => ['name' => 'Garden Jalapeno', 'units' => 26, 'xp' => 16],
    ];

    public function plantGarden(Request $request, SaveSlotService $saveSlotService): JsonResponse
    {
        $validated = $request->validate([
            'plotIndex' => ['required', 'integer', 'between:0,3'],
            'cropId' => ['required', 'string', 'in:basil,tomato,garlic,jalapeno'],
        ]);

        $profile = $this->resolveProfile($request, $saveSlotService);
        $activeSlot = $saveSlotService->activeSlot($profile);

        $updatedSlot = DB::transaction(function () use ($activeSlot, $validated, $saveSlotService): SaveSlot {
            $slot = SaveSlot::where('id', $activeSlot->id)->lockForUpdate()->firstOrFail();
            $saveSlotService->ensureGardenPlots($slot);
            SaveSlotGardenPlot::where('save_slot_id', $slot->id)
                ->where('plot_index', (int) $validated['plotIndex'])
                ->update([
                    'crop_id' => $validated['cropId'],
                    'growth_stage' => 1,
                    'last_watered_day' => 0,
                    'last_watered_at' => null,
                ]);

            return $slot->fresh() ?? $slot;
        });

        return $this->jsonWithDeviceCookie([
            'success' => true,
            'state' => $saveSlotService->slotToClientState($updatedSlot),
        ], $profile);
    }

    public function waterGarden(Request $request, SaveSlotService $saveSlotService): JsonResponse
    {
        $validated = $request->validate([
            'plotIndex' => ['required', 'integer', 'between:0,3'],
        ]);

        $profile = $this->resolveProfile($request, $saveSlotService);
        $activeSlot = $saveSlotService->activeSlot($profile);

        $result = DB::transaction(function () use ($activeSlot, $validated, $saveSlotService): array {
            $slot = SaveSlot::where('id', $activeSlot->id)->lockForUpdate()->firstOrFail();
            $saveSlotService->ensureGardenPlots($slot);
            $plot = SaveSlotGardenPlot::where('save_slot_id', $slot->id)
                ->where('plot_index', (int) $validated['plotIndex'])
                ->lockForUpdate()
                ->firstOrFail();

            if (! $plot->crop_id) {
                return ['error' => 'Plant seeds in this planter first.', 'status' => 422];
            }
            if ((int) $plot->growth_stage >= 3) {
                return ['error' => 'This planter is already ripe and ready to harvest!', 'status' => 422];
            }
            if ((int) $plot->last_watered_day >= (int) $slot->current_day) {
                return ['error' => 'Already watered today! Plots grow again tomorrow morning.', 'status' => 422];
            }

            $plot->growth_stage = min(3, (int) $plot->growth_stage + 1);
            $plot->last_watered_day = (int) $slot->current_day;
            $plot->last_watered_at = now();
            $plot->save();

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

    public function harvestGarden(Request $request, SaveSlotService $saveSlotService): JsonResponse
    {
        $validated = $request->validate([
            'plotIndex' => ['required', 'integer', 'between:0,3'],
        ]);

        $profile = $this->resolveProfile($request, $saveSlotService);
        $activeSlot = $saveSlotService->activeSlot($profile);

        $result = DB::transaction(function () use ($activeSlot, $validated, $saveSlotService): array {
            $slot = SaveSlot::where('id', $activeSlot->id)->lockForUpdate()->firstOrFail();
            $saveSlotService->ensureGardenPlots($slot);
            $plot = SaveSlotGardenPlot::where('save_slot_id', $slot->id)
                ->where('plot_index', (int) $validated['plotIndex'])
                ->lockForUpdate()
                ->firstOrFail();

            if (! $plot->crop_id || (int) $plot->growth_stage < 3) {
                return ['error' => 'Water this crop until it is ripe before harvesting.', 'status' => 422];
            }

            $meta = self::CROP_YIELDS[$plot->crop_id] ?? self::CROP_YIELDS['basil'];
            $state = $slot->state_json ?? SaveSlot::defaultStateJson();
            $capacity = 100 + 50 * (int) ($state['upgradeTiers']['pantry_shelves'] ?? 0);
            $currentStock = (int) ($state['pantryUnits'] ?? 100);
            $gained = min($capacity - $currentStock, (int) $meta['units']);
            $overflowCoins = max(0, (int) $meta['units'] - $gained);

            $state['pantryUnits'] = $currentStock + $gained;
            $slot->coins = min(9999999, (int) $slot->coins + $overflowCoins);

            $level = (int) $slot->chef_level;
            $xp = (int) $slot->chef_xp + (int) $meta['xp'];
            while ($level < 99 && $xp >= GameCatalogService::xpNeededForLevel($level)) {
                $xp -= GameCatalogService::xpNeededForLevel($level);
                $level++;
            }
            $slot->chef_level = $level;
            $slot->chef_xp = $xp;
            $slot->state_json = $state;
            $slot->save();

            $plot->crop_id = null;
            $plot->growth_stage = 0;
            $plot->harvest_count = (int) $plot->harvest_count + 1;
            $plot->last_watered_day = (int) $slot->current_day;
            $plot->save();

            return [
                'slot' => $slot->fresh() ?? $slot,
                'cropName' => $meta['name'],
                'pantryGained' => $gained,
                'overflowCoins' => $overflowCoins,
                'xpGained' => (int) $meta['xp'],
            ];
        });

        if (isset($result['error'])) {
            return response()->json(['message' => $result['error']], $result['status']);
        }

        return $this->jsonWithDeviceCookie([
            'success' => true,
            'pantryGained' => $result['pantryGained'],
            'overflowCoins' => $result['overflowCoins'],
            'xpGained' => $result['xpGained'],
            'harvest' => [
                'cropName' => $result['cropName'],
                'pantryGained' => $result['pantryGained'],
                'overflowCoins' => $result['overflowCoins'],
                'xpGained' => $result['xpGained'],
            ],
            'state' => $saveSlotService->slotToClientState($result['slot']),
        ], $profile);
    }

    public function dailyChallengeToday(
        Request $request,
        SaveSlotService $saveSlotService,
        StoryProgressionService $storyService,
    ): JsonResponse {
        $profile = $this->resolveProfile($request, $saveSlotService);
        $user = $request->user();
        $dateKey = now()->toDateString();

        $leaderboard = DailyChallengeRun::whereDate('challenge_date', $dateKey)
            ->orderByDesc('score')
            ->orderBy('elapsed_seconds')
            ->limit(20)
            ->get()
            ->values()
            ->map(fn (DailyChallengeRun $r, int $i): array => [
                'rank' => $i + 1,
                'chefName' => $r->chef_name,
                'pizzeriaName' => $r->pizzeria_name,
                'score' => $r->score,
                'pizzasServed' => $r->pizzas_served,
                'perfectOrders' => $r->perfect_orders,
                'zeroWaste' => $r->zero_waste,
                'elapsedSeconds' => $r->elapsed_seconds,
                'isYou' => $user !== null && (int) $r->user_id === (int) $user->id,
            ])->all();

        $myRun = $user
            ? DailyChallengeRun::where('user_id', $user->id)->whereDate('challenge_date', $dateKey)->first()
            : null;

        return $this->jsonWithDeviceCookie([
            'date' => $dateKey,
            'title' => 'Maple Street Daily Rush',
            'subtitle' => 'Serve 4 seeded artisan orders with maximum precision & zero waste!',
            'rewardCoins' => 120,
            'rewardGems' => 5,
            'rewardClaimedToday' => (bool) ($myRun?->reward_claimed ?? false),
            'orders' => $storyService->buildDailyChallengeOrders($dateKey),
            'myBest' => $myRun ? [
                'score' => $myRun->score,
                'perfectOrders' => $myRun->perfect_orders,
                'elapsedSeconds' => $myRun->elapsed_seconds,
                'rewardClaimed' => $myRun->reward_claimed,
            ] : null,
            'leaderboard' => $leaderboard,
        ], $profile);
    }

    public function submitDailyChallenge(
        Request $request,
        SaveSlotService $saveSlotService,
    ): JsonResponse {
        $validated = $request->validate([
            'score' => ['required', 'integer', 'min:0', 'max:50000'],
            'pizzasServed' => ['required', 'integer', 'min:1', 'max:20'],
            'perfectOrders' => ['required', 'integer', 'min:0', 'max:20'],
            'coinsEarned' => ['required', 'integer', 'min:0', 'max:10000'],
            'zeroWaste' => ['required', 'boolean'],
            'elapsedSeconds' => ['required', 'integer', 'min:1', 'max:3600'],
        ]);

        $profile = $this->resolveProfile($request, $saveSlotService);
        $activeSlot = $saveSlotService->activeSlot($profile);
        $user = $request->user();
        $dateKey = now()->toDateString();

        $result = DB::transaction(function () use ($activeSlot, $user, $dateKey, $validated): array {
            $slot = SaveSlot::where('id', $activeSlot->id)->lockForUpdate()->firstOrFail();
            $existing = DailyChallengeRun::where('user_id', $user->id)
                ->whereDate('challenge_date', $dateKey)
                ->lockForUpdate()
                ->first();

            $firstReward = $existing === null || ! $existing->reward_claimed;
            $chefName = $slot->player_name !== '' ? $slot->player_name : ($user->name ?: 'Chef');
            $pizzeriaName = $slot->pizzeria_name !== '' ? $slot->pizzeria_name : 'Cozy Crust';

            if ($existing === null) {
                $run = DailyChallengeRun::create([
                    'user_id' => $user->id,
                    'save_slot_id' => $slot->id,
                    'challenge_date' => $dateKey,
                    'chef_name' => substr($chefName, 0, 60),
                    'pizzeria_name' => substr($pizzeriaName, 0, 80),
                    'score' => (int) $validated['score'],
                    'pizzas_served' => (int) $validated['pizzasServed'],
                    'perfect_orders' => (int) $validated['perfectOrders'],
                    'coins_earned' => (int) $validated['coinsEarned'],
                    'zero_waste' => (bool) $validated['zeroWaste'],
                    'elapsed_seconds' => (int) $validated['elapsedSeconds'],
                    'reward_claimed' => true,
                ]);
            } else {
                if ((int) $validated['score'] >= (int) $existing->score) {
                    $existing->score = (int) $validated['score'];
                    $existing->pizzas_served = (int) $validated['pizzasServed'];
                    $existing->perfect_orders = (int) $validated['perfectOrders'];
                    $existing->coins_earned = (int) $validated['coinsEarned'];
                    $existing->zero_waste = (bool) $validated['zeroWaste'];
                    $existing->elapsed_seconds = (int) $validated['elapsedSeconds'];
                    $existing->chef_name = substr($chefName, 0, 60);
                    $existing->pizzeria_name = substr($pizzeriaName, 0, 80);
                }
                $existing->reward_claimed = true;
                $existing->save();
                $run = $existing;
            }

            if ($firstReward) {
                $slot->coins = min(9999999, (int) $slot->coins + 120);
                $slot->gems = min(999999, (int) $slot->gems + 5);
                $slot->save();
            }

            return [
                'slot' => $slot->fresh() ?? $slot,
                'run' => $run,
                'rewardGranted' => $firstReward,
            ];
        });

        $leaderboard = DailyChallengeRun::whereDate('challenge_date', $dateKey)
            ->orderByDesc('score')
            ->orderBy('elapsed_seconds')
            ->limit(20)
            ->get()
            ->values()
            ->map(fn (DailyChallengeRun $r, int $i): array => [
                'rank' => $i + 1,
                'chefName' => $r->chef_name,
                'pizzeriaName' => $r->pizzeria_name,
                'score' => $r->score,
                'pizzasServed' => $r->pizzas_served,
                'perfectOrders' => $r->perfect_orders,
                'zeroWaste' => $r->zero_waste,
                'elapsedSeconds' => $r->elapsed_seconds,
                'isYou' => (int) $r->user_id === (int) $user->id,
            ])->all();

        $myRank = null;
        foreach ($leaderboard as $entry) {
            if ($entry['isYou']) {
                $myRank = $entry['rank'];
                break;
            }
        }

        return $this->jsonWithDeviceCookie([
            'success' => true,
            'rank' => $myRank,
            'rewardGranted' => $result['rewardGranted'],
            'rewardCoins' => $result['rewardGranted'] ? 120 : 0,
            'rewardGems' => $result['rewardGranted'] ? 5 : 0,
            'leaderboard' => $leaderboard,
            'state' => $saveSlotService->slotToClientState($result['slot']),
        ], $profile);
    }
}
