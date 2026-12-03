<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Concerns\ResolvesPlayerProfile;
use App\Http\Controllers\Controller;
use App\Models\SaveSlot;
use App\Services\EffectiveShopPerksService;
use App\Services\GameCatalogService;
use App\Services\OrderGraderService;
use App\Services\SaveSlotService;
use App\Services\StoryProgressionService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class GamePlayController extends Controller
{
    use ResolvesPlayerProfile;

    public function startDay(
        Request $request,
        SaveSlotService $saveSlotService,
        StoryProgressionService $storyService,
    ): JsonResponse {
        $validated = $request->validate([
            'forceRetryStoryBeat' => ['sometimes', 'boolean'],
            'forceRetryOrder' => ['sometimes', 'boolean'],
            'skipCutscene' => ['sometimes', 'boolean'],
            'startAtOpening' => ['sometimes', 'boolean'],
            'explicitRetryBeatId' => ['nullable', 'string', 'max:80'],
        ]);

        $profile = $this->resolveProfile($request, $saveSlotService);
        $activeSlot = $saveSlotService->activeSlot($profile);
        [$slot, $dayPayload] = DB::transaction(function () use ($activeSlot, $saveSlotService, $storyService, $validated): array {
            $slot = SaveSlot::whereKey($activeSlot->id)->lockForUpdate()->firstOrFail();
            $slot = $saveSlotService->normalizeStoryProgression($slot);
            $day = $storyService->buildDayPayload($slot, $validated);
            if (($validated['startAtOpening'] ?? false) && ! $day['orderOnlyRetry'] && ! $day['cutsceneOnlyRetry']) {
                $state = $slot->state_json ?? SaveSlot::defaultStateJson();
                $state['shiftClock'] = ['openingId' => (string) Str::uuid(), 'elapsedMs' => 0, 'ticketId' => null];
                $slot->update(['state_json' => $state]);
            }

            return [$slot, $day];
        });

        if (! $dayPayload['orderOnlyRetry'] && ! $dayPayload['cutsceneOnlyRetry']) {
            $dayPayload['clock'] = $slot->state_json['shiftClock'] ?? null;
            $served = $slot->state_json['serviceGuests'] ?? [];
            $dayPayload['orders'] = array_values(array_filter($dayPayload['orders'],
                fn (array $o): bool => ! in_array($o['characterId'], $served, true)));
            if (in_array('dispatch', $served, true)) {
                $dayPayload['pendingDeliveryOrder'] = null;
            }
        }

        $claimedSet = array_flip($slot->state_json['claimedDailyQuests'] ?? []);
        if (! empty($dayPayload['dailyQuests'])) {
            $totals = $slot->state_json['serviceStats'] ?? [];
            $dayPayload['dailyQuests'] = array_map(static function (array $q) use ($claimedSet, $totals): array {
                $q['progress'] = min($q['target'], $totals[$q['kind']] ?? 0);
                if (isset($claimedSet[$q['id']])) {
                    $q['claimed'] = true;
                    $q['progress'] = $q['target'];
                }

                return $q;
            }, $dayPayload['dailyQuests']);
        }

        return $this->jsonWithDeviceCookie([
            'dayData' => $dayPayload,
            'state' => $saveSlotService->slotToClientState($slot),
        ], $profile);
    }

    public function checkpointClock(Request $request, SaveSlotService $saves): JsonResponse
    {
        $input = $request->validate([
            'day' => ['required', 'integer', 'min:1'],
            'slotNumber' => ['required', 'integer', 'between:1,3'],
            'generation' => ['required', 'string', 'max:64'],
            'elapsedMs' => ['required', 'integer', 'between:0,360000'],
            'openingId' => ['nullable', 'string', 'max:64'],
            'ticketId' => ['nullable', 'string', 'max:80'],
        ]);
        $profile = $this->resolveProfile($request, $saves);
        DB::transaction(function () use ($profile, $input): void {
            $slot = SaveSlot::where('player_profile_id', $profile->id)
                ->where('slot_number', $input['slotNumber'])->lockForUpdate()->firstOrFail();
            $state = $slot->state_json ?? [];
            if ($slot->current_day !== (int) $input['day']
                || (string) ($state['saveGeneration'] ?? $slot->id) !== $input['generation']
                || ($state['shiftClock']['openingId'] ?? null) !== ($input['openingId'] ?? null)
                || ($state['shiftClock']['elapsedMs'] ?? 0) > $input['elapsedMs']) {
                return;
            }
            $state['shiftClock'] = [
                'openingId' => $input['openingId'] ?? null,
                'elapsedMs' => $input['elapsedMs'],
                'ticketId' => $input['ticketId'] ?? null,
            ];
            $slot->state_json = $state;
            $slot->save();
        });

        return response()->json(['success' => true]);
    }

    public function recordStoryChoice(
        Request $request,
        SaveSlotService $saveSlotService,
        GameCatalogService $catalog,
    ): JsonResponse {
        $validated = $request->validate([
            'chapterNumber' => ['required', 'integer', 'min:1'],
            'choicePoints' => ['required', 'integer', 'min:0', 'max:35'],
            'beatId' => ['nullable', 'string', 'max:80'],
            'characterId' => ['nullable', 'string', 'max:64'],
            'affinityDelta' => ['sometimes', 'integer', 'min:-20', 'max:30'],
        ]);

        $profile = $this->resolveProfile($request, $saveSlotService);
        $activeSlot = $saveSlotService->activeSlot($profile);

        [$updatedSlot, $unlockQueue] = DB::transaction(function () use ($activeSlot, $validated, $saveSlotService, $catalog): array {
            $slot = SaveSlot::where('id', $activeSlot->id)->lockForUpdate()->firstOrFail();
            $state = $slot->state_json ?? SaveSlot::defaultStateJson();

            $chNum = (int) $validated['chapterNumber'];
            $pts = (int) $validated['choicePoints'];
            $beatId = $validated['beatId'] ?? null;

            $choiceMap = $state['chapterChoicePoints'] ?? [];
            $prev = (int) ($choiceMap[(string) $chNum] ?? 0);
            $beatMap = $state['beatChoiceScores'] ?? [];

            if ($beatId !== null && $beatId !== '') {
                $prevBeat = (int) ($beatMap[$beatId] ?? 0);
                if ($pts > $prevBeat) {
                    $beatMap[$beatId] = $pts;
                }
                $ch = $catalog->chapters()->get($chNum);
                if ($ch !== null) {
                    $beatSum = 0;
                    foreach ($ch->beats as $b) {
                        $beatSum += (int) ($beatMap[$b->id] ?? 0);
                    }
                    $next = min(30, max(0, max($beatSum, $prev)));
                } else {
                    $next = min(30, max(0, max($pts, $prev)));
                }
            } else {
                $next = min(30, max(0, $prev + $pts));
            }

            $choiceMap[(string) $chNum] = $next;
            $state['chapterChoicePoints'] = $choiceMap;
            $state['beatChoiceScores'] = $beatMap;

            $unlockQueue = [];
            $charId = $validated['characterId'] ?? null;
            $affDelta = (int) ($validated['affinityDelta'] ?? 0);
            if ($charId !== null && $charId !== '' && $charId !== 'owner' && $affDelta !== 0) {
                $affMap = $state['characterAffinity'] ?? ['nonno_bruno' => 10];
                $affMap[$charId] = min(100, max(0, (int) ($affMap[$charId] ?? 0) + $affDelta));
                $state['characterAffinity'] = $affMap;
                $slot->state_json = $state;
                $saveSlotService->evaluateLoyaltyMilestones($slot, $charId, $unlockQueue);
            } else {
                $slot->state_json = $state;
            }

            $saveSlotService->syncNormalizedTables($slot, 'chapter_choice', "ch{$chNum}:{$next}");

            return [$slot->fresh() ?? $slot, $unlockQueue];
        });

        return $this->jsonWithDeviceCookie([
            'state' => $saveSlotService->slotToClientState($updatedSlot),
            'unlocks' => $unlockQueue,
        ], $profile);
    }

    public function completeStoryBeat(Request $request, SaveSlotService $saveSlotService): JsonResponse
    {
        $validated = $request->validate([
            'beatId' => ['required', 'string', 'max:80'],
        ]);

        $profile = $this->resolveProfile($request, $saveSlotService);
        $activeSlot = $saveSlotService->activeSlot($profile);

        $updatedSlot = DB::transaction(function () use ($activeSlot, $validated, $saveSlotService): SaveSlot {
            $slot = SaveSlot::where('id', $activeSlot->id)->lockForUpdate()->firstOrFail();
            $state = $slot->state_json ?? SaveSlot::defaultStateJson();

            $beats = $state['completedStoryBeats'] ?? [];
            if (! in_array($validated['beatId'], $beats, true)) {
                $beats[] = $validated['beatId'];
                $state['completedStoryBeats'] = $beats;
                $slot->state_json = $state;
                $saveSlotService->syncNormalizedTables($slot, 'story_beat', $validated['beatId']);
            }

            return $slot->fresh() ?? $slot;
        });

        return $this->jsonWithDeviceCookie([
            'state' => $saveSlotService->slotToClientState($updatedSlot),
        ], $profile);
    }

    public function finalizeChapterMastery(
        Request $request,
        SaveSlotService $saveSlotService,
        GameCatalogService $catalog,
        StoryProgressionService $storyService,
    ): JsonResponse {
        $profile = $this->resolveProfile($request, $saveSlotService);
        $activeSlot = $saveSlotService->activeSlot($profile);

        $result = DB::transaction(function () use ($activeSlot, $saveSlotService, $catalog, $storyService): array {
            $slot = SaveSlot::where('id', $activeSlot->id)->lockForUpdate()->firstOrFail();
            $storyDay = (int) $slot->current_day - (int) $slot->story_day_offset;

            if ($storyDay > GameCatalogService::TOTAL_STORY_DAYS || $catalog->chapters()->isEmpty()) {
                return [
                    'finalized' => false,
                    'slot' => $slot,
                    'unlocks' => [],
                    'tutorials' => [],
                ];
            }

            $activeCh = $catalog->chapterForDay($storyDay);
            $state = $slot->state_json ?? SaveSlot::defaultStateJson();
            $chNum = (int) ($activeCh?->chapter_number ?? 1);
            $completed = $state['completedChapters'] ?? [];
            $retryUnlocked = $state['chapterRetryUnlocked'] ?? [];

            if ($activeCh === null || in_array($chNum, $completed, true) || ! in_array($chNum, $retryUnlocked, true)) {
                return [
                    'finalized' => false,
                    'slot' => $slot,
                    'unlocks' => [],
                    'tutorials' => [],
                ];
            }

            $choicePts = $state['chapterChoicePoints'] ?? [];
            $orderPts = $state['chapterStoryOrderPoints'] ?? [];
            $hasChoices = $activeCh->beats->contains(fn ($b): bool => collect($b->lines_json ?? [])->contains(fn (array $l): bool => ! empty($l['choices'])));
            $hasOrder = $activeCh->beats->contains(fn ($b): bool => $b->featured_order_json !== null);

            if (! $hasChoices && (int) ($choicePts[(string) $chNum] ?? 0) < 30) {
                $choicePts[(string) $chNum] = 30;
            }
            if (! $hasOrder && (int) ($orderPts[(string) $chNum] ?? 0) < 35) {
                $orderPts[(string) $chNum] = 35;
            }
            $state['chapterChoicePoints'] = $choicePts;
            $state['chapterStoryOrderPoints'] = $orderPts;
            $slot->state_json = $state;

            if ($storyService->chapterMasteryPct($slot, $chNum) < 100) {
                return [
                    'finalized' => false,
                    'slot' => $slot,
                    'unlocks' => [],
                    'tutorials' => [],
                ];
            }

            $completed[] = $chNum;
            $retryUnlocked = array_values(array_filter($retryUnlocked, static fn (int $n): bool => $n !== $chNum));
            $nextOffset = (int) $slot->story_day_offset - 1;
            $nextStoryDay = (int) $slot->current_day - $nextOffset;
            $nextCh = $catalog->chapterForDay($nextStoryDay)?->chapter_number ?? $chNum;

            $state['completedChapters'] = array_values(array_unique($completed));
            $state['chapterRetryUnlocked'] = $retryUnlocked;

            $slot->story_day_offset = $nextOffset;
            $slot->current_chapter = (int) $nextCh;
            $slot->coins += (int) $activeCh->reward_coins;
            $slot->gems += (int) $activeCh->reward_gems;
            $slot->state_json = $state;

            $unlockQueue = [
                [
                    'category' => "Chapter {$chNum} Mastered 100%!",
                    'title' => $activeCh->title,
                    'subtitle' => $activeCh->unlock_summary ?? '',
                    'assetPath' => 'assets/images/branding/app_icon.webp',
                    'bonusCoins' => (int) $activeCh->reward_coins,
                    'bonusGems' => (int) $activeCh->reward_gems,
                ],
            ];
            $tutorialQueue = [];
            $saveSlotService->evaluateIngredientAndRecipeUnlocks($slot, $unlockQueue, $tutorialQueue);
            $saveSlotService->syncNormalizedTables($slot, 'chapter_retry_mastered', "ch{$chNum}");

            return [
                'finalized' => true,
                'slot' => $slot->fresh() ?? $slot,
                'unlocks' => $unlockQueue,
                'tutorials' => $tutorialQueue,
            ];
        });

        return $this->jsonWithDeviceCookie([
            'finalized' => $result['finalized'],
            'state' => $saveSlotService->slotToClientState($result['slot']),
            'unlocks' => $result['unlocks'],
            'tutorials' => $result['tutorials'],
        ], $profile);
    }

    public function completeOrder(
        Request $request,
        SaveSlotService $saveSlotService,
        EffectiveShopPerksService $perksService,
        OrderGraderService $grader,
        GameCatalogService $catalog,
        StoryProgressionService $storyService,
    ): JsonResponse {
        $validated = $request->validate([
            'serviceDay' => ['sometimes', 'integer', 'min:1'],
            'submissionId' => ['nullable', 'string', 'max:64'],
            'order' => ['required', 'array'],
            'order.id' => ['required', 'string', 'max:80'],
            'order.characterId' => ['required', 'string', 'max:64'],
            'order.isStoryOrder' => ['sometimes', 'boolean'],
            'order.isVipCritic' => ['sometimes', 'boolean'],
            'order.dietaryTag' => ['nullable', 'string', 'max:32'],
            'order.sideItemId' => ['nullable', 'string', 'max:64'],
            'order.pizzas' => ['required', 'array', 'min:1', 'max:4'],
            'builtPizzas' => ['required', 'array', 'max:4'],
            'patienceRemainingRatio' => ['required', 'numeric', 'min:0', 'max:1'],
            'ingredientSpend' => ['required', 'integer', 'min:0', 'max:500'],
            'isDelivery' => ['sometimes', 'boolean'],
            'weatherTipBonus' => ['sometimes', 'numeric', 'min:0', 'max:1'],
            'packedSideId' => ['nullable', 'string', 'max:64'],
            'isRushHour' => ['sometimes', 'boolean'],
            'hearthStokeBonus' => ['sometimes', 'numeric', 'min:0', 'max:0.06'],
        ]);

        $profile = $this->resolveProfile($request, $saveSlotService);
        $activeSlot = $saveSlotService->activeSlot($profile);

        $order = $validated['order'];
        $order['pizzas'] = array_map(static function (array $p): array {
            $p['basePay'] = min(65, max(8, (int) ($p['basePay'] ?? 18)));

            return $p;
        }, $order['pizzas']);

        $isDelivery = (bool) ($validated['isDelivery'] ?? false);
        $submissionId = isset($validated['submissionId']) && is_string($validated['submissionId'])
            ? trim($validated['submissionId'])
            : '';

        $result = DB::transaction(function () use (
            $activeSlot,
            $order,
            $validated,
            $isDelivery,
            $submissionId,
            $saveSlotService,
            $perksService,
            $grader,
            $catalog,
            $storyService,
        ): array {
            $slot = SaveSlot::where('id', $activeSlot->id)->lockForUpdate()->firstOrFail();
            $perks = $perksService->fromSlot($slot);
            $weather = $storyService->weatherForDay((int) $slot->current_day);
            $weatherTipBonus = (float) ($weather['tipMultiplierBonus'] ?? 0.0);
            $tipMult = (float) $perks['tipMultiplier'] + $weatherTipBonus;

            $packedSideId = isset($validated['packedSideId']) && is_string($validated['packedSideId'])
                ? trim($validated['packedSideId'])
                : null;
            $isRushHour = (bool) ($validated['isRushHour'] ?? false);
            $hearthStokeBonus = (float) ($validated['hearthStokeBonus'] ?? 0.0);

            $grade = $grader->gradeOrder(
                order: $order,
                builtPizzas: $validated['builtPizzas'],
                patienceRemainingRatio: (float) $validated['patienceRemainingRatio'],
                tipMultiplier: $tipMult,
                currentPerfectStreak: (int) $slot->current_perfect_streak,
                ovenSweetSpotBonus: (float) $perks['ovenSweetSpotBonus'] + $hearthStokeBonus,
                brushRadius: (float) $perks['ladleBrushRadius'],
                packedSideId: $packedSideId,
                isRushHour: $isRushHour,
            );

            $state = $slot->state_json ?? SaveSlot::defaultStateJson();
            $recentSubs = $state['recentOrderSubmissions'] ?? [];
            if ($submissionId !== '' && in_array($submissionId, $recentSubs, true)) {
                return [
                    'slot' => $slot,
                    'grade' => $grade,
                    'boostedCoins' => (int) round($grade['coinsEarned'] * $perks['craftPayMultiplier']),
                    'discountedSpend' => min(24, max(1, (int) round((int) $validated['ingredientSpend'] * $perks['ingredientCostMultiplier']))),
                    'xpGain' => (int) round($grade['xpEarned'] * $perks['xpMultiplier']),
                    'deliveryGemBonus' => ($isDelivery && $grade['outcome'] === 'perfect') ? 1 : 0,
                    'vipGemBonus' => 0,
                    'viralBuzzGranted' => false,
                    'unlocks' => [],
                    'tutorials' => [],
                ];
            }

            if ($submissionId !== '') {
                $recentSubs[] = $submissionId;
                if (count($recentSubs) > 60) {
                    array_shift($recentSubs);
                }
                $state['recentOrderSubmissions'] = $recentSubs;
            }

            abort_if(isset($validated['serviceDay']) && (int) $validated['serviceDay'] !== (int) $slot->current_day, 422, 'This shift has already closed.');
            $visitor = $order['characterId'];
            $storyDay = (int) $slot->current_day - (int) $slot->story_day_offset;
            $character = $catalog->characters()->get($visitor);
            abort_if($character && $character->unlock_day > $storyDay, 422, 'This neighbor has not arrived on Maple Street yet.');
            $served = $state['serviceGuests'] ?? [];
            $chapterReplay = str_starts_with($order['id'], 'story_')
                && in_array((int) $slot->current_chapter, $state['chapterRetryUnlocked'] ?? [], true);
            abort_if(in_array($visitor, $served, true) && ! $chapterReplay, 422, 'This customer has already been served today.');
            $state['serviceGuests'] = array_values(array_unique([...$served, $visitor]));

            $boostedCoins = (int) round($grade['coinsEarned'] * $perks['craftPayMultiplier']);
            $discountedSpend = min(24, max(1, (int) round((int) $validated['ingredientSpend'] * $perks['ingredientCostMultiplier'])));
            abort_if($discountedSpend > ($state['pantryUnits'] ?? 100), 422, 'Restock the pantry to serve this ticket.');
            $earned = $boostedCoins + (int) $grade['tipEarned'];
            $xpGain = (int) round($grade['xpEarned'] * $perks['xpMultiplier']);
            $pizzaCount = count($order['pizzas']);

            $nextStreak = $grade['outcome'] === 'perfect' ? ((int) $slot->current_perfect_streak + 1) : 0;
            $bestStreak = max($nextStreak, (int) $slot->best_perfect_streak);
            $servedInFever = ((int) $slot->current_perfect_streak >= 3) || ($nextStreak >= 3);
            $nextFeverPies = $servedInFever ? ((int) $slot->fever_pies_served + $pizzaCount) : (int) $slot->fever_pies_served;
            $nextFastRush = ($grade['outcome'] === 'perfect' && $grade['patienceRatio'] >= 0.75)
                ? ((int) $slot->fast_rush_orders + 1)
                : (int) $slot->fast_rush_orders;

            $charId = $order['characterId'];
            if ($character !== null) {
                $affMap = $state['characterAffinity'] ?? ['nonno_bruno' => 10];
                $affDelta = $grade['outcome'] === 'perfect' ? 4 : ($grade['outcome'] === 'acceptable' ? 2 : -1);
                $affMap[$charId] = min(100, max(0, (int) ($affMap[$charId] ?? 0) + $affDelta));
                $state['characterAffinity'] = $affMap;
            }

            $activeCh = (int) ($catalog->chapterForDay($storyDay)?->chapter_number ?? $slot->current_chapter);

            if ($storyDay <= GameCatalogService::TOTAL_STORY_DAYS) {
                if ($grade['outcome'] === 'perfect') {
                    $chPerf = $state['chapterPerfectPies'] ?? [];
                    $chPerf[(string) $activeCh] = (int) ($chPerf[(string) $activeCh] ?? 0) + $pizzaCount;
                    $state['chapterPerfectPies'] = $chPerf;
                }
                $isStoryOrder = (bool) ($order['isStoryOrder'] ?? false) || str_starts_with($order['id'], 'story_');
                $chOrderPts = $state['chapterStoryOrderPoints'] ?? [];
                if ($isStoryOrder) {
                    $attempted = $state['attemptedStoryOrders'] ?? [];
                    if (! in_array($order['id'], $attempted, true)) {
                        $attempted[] = $order['id'];
                    }
                    $state['attemptedStoryOrders'] = $attempted;
                    $pts = $grade['outcome'] === 'perfect' ? 35 : ($grade['outcome'] === 'acceptable' ? 22 : 0);
                    if ($grade['outcome'] === 'perfect') {
                        $perfOrders = $state['perfectStoryOrders'] ?? [];
                        if (! in_array($order['id'], $perfOrders, true)) {
                            $perfOrders[] = $order['id'];
                        }
                        $state['perfectStoryOrders'] = $perfOrders;
                    }
                    $prevPts = (int) ($chOrderPts[(string) $activeCh] ?? 0);
                    if ($pts > $prevPts) {
                        $chOrderPts[(string) $activeCh] = $pts;
                        $state['chapterStoryOrderPoints'] = $chOrderPts;
                    }
                } elseif ($grade['outcome'] === 'perfect' && (int) ($chOrderPts[(string) $activeCh] ?? 0) > 0 && (int) ($chOrderPts[(string) $activeCh] ?? 0) < 35) {
                    $chOrderPts[(string) $activeCh] = min(35, (int) ($chOrderPts[(string) $activeCh] ?? 0) + 13);
                    $state['chapterStoryOrderPoints'] = $chOrderPts;
                }
            }

            $level = (int) $slot->chef_level;
            $xp = (int) $slot->chef_xp + $xpGain;
            $leveledUp = [];
            while ($level < 99 && $xp >= GameCatalogService::xpNeededForLevel($level)) {
                $xp -= GameCatalogService::xpNeededForLevel($level);
                $level++;
                $leveledUp[] = $level;
            }

            $deliveryGemBonus = ($isDelivery && $grade['outcome'] === 'perfect') ? 1 : 0;
            $vipGemBonus = ((bool) ($order['isVipCritic'] ?? false) && $grade['outcome'] !== 'failed') ? 2 : 0;
            if ($vipGemBonus > 0) {
                $state['viralBuzzDay'] = (int) $slot->current_day + 1;
            }

            $state['pantryUnits'] = max(0, ($state['pantryUnits'] ?? 100) - $discountedSpend);
            $totals = $state['serviceStats'] ?? [];
            foreach ([
                'serveOrders' => 1,
                'perfectOrders' => (int) ($grade['outcome'] === 'perfect'),
                'earnTips' => $grade['tipEarned'],
                'serveDelivery' => (int) ($isDelivery && $grade['outcome'] !== 'failed'),
            ] as $key => $delta) {
                $totals[$key] = ($totals[$key] ?? 0) + $delta;
            }
            $state['serviceStats'] = $totals;
            $slot->has_started = true;
            $slot->is_empty = false;
            $slot->coins = min(9999999, max(0, (int) $slot->coins + $earned));
            $slot->gems = min(999999, (int) $slot->gems + $deliveryGemBonus + $vipGemBonus);
            $slot->chef_level = $level;
            $slot->chef_xp = $xp;
            $slot->total_pizzas_served += $pizzaCount;
            $slot->total_orders_served += 1;
            $slot->current_perfect_streak = $nextStreak;
            $slot->best_perfect_streak = $bestStreak;
            $slot->lifetime_coins_earned += $earned;
            $slot->fever_pies_served = $nextFeverPies;
            $slot->fast_rush_orders = $nextFastRush;
            $slot->state_json = $state;

            $unlockQueue = [];
            $tutorialQueue = [];
            if ($vipGemBonus > 0) {
                $unlockQueue[] = [
                    'category' => 'VIP Critic Rave Review!',
                    'title' => 'Viral Buzz Tomorrow (+25% Tips)',
                    'subtitle' => 'Maple Street foodies loved the review! Expect +25% tips all next shift.',
                    'assetPath' => 'assets/images/ui/icon_star.webp',
                    'bonusCoins' => 0,
                    'bonusGems' => $vipGemBonus,
                ];
            }
            foreach ($leveledUp as $lv) {
                $lvCoins = 12 + min(18, max(1, $lv));
                $unlockQueue[] = [
                    'category' => 'Chef Level Up',
                    'title' => "Reached Chef Level {$lv}!",
                    'subtitle' => 'Your baking craft is growing on Maple Street.',
                    'assetPath' => 'assets/images/characters/main_chef_happy.webp',
                    'bonusCoins' => $lvCoins,
                    'bonusGems' => 1,
                ];
                $slot->coins += $lvCoins;
                $slot->gems += 1;
            }

            $saveSlotService->evaluateLoyaltyMilestones($slot, $charId, $unlockQueue);
            $saveSlotService->evaluateIngredientAndRecipeUnlocks($slot, $unlockQueue, $tutorialQueue);
            $saveSlotService->syncNormalizedTables($slot, 'order_complete', "{$order['id']}:{$grade['outcome']}");

            return [
                'slot' => $slot->fresh() ?? $slot,
                'grade' => $grade,
                'boostedCoins' => $boostedCoins,
                'discountedSpend' => $discountedSpend,
                'xpGain' => $xpGain,
                'deliveryGemBonus' => $deliveryGemBonus,
                'vipGemBonus' => $vipGemBonus,
                'viralBuzzGranted' => $vipGemBonus > 0,
                'unlocks' => $unlockQueue,
                'tutorials' => $tutorialQueue,
            ];
        });

        return $this->jsonWithDeviceCookie([
            'state' => $saveSlotService->slotToClientState($result['slot']),
            'grade' => $result['grade'],
            'boostedCoins' => $result['boostedCoins'],
            'discountedSpend' => $result['discountedSpend'],
            'xpGain' => $result['xpGain'],
            'deliveryGemBonus' => $result['deliveryGemBonus'],
            'vipGemBonus' => $result['vipGemBonus'],
            'viralBuzzGranted' => $result['viralBuzzGranted'],
            'unlocks' => $result['unlocks'],
            'tutorials' => $result['tutorials'],
        ], $profile);
    }

    public function claimDailyQuest(
        Request $request,
        SaveSlotService $saveSlotService,
        StoryProgressionService $storyService,
    ): JsonResponse {
        $validated = $request->validate([
            'questId' => ['required', 'string', 'max:80'],
            'rewardCoins' => ['sometimes', 'integer', 'min:0', 'max:500'],
            'rewardGems' => ['sometimes', 'integer', 'min:0', 'max:50'],
        ]);

        $profile = $this->resolveProfile($request, $saveSlotService);
        $activeSlot = $saveSlotService->activeSlot($profile);
        $questId = $validated['questId'];

        $result = DB::transaction(function () use ($activeSlot, $questId, $saveSlotService, $storyService): array {
            $slot = SaveSlot::where('id', $activeSlot->id)->lockForUpdate()->firstOrFail();
            $todayQuests = $storyService->questsForDay((int) $slot->current_day);

            $matchedQuest = null;
            foreach ($todayQuests as $q) {
                if (($q['id'] ?? '') === $questId) {
                    $matchedQuest = $q;
                    break;
                }
            }

            if ($matchedQuest === null) {
                return ['error' => 'Invalid or expired daily quest.', 'status' => 422];
            }

            $state = $slot->state_json ?? SaveSlot::defaultStateJson();
            $claimed = $state['claimedDailyQuests'] ?? [];
            if (in_array($questId, $claimed, true)) {
                return ['error' => 'This quest reward has already been claimed.', 'status' => 422];
            }

            if (($state['serviceStats'][$matchedQuest['kind']] ?? 0) < $matchedQuest['target']) {
                return ['error' => 'Finish this quest before collecting its reward.', 'status' => 422];
            }
            $coins = (int) ($matchedQuest['rewardCoins'] ?? 0);
            $gems = (int) ($matchedQuest['rewardGems'] ?? 0);

            $claimed[] = $questId;
            if (count($claimed) > 40) {
                array_shift($claimed);
            }
            $state['claimedDailyQuests'] = $claimed;

            $slot->coins = min(9999999, (int) $slot->coins + $coins);
            $slot->gems = min(999999, (int) $slot->gems + $gems);
            $slot->lifetime_coins_earned += $coins;
            $slot->state_json = $state;
            $saveSlotService->syncNormalizedTables($slot, 'bonus_reward', $questId);

            return [
                'slot' => $slot->fresh() ?? $slot,
                'rewardCoins' => $coins,
                'rewardGems' => $gems,
            ];
        });

        if (isset($result['error'])) {
            return response()->json(['message' => $result['error']], $result['status']);
        }

        return $this->jsonWithDeviceCookie([
            'state' => $saveSlotService->slotToClientState($result['slot']),
            'rewardCoins' => $result['rewardCoins'],
            'rewardGems' => $result['rewardGems'],
        ], $profile);
    }

    public function completeDay(
        Request $request,
        SaveSlotService $saveSlotService,
        GameCatalogService $catalog,
        StoryProgressionService $storyService,
    ): JsonResponse {
        $validated = $request->validate([
            'summary' => ['required', 'array'],
            'summary.day' => ['required', 'integer', 'min:1'],
            'summary.ordersServed' => ['required', 'integer', 'min:0'],
            'summary.perfectOrders' => ['required', 'integer', 'min:0'],
            'summary.salesCoins' => ['required', 'integer', 'min:0'],
            'summary.tipCoins' => ['required', 'integer', 'min:0'],
            'summary.ingredientCost' => ['required', 'integer', 'min:0'],
            'summary.rentCost' => ['sometimes', 'integer', 'min:0'],
            'summary.xpGained' => ['required', 'integer', 'min:0'],
            'summary.tossedPizzas' => ['sometimes', 'integer', 'min:0'],
            'summary.reviews' => ['sometimes', 'array'],
            'summary.autoClaimQuestIds' => ['sometimes', 'array', 'max:10'],
            'summary.autoClaimQuestIds.*' => ['string', 'max:80'],
        ]);

        $profile = $this->resolveProfile($request, $saveSlotService);
        $activeSlot = $saveSlotService->activeSlot($profile);

        $result = DB::transaction(function () use ($activeSlot, $validated, $saveSlotService, $catalog, $storyService): array {
            $slot = SaveSlot::where('id', $activeSlot->id)->lockForUpdate()->firstOrFail();
            $summary = $validated['summary'];
            $state = $slot->state_json ?? SaveSlot::defaultStateJson();

            if ((int) $summary['day'] !== (int) $slot->current_day) {
                $existingSummary = null;
                foreach (($state['recentDays'] ?? []) as $dayRow) {
                    if ((int) ($dayRow['day'] ?? 0) === (int) $summary['day']) {
                        $existingSummary = $dayRow;
                    }
                }

                return [
                    'slot' => $slot,
                    'summary' => $existingSummary ?? $summary,
                    'unlocks' => [],
                    'tutorials' => [],
                ];
            }

            $completedDay = (int) $slot->current_day;
            $rentPaid = GameCatalogService::DAILY_RENT_BASE + min(18, intdiv($completedDay, 3));
            $summary['rentCost'] = $rentPaid;
            $summary['ingredientCost'] = $state['restockSpend'] ?? 0;
            $state['restockSpend'] = 0;
            $state['serviceGuests'] = [];
            unset($state['shiftClock']);

            // Auto-claim any completed, unclaimed daily quests from today
            $autoClaimIds = array_values(array_unique(array_filter(
                $summary['autoClaimQuestIds'] ?? [],
                static fn ($id): bool => is_string($id) && $id !== ''
            )));
            unset($summary['autoClaimQuestIds']);

            $todayQuests = $storyService->questsForDay($completedDay);
            $todayById = [];
            foreach ($todayQuests as $q) {
                if (! empty($q['id'])) {
                    $todayById[$q['id']] = $q;
                }
            }

            $claimedQuests = $state['claimedDailyQuests'] ?? [];
            $questCoins = 0;
            $questGems = 0;
            $autoClaimedQuests = [];

            foreach ($autoClaimIds as $qid) {
                if (! isset($todayById[$qid]) || in_array($qid, $claimedQuests, true)) {
                    continue;
                }
                $q = $todayById[$qid];
                if (($state['serviceStats'][$q['kind']] ?? 0) < $q['target']) {
                    continue;
                }
                $qc = (int) ($q['rewardCoins'] ?? 0);
                $qg = (int) ($q['rewardGems'] ?? 0);
                $claimedQuests[] = $qid;
                if (count($claimedQuests) > 40) {
                    array_shift($claimedQuests);
                }
                $questCoins += $qc;
                $questGems += $qg;
                $autoClaimedQuests[] = [
                    'id' => $qid,
                    'title' => (string) ($q['title'] ?? 'Daily Quest'),
                    'rewardCoins' => $qc,
                    'rewardGems' => $qg,
                ];
            }

            $state['serviceStats'] = [];
            $state['claimedDailyQuests'] = $claimedQuests;
            $summary['questCoins'] = $questCoins;
            $summary['questGems'] = $questGems;
            $summary['autoClaimedQuests'] = $autoClaimedQuests;

            $nextCoins = min(9999999, max(0, (int) $slot->coins - $rentPaid));

            $recentDays = $state['recentDays'] ?? [];
            $recentDays[] = $summary;
            if (count($recentDays) > 40) {
                array_shift($recentDays);
            }
            $state['recentDays'] = $recentDays;

            $nextDay = $completedDay + 1;
            $storyDay = $completedDay - (int) $slot->story_day_offset;
            $activeCh = $catalog->chapterForDay($storyDay);

            $completedChapters = $state['completedChapters'] ?? [];
            $choicePts = $state['chapterChoicePoints'] ?? [];
            $orderPts = $state['chapterStoryOrderPoints'] ?? [];
            $completedBeats = $state['completedStoryBeats'] ?? [];
            $retryUnlocked = $state['chapterRetryUnlocked'] ?? [];
            $nextStoryOffset = (int) $slot->story_day_offset;
            $bonusCoins = 0;
            $bonusGems = 0;
            $unlockQueue = [];
            $tutorialQueue = [];

            DB::table('save_slot_garden_plots')
                ->where('save_slot_id', $slot->id)
                ->whereNotNull('crop_id')
                ->where('growth_stage', '<', 3)
                ->increment('growth_stage');

            if ($activeCh !== null && $storyDay <= GameCatalogService::TOTAL_STORY_DAYS) {
                $chNum = (int) $activeCh->chapter_number;
                $hasChoices = $activeCh->beats->contains(fn ($b): bool => collect($b->lines_json ?? [])->contains(fn (array $l): bool => ! empty($l['choices'])));
                if (! $hasChoices) {
                    $choicePts[(string) $chNum] = 30;
                } elseif (
                    $activeCh->beats->every(fn ($b): bool => in_array($b->id, $completedBeats, true))
                    && (int) ($choicePts[(string) $chNum] ?? 0) === 0
                ) {
                    $choicePts[(string) $chNum] = 30;
                }

                $hasFeaturedOrder = $activeCh->beats->contains(fn ($b): bool => $b->featured_order_json !== null);
                if (! $hasFeaturedOrder) {
                    $orderPts[(string) $chNum] = 35;
                }

                $state['chapterChoicePoints'] = $choicePts;
                $state['chapterStoryOrderPoints'] = $orderPts;
                $slot->state_json = $state;

                $todayUnfinished = $activeCh->beats->contains(fn ($b): bool => $b->trigger_day <= $storyDay
                    && (! in_array($b->id, $completedBeats, true)
                        || ($b->featured_order_json && ! in_array($b->featured_order_json['id'], $state['attemptedStoryOrders'] ?? [], true))));
                if ($todayUnfinished) {
                    $nextStoryOffset++;
                } elseif ($storyDay >= $activeCh->end_day && ! in_array($chNum, $completedChapters, true)) {
                    if ($storyService->chapterMasteryPct($slot, $chNum) >= 100) {
                        $completedChapters[] = $chNum;
                        $retryUnlocked = array_values(array_filter($retryUnlocked, static fn (int $n): bool => $n !== $chNum));
                        $bonusCoins += (int) $activeCh->reward_coins;
                        $bonusGems += (int) $activeCh->reward_gems;
                        $unlockQueue[] = [
                            'category' => "Chapter {$chNum} Mastered 100%!",
                            'title' => $activeCh->title,
                            'subtitle' => $activeCh->unlock_summary ?? '',
                            'assetPath' => 'assets/images/branding/app_icon.webp',
                            'bonusCoins' => (int) $activeCh->reward_coins,
                            'bonusGems' => (int) $activeCh->reward_gems,
                        ];
                    } else {
                        $nextStoryOffset = $nextDay - (int) $activeCh->end_day;
                        if (! in_array($chNum, $retryUnlocked, true)) {
                            $retryUnlocked[] = $chNum;
                        }
                    }
                }
            }

            $nextZeroWaste = ((int) $summary['ordersServed'] > 0 && (int) ($summary['tossedPizzas'] ?? 0) === 0)
                ? ((int) $slot->zero_waste_days_streak + 1)
                : 0;
            $bestZeroWaste = max($nextZeroWaste, (int) $slot->best_zero_waste_streak);

            $nextStoryDay = $nextDay - $nextStoryOffset;
            $nextChapter = (int) ($catalog->chapterForDay($nextStoryDay)?->chapter_number ?? $slot->current_chapter);

            $state['completedChapters'] = array_values(array_unique($completedChapters));
            $state['chapterRetryUnlocked'] = array_values(array_unique($retryUnlocked));

            $slot->current_day = $nextDay;
            $slot->story_day_offset = $nextStoryOffset;
            $slot->current_chapter = $nextChapter;
            $slot->coins = min(9999999, $nextCoins + $bonusCoins + $questCoins);
            $slot->gems = min(999999, (int) $slot->gems + $bonusGems + $questGems);
            $slot->lifetime_coins_earned += $questCoins;
            $slot->zero_waste_days_streak = $nextZeroWaste;
            $slot->best_zero_waste_streak = $bestZeroWaste;
            $slot->state_json = $state;

            $seen = array_flip($state['seenTutorials'] ?? []);
            if ($nextDay === 3 && ! isset($seen['tut_staff_unlock'])) {
                $tutorialQueue[] = [
                    'id' => 'tut_staff_unlock',
                    'badge' => 'New Feature Unlocked',
                    'title' => 'Hire Kitchen Assistants!',
                    'body' => 'Milo the Dough & Base Helper is now available in the Staff screen! Assistants help coat bases, track toppings, guard the brick oven, and pour drinks for waiting guests.',
                    'tipLine' => 'Visit Hire Staff anytime from the Main Menu or Morning screen.',
                    'assetPath' => 'assets/images/characters/staff_milo.webp',
                ];
            }

            $saveSlotService->evaluateIngredientAndRecipeUnlocks($slot, $unlockQueue, $tutorialQueue);
            $saveSlotService->syncNormalizedTables($slot, 'day_complete', "Day {$completedDay} -> Day {$nextDay}", $summary);

            return [
                'slot' => $slot->fresh() ?? $slot,
                'summary' => $summary,
                'unlocks' => $unlockQueue,
                'tutorials' => $tutorialQueue,
            ];
        });

        return $this->jsonWithDeviceCookie([
            'state' => $saveSlotService->slotToClientState($result['slot']),
            'slots' => $saveSlotService->listSlotSummaries($profile),
            'summary' => $result['summary'],
            'unlocks' => $result['unlocks'],
            'tutorials' => $result['tutorials'],
        ], $profile);
    }

    public function markTutorialSeen(Request $request, SaveSlotService $saveSlotService): JsonResponse
    {
        $validated = $request->validate([
            'tutorialId' => ['required', 'string', 'max:80'],
        ]);

        $profile = $this->resolveProfile($request, $saveSlotService);
        $activeSlot = $saveSlotService->activeSlot($profile);

        $updatedSlot = DB::transaction(function () use ($activeSlot, $validated, $saveSlotService): SaveSlot {
            $slot = SaveSlot::where('id', $activeSlot->id)->lockForUpdate()->firstOrFail();
            $state = $slot->state_json ?? SaveSlot::defaultStateJson();

            $seen = $state['seenTutorials'] ?? [];
            if (! in_array($validated['tutorialId'], $seen, true)) {
                $seen[] = $validated['tutorialId'];
                $state['seenTutorials'] = $seen;
                $slot->state_json = $state;
                $saveSlotService->syncNormalizedTables($slot, 'tutorial_seen', $validated['tutorialId']);
            }

            return $slot->fresh() ?? $slot;
        });

        return $this->jsonWithDeviceCookie([
            'state' => $saveSlotService->slotToClientState($updatedSlot),
        ], $profile);
    }
}
