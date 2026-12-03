<?php

namespace App\Services;

use App\Models\Chapter;
use App\Models\SaveSlot;
use App\Models\StoryBeat;

class StoryProgressionService
{
    public function __construct(
        private readonly GameCatalogService $catalog,
        private readonly EffectiveShopPerksService $perksService,
    ) {}

    public function displayPlayerName(SaveSlot $slot): string
    {
        $name = trim((string) $slot->player_name);

        return $name === '' ? 'Chef' : $name;
    }

    public function displayPizzeriaName(SaveSlot $slot): string
    {
        $shop = trim((string) $slot->pizzeria_name);

        return $shop === '' ? 'Cozy Crust' : $shop;
    }

    public function personalizeText(string $raw, SaveSlot $slot): string
    {
        $player = $this->displayPlayerName($slot);
        $shop = $this->displayPizzeriaName($slot);
        $out = str_replace(
            ['{player}', '{{playerName}}', '{shop}', '{{pizzeriaName}}'],
            [$player, $player, $shop, $shop],
            $raw
        );
        if ($shop !== 'Cozy Crust') {
            $out = str_replace(['Cozy Crust', 'COZY CRUST'], [$shop, mb_strtoupper($shop)], $out);
        }

        return $out;
    }

    /**
     * @return array<string, mixed>
     */
    public function weatherForDay(int $day): array
    {
        $pool = [
            [
                'id' => 'sunny_market',
                'kind' => 'sunny',
                'title' => 'Sunny Maple Morning',
                'subtitle' => 'Clear blue skies bring cheerful neighborhood regulars.',
                'buffBadge' => '+8% Calm Guests',
                'tipMultiplierBonus' => 0.0,
                'patienceBonus' => 0.08,
                'featuredToppingId' => null,
                'featuredSauce' => null,
            ],
            [
                'id' => 'soccer_pepperoni',
                'kind' => 'breezy',
                'title' => 'Park Soccer Rush',
                'subtitle' => 'Local teams are craving hot pepperoni slices after practice!',
                'buffBadge' => '+18% Tips Today',
                'tipMultiplierBonus' => 0.18,
                'patienceBonus' => 0.0,
                'featuredToppingId' => 'pepperoni',
                'featuredSauce' => null,
            ],
            [
                'id' => 'rainy_garlic',
                'kind' => 'rainy',
                'title' => 'Rainy Cozy Drizzle',
                'subtitle' => 'Warm garlic pies and golden cheese comfort rainy-day guests.',
                'buffBadge' => '+15% Tips, +10% Calm',
                'tipMultiplierBonus' => 0.15,
                'patienceBonus' => 0.10,
                'featuredToppingId' => null,
                'featuredSauce' => 'whiteGarlic',
            ],
            [
                'id' => 'harvest_breeze',
                'kind' => 'sunny',
                'title' => 'Farmers Market Morning',
                'subtitle' => 'Fresh basil and garden produce draw generous neighborhood foodies.',
                'buffBadge' => '+14% Tips Today',
                'tipMultiplierBonus' => 0.14,
                'patienceBonus' => 0.0,
                'featuredToppingId' => 'basil',
                'featuredSauce' => null,
            ],
            [
                'id' => 'crisp_hearth',
                'kind' => 'crisp',
                'title' => 'Crisp Hearth Evening',
                'subtitle' => 'Brick oven heat smells amazing down the entire block!',
                'buffBadge' => '+20% Tips Today',
                'tipMultiplierBonus' => 0.20,
                'patienceBonus' => 0.0,
                'featuredToppingId' => null,
                'featuredSauce' => null,
            ],
            [
                'id' => 'block_festival',
                'kind' => 'festival',
                'title' => 'Maple Street Mini-Fair',
                'subtitle' => 'Street musicians fill the sidewalk and tip jars overflow.',
                'buffBadge' => '+24% Tips, +6% Calm',
                'tipMultiplierBonus' => 0.24,
                'patienceBonus' => 0.06,
                'featuredToppingId' => null,
                'featuredSauce' => null,
            ],
        ];

        if ($day <= 1) {
            return $pool[0];
        }

        return $pool[($day * 3 + 1) % count($pool)];
    }

    /**
     * @return list<array<string, mixed>>
     */
    public function questsForDay(int $day): array
    {
        $serveTarget = $day <= 2 ? 2 : ($day <= 8 ? 3 : 4);
        $perfectTarget = $day <= 3 ? 1 : ($day <= 12 ? 2 : 3);
        $tipTarget = 12 + min(40, $day * 2);

        $list = [
            [
                'id' => "dq_{$day}_serve",
                'kind' => 'serveOrders',
                'title' => "Serve {$serveTarget} orders today",
                'target' => $serveTarget,
                'rewardCoins' => 18 + min(24, $day),
                'rewardGems' => 1,
                'progress' => 0,
                'claimed' => false,
            ],
            [
                'id' => "dq_{$day}_perfect",
                'kind' => 'perfectOrders',
                'title' => "Nail {$perfectTarget} Perfect pies",
                'target' => $perfectTarget,
                'rewardCoins' => 24 + min(30, $day),
                'rewardGems' => 1,
                'progress' => 0,
                'claimed' => false,
            ],
        ];

        if ($day >= 3 && $day % 2 === 1) {
            $list[] = [
                'id' => "dq_{$day}_delivery",
                'kind' => 'serveDelivery',
                'title' => 'Complete 1 SliceDash order',
                'target' => 1,
                'rewardCoins' => 26 + min(30, $day),
                'rewardGems' => 2,
                'progress' => 0,
                'claimed' => false,
            ];
        } else {
            $list[] = [
                'id' => "dq_{$day}_tips",
                'kind' => 'earnTips',
                'title' => "Earn {$tipTarget} coins in tips",
                'target' => $tipTarget,
                'rewardCoins' => 20 + min(26, $day),
                'rewardGems' => 1,
                'progress' => 0,
                'claimed' => false,
            ];
        }

        return $list;
    }

    /**
     * @param  list<string>  $unlockedIngredients
     * @return array<string, mixed>
     */
    public function buildDeliveryOrder(int $day, array $unlockedIngredients): array
    {
        $seed = ($day * 4211 + 97) & 0x7FFFFFFF;
        $nextRand = $this->createSeeder($seed);

        $pool = $unlockedIngredients;
        sort($pool);
        $picked = [];
        if ($pool !== []) {
            $shuffled = $this->seededShuffle($pool, $nextRand);
            $count = min(count($pool), $day <= 5 ? 1 : 2);
            $picked = array_slice($shuffled, 0, $count);
        }

        $dough = ($day >= 5 && ($nextRand() % 2) === 1) ? 'wheat' : 'classic';
        $sauces = ['tomato', 'pesto', 'whiteGarlic'];
        $sauce = $day < 4 ? 'tomato' : $sauces[$nextRand() % 3];
        $slices = [4, 6, 8][$nextRand() % 3];
        $wellDone = $day >= 6 && (($nextRand() % 100) < 35);

        $rules = array_map(static fn (string $tid): array => [
            'toppingId' => $tid,
            'zone' => 'full',
            'targetCount' => GameCatalogService::STANDARD_TOPPING_COUNT,
        ], $picked);

        $names = array_map(function (string $id): string {
            $ing = $this->catalog->ingredientById($id);

            return $ing ? $ing->short_name : $id;
        }, $picked);

        $topText = $names === [] ? 'cheese only' : implode(' & ', $names);
        $bakeText = $wellDone ? 'crispy well-done' : 'golden';
        $doughLabel = $dough === 'wheat' ? 'Wheat Dough' : 'Classic Dough';
        $sauceLabel = match ($sauce) {
            'pesto' => 'Basil Pesto',
            'whiteGarlic' => 'Garlic Cream',
            default => 'Tomato Sauce',
        };
        $basePay = 22 + count($rules) * 5 + min(18, $day);

        return [
            'id' => "delivery_day_{$day}",
            'characterId' => 'dispatch',
            'greetingLine' => 'Got a delivery for you. Here’s the ticket.',
            'orderLine' => "Express box: {$doughLabel}, {$sauceLabel}, cheese, {$topText}, {$bakeText}, cut in {$slices} slices!",
            'clarifyLine' => "SliceDash Ticket: {$doughLabel}, {$sauceLabel}, cheese, {$topText}, {$bakeText}, {$slices} slices.",
            'hintReply' => "{$doughLabel} + {$sauceLabel} + Cheese + {$topText} ({$bakeText}, {$slices} slices)",
            'perfectReaction' => 'Piping hot right on schedule! I can make the delivery on time.',
            'acceptableReaction' => 'Safe and warm! The customer will enjoy it.',
            'failedReaction' => 'Whoa, this missed the SliceDash ticket — better check the slip closely!',
            'isStoryOrder' => false,
            'patienceSeconds' => 88,
            'pizzas' => [
                [
                    'dough' => $dough,
                    'sauce' => $sauce,
                    'wantCheese' => true,
                    'toppings' => $rules,
                    'bakePreference' => $wellDone ? 'wellDone' : 'regular',
                    'targetSlices' => $slices,
                    'recipeName' => 'SliceDash Express',
                    'basePay' => $basePay,
                ],
            ],
        ];
    }

    public function chapterCraftGoal(int $chapterNum): int
    {
        return min(5, max(2, 2 + intdiv($chapterNum, 6)));
    }

    public function chapterChoiceScoreOf(SaveSlot $slot, int $chapterNum): int
    {
        $state = $slot->state_json ?? [];
        $val = (int) (($state['chapterChoicePoints'] ?? [])[(string) $chapterNum] ?? ($state['chapterChoicePoints'] ?? [])[$chapterNum] ?? 0);

        return min(30, max(0, $val));
    }

    public function chapterStoryOrderScoreOf(SaveSlot $slot, int $chapterNum): int
    {
        $state = $slot->state_json ?? [];
        $val = (int) (($state['chapterStoryOrderPoints'] ?? [])[(string) $chapterNum] ?? ($state['chapterStoryOrderPoints'] ?? [])[$chapterNum] ?? 0);

        return min(35, max(0, $val));
    }

    public function chapterPerfectPiesOf(SaveSlot $slot, int $chapterNum): int
    {
        $state = $slot->state_json ?? [];

        return (int) (($state['chapterPerfectPies'] ?? [])[(string) $chapterNum] ?? ($state['chapterPerfectPies'] ?? [])[$chapterNum] ?? 0);
    }

    public function chapterMasteryPct(SaveSlot $slot, int $chapterNum): int
    {
        $state = $slot->state_json ?? [];
        if (in_array($chapterNum, $state['completedChapters'] ?? [], true)) {
            return 100;
        }
        $goal = $this->chapterCraftGoal($chapterNum);
        $got = min($goal, max(0, $this->chapterPerfectPiesOf($slot, $chapterNum)));
        $craft = min(35, max(0, (int) round(($got / $goal) * 35)));

        return min(100, $this->chapterChoiceScoreOf($slot, $chapterNum) + $this->chapterStoryOrderScoreOf($slot, $chapterNum) + $craft);
    }

    public function isChapterInRetryShift(Chapter $chapter, SaveSlot $slot): bool
    {
        $storyDay = $slot->current_day - $slot->story_day_offset;
        if ($storyDay > GameCatalogService::TOTAL_STORY_DAYS) {
            return false;
        }
        if ((int) $slot->current_chapter !== (int) $chapter->chapter_number) {
            return false;
        }
        if ($this->chapterMasteryPct($slot, (int) $chapter->chapter_number) >= 100) {
            return false;
        }
        if ($storyDay < $chapter->end_day) {
            return false;
        }
        $retryUnlocked = $slot->state_json['chapterRetryUnlocked'] ?? [];

        return in_array((int) $chapter->chapter_number, $retryUnlocked, true);
    }

    public function failedChoiceBeatForChapter(Chapter $chapter, SaveSlot $slot): ?StoryBeat
    {
        $chNum = (int) $chapter->chapter_number;
        if ($this->chapterMasteryPct($slot, $chNum) >= 100 || $this->chapterChoiceScoreOf($slot, $chNum) >= 30) {
            return null;
        }
        $state = $slot->state_json ?? [];
        $storyDay = $slot->current_day - $slot->story_day_offset;
        $retryShiftOpen = in_array($chNum, $state['chapterRetryUnlocked'] ?? [], true);
        $completedBeats = array_flip($state['completedStoryBeats'] ?? []);
        $beatScores = $state['beatChoiceScores'] ?? [];

        foreach ($chapter->beats as $beat) {
            $hasChoices = collect($beat->lines_json ?? [])->contains(fn (array $l): bool => ! empty($l['choices']));
            if (! $hasChoices) {
                continue;
            }
            $reached = $beat->trigger_day <= $storyDay;
            $hasRecorded = array_key_exists($beat->id, $beatScores);
            $played = isset($completedBeats[$beat->id]) || $hasRecorded || $retryShiftOpen;
            $beatScore = (int) ($beatScores[$beat->id] ?? $this->chapterChoiceScoreOf($slot, $chNum));
            if ($reached && $played && $beatScore < 30) {
                return $beat;
            }
        }

        return null;
    }

    public function failedOrderBeatForChapter(Chapter $chapter, SaveSlot $slot): ?StoryBeat
    {
        $chNum = (int) $chapter->chapter_number;
        if ($this->chapterMasteryPct($slot, $chNum) >= 100 || $this->chapterStoryOrderScoreOf($slot, $chNum) >= 35) {
            return null;
        }
        $state = $slot->state_json ?? [];
        $storyDay = $slot->current_day - $slot->story_day_offset;
        $attempted = array_flip($state['attemptedStoryOrders'] ?? []);
        $retryShiftOpen = in_array($chNum, $state['chapterRetryUnlocked'] ?? [], true);

        foreach ($chapter->beats->reverse() as $beat) {
            $order = $beat->featured_order_json;
            if (! $order) {
                continue;
            }
            if ($beat->trigger_day <= $storyDay && isset($attempted[$order['id'] ?? ''])) {
                return $beat;
            }
        }

        if ($retryShiftOpen) {
            foreach ($chapter->beats as $beat) {
                if ($beat->featured_order_json && $beat->trigger_day <= $storyDay) {
                    return $beat;
                }
            }
        }

        return null;
    }

    /**
     * @param  array<string, mixed>  $options
     * @return array<string, mixed>
     */
    public function buildDayPayload(SaveSlot $slot, array $options = []): array
    {
        $perks = $this->perksService->fromSlot($slot);
        $weather = $this->weatherForDay((int) $slot->current_day);
        $state = $slot->state_json ?? SaveSlot::defaultStateJson();
        $storyDay = $slot->current_day - $slot->story_day_offset;
        $isStoryMode = $storyDay <= GameCatalogService::TOTAL_STORY_DAYS && $this->catalog->chapters()->isNotEmpty();
        $activeCh = $isStoryMode ? $this->catalog->chapterForDay($storyDay) : null;
        $completedBeats = array_flip($state['completedStoryBeats'] ?? []);
        $attemptedOrders = array_flip($state['attemptedStoryOrders'] ?? []);

        $unplayedInChapter = null;
        $scheduledBeat = null;
        if ($activeCh !== null) {
            foreach ($activeCh->beats as $b) {
                if ($b->trigger_day <= $storyDay && ! isset($completedBeats[$b->id])) {
                    if ($unplayedInChapter === null || $b->trigger_day < $unplayedInChapter->trigger_day) {
                        $unplayedInChapter = $b;
                    }
                }
                if ($b->trigger_day === $storyDay && $scheduledBeat === null) {
                    $scheduledBeat = $b;
                }
            }
            $scheduledBeat = $unplayedInChapter ?? $scheduledBeat;
        }

        $hasUnplayedScheduled = $scheduledBeat !== null && ! isset($completedBeats[$scheduledBeat->id]);
        $inChapterRetry = $activeCh !== null && $this->isChapterInRetryShift($activeCh, $slot) && ! $hasUnplayedScheduled;

        $hasChoicesInCh = $activeCh !== null && $activeCh->beats->contains(
            fn (StoryBeat $b): bool => collect($b->lines_json ?? [])->contains(fn (array $l): bool => ! empty($l['choices']))
        );
        $hasOrderInCh = $activeCh !== null && $activeCh->beats->contains(fn (StoryBeat $b): bool => $b->featured_order_json !== null);

        $needChoice = $activeCh !== null && $hasChoicesInCh && $this->chapterChoiceScoreOf($slot, (int) $activeCh->chapter_number) < 30;
        $needOrder = $activeCh !== null && $hasOrderInCh && $this->chapterStoryOrderScoreOf($slot, (int) $activeCh->chapter_number) < 35;
        $needCraft = $activeCh !== null && $this->chapterPerfectPiesOf($slot, (int) $activeCh->chapter_number) < $this->chapterCraftGoal((int) $activeCh->chapter_number);

        $effectiveDrain = min(1.0, max(0.24, $perks['patienceDrainMultiplier'] * (1.0 - $weather['patienceBonus'])));

        $forceRetryBeat = (bool) ($options['forceRetryStoryBeat'] ?? false);
        $forceRetryOrder = (bool) ($options['forceRetryOrder'] ?? false);
        $skipCutscene = (bool) ($options['skipCutscene'] ?? false);
        $explicitBeatId = $options['explicitRetryBeatId'] ?? null;
        $explicitBeat = $explicitBeatId && $activeCh ? $activeCh->beats->first(fn (StoryBeat $b): bool => $b->id === $explicitBeatId && $b->trigger_day <= $storyDay) : null;

        if ($forceRetryBeat || ($inChapterRetry && ! $skipCutscene && $needChoice && ! $needOrder && ! $needCraft)) {
            $retryScene = $explicitBeat
                ?? ($activeCh !== null ? $this->failedChoiceBeatForChapter($activeCh, $slot) : null)
                ?? $scheduledBeat;
            if ($retryScene !== null) {
                return [
                    'day' => (int) $slot->current_day,
                    'storyDay' => $storyDay,
                    'storyBeat' => $this->serializeStoryBeat($retryScene),
                    'orders' => [],
                    'patienceDrainMultiplier' => $effectiveDrain,
                    'weatherEvent' => $weather,
                    'dailyQuests' => [],
                    'cutsceneOnlyRetry' => true,
                    'orderOnlyRetry' => false,
                    'pendingDeliveryOrder' => null,
                ];
            }
        }

        if ($forceRetryOrder || ($inChapterRetry && ! $skipCutscene && ! $needChoice && $needOrder && ! $needCraft)) {
            $orderBeat = $explicitBeat ?? ($activeCh !== null ? $this->failedOrderBeatForChapter($activeCh, $slot) : null);
            if ($orderBeat !== null && $orderBeat->featured_order_json !== null) {
                $fo = $orderBeat->featured_order_json;
                $fo['isStoryOrder'] = true;
                $fo['hintReply'] = $fo['hintReply'] ?? $fo['clarifyLine'] ?? '';

                return [
                    'day' => (int) $slot->current_day,
                    'storyDay' => $storyDay,
                    'storyBeat' => null,
                    'orders' => [$fo],
                    'patienceDrainMultiplier' => $effectiveDrain,
                    'weatherEvent' => $weather,
                    'dailyQuests' => [],
                    'cutsceneOnlyRetry' => false,
                    'orderOnlyRetry' => true,
                    'pendingDeliveryOrder' => null,
                ];
            }
        }

        $beat = $explicitBeat ?? $scheduledBeat;
        // Finish yesterday's unserved story ticket before issuing another one.
        $pendingBeat = $activeCh?->beats->first(fn (StoryBeat $b): bool => $b->trigger_day <= $storyDay && $b->featured_order_json !== null
            && ! isset($attemptedOrders[$b->featured_order_json['id']])
            && ($b->id === $scheduledBeat?->id || isset($completedBeats[$b->id]))
        );
        $scheduledOrder = $pendingBeat?->featured_order_json;
        $orderSourceBeat = ($scheduledOrder !== null && ! isset($attemptedOrders[$scheduledOrder['id'] ?? '']))
            ? $pendingBeat
            : null;
        $showCutscene = ! $skipCutscene && $hasUnplayedScheduled;

        if ($activeCh !== null && $inChapterRetry) {
            if (! $skipCutscene && $needChoice) {
                $failedChoice = $explicitBeat ?? $this->failedChoiceBeatForChapter($activeCh, $slot);
                if ($failedChoice !== null) {
                    $beat = $failedChoice;
                    $showCutscene = true;
                }
            } else {
                $showCutscene = false;
            }
        }

        if (
            $activeCh !== null
            && in_array((int) $activeCh->chapter_number, $state['chapterRetryUnlocked'] ?? [], true)
            && $needOrder
            && $orderSourceBeat === null
        ) {
            $orderSourceBeat = $this->failedOrderBeatForChapter($activeCh, $slot);
        }

        $effectiveOrderDay = $isStoryMode ? $storyDay : (int) $slot->current_day;
        $unlockedIng = $state['unlockedIngredients'] ?? ['pepperoni', 'mushroom', 'basil'];
        $unlockedSigs = $state['unlockedSignatures'] ?? [];

        $dailyOrders = $this->buildDailyOrders(
            day: $effectiveOrderDay,
            unlockedIngredients: $unlockedIng,
            extraDailyGuests: (int) $perks['extraDailyGuests'],
            storyBeat: $orderSourceBeat,
            unlockedSignatures: $unlockedSigs,
            serviceDay: (int) $slot->current_day,
        );

        $delivery = $slot->current_day >= 2
            ? $this->buildDeliveryOrder($effectiveOrderDay, $unlockedIng)
            : null;

        return [
            'day' => (int) $slot->current_day,
            'storyDay' => $storyDay,
            'storyBeat' => ($showCutscene && $beat !== null) ? $this->serializeStoryBeat($beat) : null,
            'orders' => $dailyOrders,
            'patienceDrainMultiplier' => $effectiveDrain,
            'weatherEvent' => $weather,
            'dailyQuests' => $this->questsForDay((int) $slot->current_day),
            'cutsceneOnlyRetry' => false,
            'orderOnlyRetry' => false,
            'pendingDeliveryOrder' => $delivery,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function serializeStoryBeat(StoryBeat $beat): array
    {
        return [
            'id' => $beat->id,
            'chapterNumber' => $beat->chapter_number,
            'triggerDay' => $beat->trigger_day,
            'title' => $beat->title,
            'headline' => $beat->headline,
            'newsBody' => $beat->news_body,
            'lines' => $beat->lines_json,
            'featuredOrder' => $beat->featured_order_json,
        ];
    }

    /**
     * @param  list<string>  $unlockedIngredients
     * @param  list<string>  $unlockedSignatures
     * @return list<array<string, mixed>>
     */
    public function buildDailyOrders(
        int $day,
        array $unlockedIngredients,
        int $extraDailyGuests,
        ?StoryBeat $storyBeat = null,
        array $unlockedSignatures = [],
        ?int $serviceDay = null,
    ): array {
        $serviceDay ??= $day;
        $nextRand = $this->createSeeder(($serviceDay * 7919 + 31) & 0x7FFFFFFF);

        $result = [];
        $lastCharId = null;

        if ($storyBeat !== null && $storyBeat->featured_order_json !== null) {
            $fo = $storyBeat->featured_order_json;
            $fo['isStoryOrder'] = true;
            $fo['hintReply'] = $fo['hintReply'] ?? $fo['clarifyLine'] ?? '';
            $fo['patienceSeconds'] = (int) ($fo['patienceSeconds'] ?? 110);
            $result[] = $fo;
            $lastCharId = $fo['characterId'] ?? null;
        }

        $unlockedSet = array_flip($unlockedIngredients);

        if ($unlockedSignatures !== []) {
            $eligibleSigs = [];
            foreach ($unlockedSignatures as $sigId) {
                $char = $this->catalog->characterBySignatureId($sigId);
                if ($char === null || $char->unlock_day > $day || $char->id === $lastCharId || ! is_array($char->signature_spec_json)) {
                    continue;
                }
                $toppingsOk = true;
                foreach (($char->signature_spec_json['toppings'] ?? []) as $t) {
                    if (! isset($unlockedSet[$t['toppingId'] ?? ''])) {
                        $toppingsOk = false;
                        break;
                    }
                }
                if ($toppingsOk) {
                    $eligibleSigs[] = $char;
                }
            }
            if ($eligibleSigs !== []) {
                $pick = $eligibleSigs[($day + ($nextRand() % count($eligibleSigs))) % count($eligibleSigs)];
                $result[] = [
                    'id' => "day_{$day}_sig_{$pick->id}",
                    'characterId' => $pick->id,
                    'greetingLine' => 'Any chance you could make my usual?',
                    'orderLine' => $pick->signature_order_line,
                    'clarifyLine' => $pick->signature_clarify_line,
                    'hintReply' => "My usual: {$pick->signature_name}",
                    'perfectReaction' => $pick->signature_perfect_line,
                    'acceptableReaction' => 'Almost my secret recipe—still warm and tasty!',
                    'failedReaction' => "Oops—that missed my usual order! We'll nail it next visit.",
                    'pizzas' => [$pick->signature_spec_json],
                    'isStoryOrder' => false,
                    'patienceSeconds' => 106,
                ];
                $lastCharId = $pick->id;
            }
        }

        $eligibleTemplates = [];
        foreach ($this->catalog->orderTemplates() as $tpl) {
            if ($tpl->min_day > $day || ($this->catalog->characterById($tpl->character_id)?->unlock_day ?? PHP_INT_MAX) > $day) {
                continue;
            }
            $allUnlocked = true;
            foreach (($tpl->pizzas_json ?? []) as $p) {
                foreach (($p['toppings'] ?? []) as $t) {
                    if (! isset($unlockedSet[$t['toppingId'] ?? ''])) {
                        $allUnlocked = false;
                        break 2;
                    }
                }
            }
            if ($allUnlocked) {
                $eligibleTemplates[] = $tpl;
            }
        }

        $used = array_column($result, 'characterId');
        $visitors = $this->seededShuffle(json_decode(file_get_contents(database_path('data/walkins.json')), true, flags: JSON_THROW_ON_ERROR), $nextRand);
        $queue = [];
        foreach ($visitors as $seq => $guest) {
            $queue[] = $this->buildProceduralOrder($day, $seq + 1, $unlockedIngredients, $nextRand, $guest);
        }
        // A regular can visit after their introduction, once per service.
        $regularPlaces = 3 + $extraDailyGuests;
        foreach ($this->seededShuffle($eligibleTemplates, $nextRand) as $tpl) {
            if ($regularPlaces === 0) {
                break;
            }
            if (in_array($tpl->character_id, $used, true)) {
                continue;
            }
            $regularPlaces--;
            $used[] = $tpl->character_id;
            $queue[] = [
                'id' => "day_{$serviceDay}_{$tpl->id}",
                'characterId' => $tpl->character_id,
                'greetingLine' => $tpl->greeting,
                'orderLine' => $tpl->order_line,
                'clarifyLine' => $tpl->clarify_line,
                'hintReply' => $tpl->hint_reply,
                'perfectReaction' => $tpl->perfect_reaction,
                'acceptableReaction' => $tpl->acceptable_reaction,
                'failedReaction' => $tpl->failed_reaction,
                'pizzas' => $tpl->pizzas_json,
                'isStoryOrder' => false,
                'patienceSeconds' => 100 + 45 * (count($tpl->pizzas_json) - 1),
            ];
        }
        $result = array_merge($result, $this->seededShuffle($queue, $nextRand));

        if ($day >= 2 && count($result) >= 3) {
            foreach ($result as $idx => $ord) {
                if (! ($ord['isStoryOrder'] ?? false)) {
                    $result[$idx]['isVipCritic'] = true;
                    $result[$idx]['vipTitle'] = 'Maple St. Food Critic';
                    $result[$idx]['greetingLine'] = 'I am reviewing Maple Street pizzerias today — show me your finest craft!';
                    break;
                }
            }
        }

        return $result;
    }

    /**
     * @return list<array<string, mixed>>
     */
    public function buildDailyChallengeOrders(string $dateKey): array
    {
        $seed = abs(crc32("cozycrust_daily_{$dateKey}")) & 0x7FFFFFFF;
        $nextRand = $this->createSeeder($seed);
        $visitors = $this->seededShuffle(
            json_decode(file_get_contents(database_path('data/walkins.json')), true, flags: JSON_THROW_ON_ERROR),
            $nextRand
        );
        $pool = ['pepperoni', 'mushroom', 'basil', 'olives', 'tomato_slices', 'bell_pepper', 'onion'];
        $orders = [];
        for ($i = 0; $i < 4; $i++) {
            $guest = $visitors[$i % count($visitors)];
            $order = $this->buildProceduralOrder(6 + $i * 2, $i + 1, $pool, $nextRand, $guest);
            $order['id'] = "challenge_{$dateKey}_{$i}";
            $order['isDailyChallenge'] = true;
            if ($i === 3) {
                $order['isVipCritic'] = true;
                $order['vipTitle'] = 'Daily Rush Finale Critic';
            }
            $orders[] = $order;
        }

        return $orders;
    }

    /**
     * @param  list<string>  $unlockedIngredients
     * @return array<string, mixed>
     */
    private function buildProceduralOrder(
        int $day,
        int $seq,
        array $unlockedIngredients,
        callable $nextRand,
        array $guest,
    ): array {
        $multiPizza = $day >= 12 && (($nextRand() % 100) < ($day >= 30 ? 36 : 22));
        $pizzaCount = $multiPizza ? 2 : 1;
        $specs = [];
        $descriptions = [];
        $hints = [];

        $meatIds = ['pepperoni', 'sausage', 'ham', 'bacon', 'chicken', 'anchovies', 'shrimp', 'prosciutto', 'salami'];
        $dietaryTag = null;
        if ($day >= 3) {
            $dietRoll = $nextRand() % 100;
            if ($dietRoll < 12) {
                $dietaryTag = 'vegetarian';
            } elseif ($dietRoll < 20) {
                $dietaryTag = 'vegan';
            } elseif ($dietRoll < 26 && $day >= 4) {
                $dietaryTag = 'wheat_only';
            }
        }

        $pool = $unlockedIngredients;
        if ($dietaryTag === 'vegetarian' || $dietaryTag === 'vegan') {
            $vegPool = array_values(array_diff($pool, $meatIds));
            if ($vegPool !== []) {
                $pool = $vegPool;
            } else {
                $dietaryTag = null;
            }
        }
        sort($pool);

        for ($i = 0; $i < $pizzaCount; $i++) {
            $dough = $dietaryTag === 'wheat_only'
                ? 'wheat'
                : (($day >= 4 && ($nextRand() % 100) < 32) ? 'wheat' : 'classic');
            $sauceRoll = $nextRand() % 100;
            $sauce = $day < 4 ? 'tomato' : ($sauceRoll < 60 ? 'tomato' : ($sauceRoll < 80 ? 'pesto' : 'whiteGarlic'));
            $splitSauce = $day >= 4 && ($nextRand() % 100) < 18;
            $sauceLeft = $splitSauce ? 'tomato' : null;
            $sauceRight = $splitSauce ? (($nextRand() % 2 === 0) ? 'pesto' : 'whiteGarlic') : null;
            $wantCheese = $dietaryTag === 'vegan' ? false : (($nextRand() % 100) < 92);
            $cheeseZone = ! $wantCheese
                ? 'none'
                : (($day >= 5 && ! $splitSauce && ($nextRand() % 100) < 12) ? (($nextRand() % 2 === 0) ? 'leftHalf' : 'rightHalf') : 'full');
            $wellDone = $day >= 5 && ($nextRand() % 100) < 28;
            $slices = [4, 6, 8][$nextRand() % 3];
            $isHalfSplit = $day >= 5 && count($pool) >= 2 && ($nextRand() % 100) < 30;

            $rules = [];
            if ($isHalfSplit) {
                $shuffled = $this->seededShuffle($pool, $nextRand);
                $leftId = $shuffled[0];
                $rightId = $shuffled[1];
                $rules[] = ['toppingId' => $leftId, 'zone' => 'leftHalf', 'targetCount' => 6];
                $rules[] = ['toppingId' => $rightId, 'zone' => 'rightHalf', 'targetCount' => 6];
                $leftName = $this->catalog->ingredientById($leftId)?->name ?? $leftId;
                $rightName = $this->catalog->ingredientById($rightId)?->name ?? $rightId;
                $topSummary = "{$leftName} on the left half and {$rightName} on the right half";
            } else {
                $maxPick = min(count($pool), $day <= 6 ? 2 : ($day <= 16 ? 3 : 4));
                $pickCount = $maxPick === 0 ? 0 : 1 + ($nextRand() % $maxPick);
                $shuffled = $this->seededShuffle($pool, $nextRand);
                $picked = array_slice($shuffled, 0, $pickCount);
                foreach ($picked as $tid) {
                    $rules[] = ['toppingId' => $tid, 'zone' => 'full', 'targetCount' => 6];
                }
                if ($picked === []) {
                    $topSummary = 'no extra toppings';
                } else {
                    $names = array_map(fn (string $id): string => $this->catalog->ingredientById($id)?->name ?? $id, $picked);
                    $topSummary = implode(', ', $names);
                }
            }

            $basePay = 12 + count($rules) * 3 + ($dough === 'wheat' ? 2 : 0) + ($splitSauce ? 3 : 0) + min(8, intdiv($day, 6));
            $bakeText = $wellDone ? 'well done' : 'golden';
            $cheeseText = match ($cheeseZone) {
                'none' => 'no cheese',
                'leftHalf' => 'cheese on the left half only',
                'rightHalf' => 'cheese on the right half only',
                default => 'cheese',
            };
            $doughLabel = $dough === 'wheat' ? 'Wheat Dough' : 'Classic Dough';
            $labelOfSauce = static fn (string $s): string => match ($s) {
                'pesto' => 'Basil Pesto',
                'whiteGarlic' => 'Garlic Cream',
                'none' => 'No Sauce',
                default => 'Tomato Sauce',
            };
            $sauceLabel = $splitSauce
                ? "{$labelOfSauce($sauceLeft)} on the left half and {$labelOfSauce($sauceRight)} on the right half"
                : $labelOfSauce($sauce);

            $specRow = [
                'dough' => $dough,
                'sauce' => $splitSauce ? $sauceLeft : $sauce,
                'wantCheese' => $wantCheese,
                'cheeseZone' => $cheeseZone,
                'toppings' => $rules,
                'bakePreference' => $wellDone ? 'wellDone' : 'regular',
                'targetSlices' => $slices,
                'recipeName' => $splitSauce ? 'Half-Sauce Artisan Pie' : ($isHalfSplit ? 'Half & Half Custom' : 'Custom House Pie'),
                'basePay' => $basePay,
            ];
            if ($splitSauce) {
                $specRow['sauceLeft'] = $sauceLeft;
                $specRow['sauceRight'] = $sauceRight;
            }
            $specs[] = $specRow;

            $prefix = $pizzaCount > 1 ? 'Pie '.($i + 1).': ' : '';
            $descriptions[] = "{$prefix}{$doughLabel}, {$sauceLabel}, {$cheeseText}, {$topSummary}, baked {$bakeText}, cut in {$slices} slices";
            $hints[] = "{$prefix}{$doughLabel} + {$sauceLabel} + {$cheeseText} + {$topSummary} ({$bakeText}, {$slices} slices)";
        }

        $sideItemId = null;
        $sideNote = '';
        if ($day >= 2 && ($nextRand() % 100) < 38) {
            $eligibleSides = $this->catalog->sideItems()
                ->filter(static fn ($s): bool => $s->unlock_day <= $day)
                ->values()
                ->all();
            if ($eligibleSides !== []) {
                $pickedSide = $eligibleSides[$nextRand() % count($eligibleSides)];
                $sideItemId = $pickedSide->id;
                $sideNote = " Plus a side of {$pickedSide->name}!";
            }
        }

        $description = implode('. ', $descriptions);

        $orderOut = [
            'id' => "day_{$day}_walkin_{$seq}",
            'characterId' => $guest['id'],
            'greetingLine' => $guest['greeting'],
            'orderLine' => $guest['request'].' '.$description.'.'.$sideNote,
            'clarifyLine' => $guest['name']."'s ticket: ".$description.'.'.$sideNote,
            'hintReply' => implode(' | ', $hints).($sideNote !== '' ? ' | '.$sideNote : ''),
            'perfectReaction' => $guest['perfect'],
            'acceptableReaction' => $guest['acceptable'],
            'failedReaction' => $guest['failed'],
            'pizzas' => $specs,
            'isStoryOrder' => false,
            'patienceSeconds' => max(76, ($pizzaCount === 2 ? 142 : 102) - min(18, intdiv($day, 3))),
        ];
        if ($dietaryTag !== null) {
            $orderOut['dietaryTag'] = $dietaryTag;
        }
        if ($sideItemId !== null) {
            $orderOut['sideItemId'] = $sideItemId;
        }

        return $orderOut;
    }

    /**
     * Deterministic LCG PRNG closure returning non-negative 31-bit ints.
     */
    private function createSeeder(int $seed): callable
    {
        $state = $seed & 0x7FFFFFFF;

        return static function () use (&$state): int {
            $state = ($state * 1103515245 + 12345) & 0x7FFFFFFF;

            return $state;
        };
    }

    /**
     * @param  list<string>  $items
     * @return list<string>
     */
    private function seededShuffle(array $items, callable $nextRand): array
    {
        $list = array_values($items);
        $n = count($list);
        for ($i = $n - 1; $i > 0; $i--) {
            $j = $nextRand() % ($i + 1);
            [$list[$i], $list[$j]] = [$list[$j], $list[$i]];
        }

        return $list;
    }
}
