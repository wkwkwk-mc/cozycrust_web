<?php

namespace App\Services;

class OrderGraderService
{
    private const float DOUGH_RADIUS_NORM = 0.83;

    private const int GRID_SIZE = 20;

    /** @var list<array{0: float, 1: float}>|null */
    private static ?array $samplePoints = null;

    public function __construct(private readonly GameCatalogService $catalog) {}

    /**
     * @return list<array{0: float, 1: float}>
     */
    private static function samplePoints(): array
    {
        if (self::$samplePoints !== null) {
            return self::$samplePoints;
        }

        $pts = [];
        $r = self::DOUGH_RADIUS_NORM;
        $rSq = $r * $r;
        for ($x = 0; $x < self::GRID_SIZE; $x++) {
            for ($y = 0; $y < self::GRID_SIZE; $y++) {
                $px = -$r + ($x / (self::GRID_SIZE - 1)) * ($r * 2.0);
                $py = -$r + ($y / (self::GRID_SIZE - 1)) * ($r * 2.0);
                if (($px * $px + $py * $py) <= $rSq) {
                    $pts[] = [$px, $py];
                }
            }
        }

        return self::$samplePoints = $pts;
    }

    private const array MEAT_TOPPINGS = [
        'pepperoni',
        'sausage',
        'ham',
        'bacon',
        'chicken',
        'anchovies',
        'shrimp',
        'prosciutto',
        'salami',
    ];

    /**
     * @param  list<array{dx: float, dy: float, sauce?: string}>  $strokes
     */
    public function estimateCoverage(array $strokes, float $brushRadiusNorm, string $zone = 'full', ?string $matchSauce = null): float
    {
        $samples = self::samplePoints();
        if ($samples === [] || $strokes === []) {
            return 0.0;
        }

        $filtered = $matchSauce === null
            ? $strokes
            : array_values(array_filter($strokes, static fn (array $pt): bool => ($pt['sauce'] ?? null) === $matchSauce));

        if ($filtered === []) {
            return 0.0;
        }

        $rSq = $brushRadiusNorm * $brushRadiusNorm;
        $zoneTotal = 0;
        $covered = 0;
        foreach ($samples as [$sx, $sy]) {
            if ($zone !== 'full' && ! $this->isPointInZone($sx, $sy, $zone)) {
                continue;
            }
            $zoneTotal++;
            foreach ($filtered as $pt) {
                $dx = $sx - (float) ($pt['dx'] ?? $pt[0] ?? 0.0);
                $dy = $sy - (float) ($pt['dy'] ?? $pt[1] ?? 0.0);
                if (($dx * $dx + $dy * $dy) <= $rSq) {
                    $covered++;
                    break;
                }
            }
        }

        return $zoneTotal > 0 ? $covered / $zoneTotal : 0.0;
    }

    public function isPointInZone(float $nx, float $ny, string $zone): bool
    {
        return match ($zone) {
            'leftHalf' => $nx <= 0.04,
            'rightHalf' => $nx >= -0.04,
            'topLeft' => $nx <= 0.04 && $ny <= 0.04,
            'topRight' => $nx >= -0.04 && $ny <= 0.04,
            'bottomLeft' => $nx <= 0.04 && $ny >= -0.04,
            'bottomRight' => $nx >= -0.04 && $ny >= -0.04,
            default => true,
        };
    }

    public function resolveDoneness(float $bakeProgress, float $sweetSpotBonus = 0.0): string
    {
        $bonus = min(0.12, max(0.0, $sweetSpotBonus));
        $goldenLow = min(0.62, max(0.54, 0.62 - $bonus * 0.45));
        $goldenHigh = min(0.91, max(0.85, 0.85 + $bonus * 0.45));
        $wellDoneHigh = min(0.99, max(0.96, 0.96 + $bonus * 0.25));

        if ($bakeProgress < 0.30) {
            return 'raw';
        }
        if ($bakeProgress < $goldenLow) {
            return 'underbaked';
        }
        if ($bakeProgress <= $goldenHigh) {
            return 'golden';
        }
        if ($bakeProgress <= $wellDoneHigh) {
            return 'wellDone';
        }

        return 'burnt';
    }

    /**
     * @param  array<string, mixed>  $order
     * @param  list<array<string, mixed>>  $builtPizzas
     * @return array<string, mixed>
     */
    public function gradeOrder(
        array $order,
        array $builtPizzas,
        float $patienceRemainingRatio,
        float $tipMultiplier,
        int $currentPerfectStreak = 0,
        float $ovenSweetSpotBonus = 0.0,
        float $brushRadius = 0.23,
        ?string $packedSideId = null,
        bool $isRushHour = false,
    ): array {
        $specs = $order['pizzas'] ?? [];
        $count = min(count($specs), count($builtPizzas));
        if ($count === 0) {
            return [
                'doughScore' => 0.0,
                'sauceCheeseScore' => 0.0,
                'toppingScore' => 0.0,
                'bakeScore' => 0.0,
                'sliceScore' => 0.0,
                'craftScore' => 0.0,
                'serviceScore' => 0.0,
                'totalScore' => 0.0,
                'patienceRatio' => 0.0,
                'outcome' => 'failed',
                'reactionTier' => 'disappointed',
                'coinsEarned' => 0,
                'tipEarned' => 0,
                'streakBonusCoins' => 0,
                'xpEarned' => 5,
                'feedbackNotes' => ['No pizza was served.'],
            ];
        }

        $sumDough = 0.0;
        $sumSauceCheese = 0.0;
        $sumToppings = 0.0;
        $sumBake = 0.0;
        $sumSlice = 0.0;
        $notes = [];

        $doughLabels = [
            'classic' => 'Classic Dough',
            'wheat' => 'Wheat Dough',
        ];
        $sauceLabels = [
            'none' => 'No Sauce',
            'tomato' => 'Tomato Sauce',
            'pesto' => 'Basil Pesto',
            'whiteGarlic' => 'Garlic Cream',
        ];
        $zoneLabels = [
            'full' => 'Whole Pizza',
            'leftHalf' => 'Left Half',
            'rightHalf' => 'Right Half',
            'topLeft' => 'Top-Left Quarter',
            'topRight' => 'Top-Right Quarter',
            'bottomLeft' => 'Bottom-Left Quarter',
            'bottomRight' => 'Bottom-Right Quarter',
        ];

        for ($i = 0; $i < $count; $i++) {
            $spec = $specs[$i];
            $built = $builtPizzas[$i];
            $labelPrefix = $count > 1 ? 'Pie '.($i + 1).': ' : '';

            $specDough = $spec['dough'] ?? 'classic';
            $builtDough = $built['dough'] ?? 'classic';
            $doughScore = $builtDough === $specDough ? 1.0 : 0.18;
            if ($doughScore < 1.0) {
                $notes[] = $labelPrefix.'Wanted '.($doughLabels[$specDough] ?? $specDough).' crust.';
            }

            $specSauce = $spec['sauce'] ?? 'tomato';
            $specSauceLeft = $spec['sauceLeft'] ?? null;
            $specSauceRight = $spec['sauceRight'] ?? null;
            $builtSauce = $built['sauce'] ?? 'tomato';
            $rawSauceStrokes = is_array($built['sauceStrokes'] ?? null) ? $built['sauceStrokes'] : [];
            $taggedSauceStrokes = array_map(static function (array $pt) use ($builtSauce): array {
                if (! isset($pt['sauce'])) {
                    $pt['sauce'] = $builtSauce;
                }

                return $pt;
            }, $rawSauceStrokes);
            $rawCheeseStrokes = is_array($built['cheeseStrokes'] ?? null) ? $built['cheeseStrokes'] : [];

            $sauceCov = $rawSauceStrokes !== []
                ? ($builtSauce === 'none' && $specSauceLeft === null ? 0.0 : $this->estimateCoverage($taggedSauceStrokes, $brushRadius * 0.86))
                : (float) ($built['sauceCoverage'] ?? 0.0);
            $cheeseCov = $rawCheeseStrokes !== []
                ? $this->estimateCoverage($rawCheeseStrokes, $brushRadius * 0.74)
                : (float) ($built['cheeseCoverage'] ?? 0.0);

            if ($specSauceLeft !== null && $specSauceRight !== null && $specSauceLeft !== $specSauceRight) {
                $leftScore = $specSauceLeft === 'none'
                    ? ($this->estimateCoverage($taggedSauceStrokes, $brushRadius * 0.86, 'leftHalf') < 0.12 ? 1.0 : 0.2)
                    : min(1.0, $this->estimateCoverage($taggedSauceStrokes, $brushRadius * 0.86, 'leftHalf', $specSauceLeft) / 0.82);
                $rightScore = $specSauceRight === 'none'
                    ? ($this->estimateCoverage($taggedSauceStrokes, $brushRadius * 0.86, 'rightHalf') < 0.12 ? 1.0 : 0.2)
                    : min(1.0, $this->estimateCoverage($taggedSauceStrokes, $brushRadius * 0.86, 'rightHalf', $specSauceRight) / 0.82);
                $saucePart = ($leftScore + $rightScore) * 0.5;
                if ($saucePart < 0.90) {
                    $notes[] = $labelPrefix.'Wanted '.($sauceLabels[$specSauceLeft] ?? $specSauceLeft).' on left and '.($sauceLabels[$specSauceRight] ?? $specSauceRight).' on right.';
                }
            } elseif ($specSauce === 'none') {
                $saucePart = ($builtSauce === 'none' || $sauceCov < 0.08) ? 1.0 : 0.15;
                if ($saucePart < 0.5) {
                    $notes[] = $labelPrefix.'Asked for no sauce.';
                }
            } elseif ($rawSauceStrokes !== []) {
                $matchCov = $this->estimateCoverage($taggedSauceStrokes, $brushRadius * 0.86, 'full', $specSauce);
                if ($matchCov <= 0.04 && $builtSauce !== $specSauce) {
                    $saucePart = 0.12;
                    $notes[] = $labelPrefix.'Wrong sauce — needed '.($sauceLabels[$specSauce] ?? $specSauce).'.';
                } else {
                    $saucePart = min(1.0, max(0.0, $matchCov / 0.88));
                    if ($saucePart < 0.90) {
                        $notes[] = $labelPrefix.'Spread '.($sauceLabels[$specSauce] ?? $specSauce).' evenly to the crust edge.';
                    }
                }
            } elseif ($builtSauce !== $specSauce) {
                $saucePart = 0.12;
                $notes[] = $labelPrefix.'Wrong sauce — needed '.($sauceLabels[$specSauce] ?? $specSauce).'.';
            } else {
                $saucePart = min(1.0, max(0.0, $sauceCov / 0.88));
                if ($saucePart < 0.90) {
                    $notes[] = $labelPrefix.'Spread '.($sauceLabels[$specSauce] ?? $specSauce).' evenly to the crust edge.';
                }
            }

            $wantCheese = (bool) ($spec['wantCheese'] ?? true);
            $cheeseZone = $spec['cheeseZone'] ?? ($wantCheese ? 'full' : 'none');
            if ($cheeseZone === 'none' || ! $wantCheese) {
                $cheesePart = $cheeseCov < 0.08 ? 1.0 : 0.15;
                if ($cheesePart < 0.5) {
                    $notes[] = $labelPrefix.'Asked for no cheese.';
                }
            } elseif ($cheeseZone === 'leftHalf' || $cheeseZone === 'rightHalf') {
                $otherZone = $cheeseZone === 'leftHalf' ? 'rightHalf' : 'leftHalf';
                $targetCov = $this->estimateCoverage($rawCheeseStrokes, $brushRadius * 0.74, $cheeseZone);
                $leakCov = $this->estimateCoverage($rawCheeseStrokes, $brushRadius * 0.74, $otherZone);
                $cheesePart = min(1.0, max(0.0, ($targetCov / 0.82) - max(0.0, $leakCov - 0.16) * 0.75));
                if ($cheesePart < 0.90) {
                    $notes[] = $labelPrefix.'Keep mozzarella strictly on the '.($zoneLabels[$cheeseZone] ?? $cheeseZone).'.';
                }
            } else {
                $cheesePart = min(1.0, max(0.0, $cheeseCov / 0.88));
                if ($cheesePart < 0.90) {
                    $notes[] = $labelPrefix.'Spread a fuller, even coat of mozzarella.';
                }
            }
            $sauceCheeseScore = ($saucePart + $cheesePart) * 0.5;

            $dietaryTag = $order['dietaryTag'] ?? null;
            if ($dietaryTag !== null) {
                $hasMeat = false;
                foreach (($built['toppings'] ?? []) as $bt) {
                    if (in_array($bt['toppingId'] ?? '', self::MEAT_TOPPINGS, true)) {
                        $hasMeat = true;
                        break;
                    }
                }
                if (($dietaryTag === 'vegetarian' || $dietaryTag === 'vegan') && $hasMeat) {
                    $sauceCheeseScore = min($sauceCheeseScore, 0.45);
                    $notes[] = $labelPrefix.'Dietary alert: guest requested no meat!';
                }
                if (($dietaryTag === 'vegan' || $dietaryTag === 'dairy_free') && $cheeseCov >= 0.08) {
                    $sauceCheeseScore = min($sauceCheeseScore, 0.40);
                    $notes[] = $labelPrefix.'Allergy alert: guest requested dairy-free (no cheese)!';
                }
                if ($dietaryTag === 'wheat_only' && $builtDough !== 'wheat') {
                    $doughScore = 0.15;
                    $notes[] = $labelPrefix.'Dietary alert: guest requested 100% Wheat dough!';
                }
            }

            $specToppings = $spec['toppings'] ?? [];
            $builtToppings = $built['toppings'] ?? [];
            $toppingScore = 1.0;

            if ($specToppings === []) {
                if ($builtToppings !== []) {
                    $toppingScore = max(0.15, 1.0 - count($builtToppings) * 0.22);
                    $notes[] = $labelPrefix.'Wanted plain cheese without extra toppings.';
                }
            } else {
                $expectedIds = [];
                foreach ($specToppings as $rule) {
                    $expectedIds[$rule['toppingId']] = true;
                }

                $ruleSum = 0.0;
                foreach ($specToppings as $rule) {
                    $tid = $rule['toppingId'];
                    $zone = $rule['zone'] ?? 'full';
                    $targetCount = (int) ($rule['targetCount'] ?? GameCatalogService::STANDARD_TOPPING_COUNT);
                    $ing = $this->catalog->ingredientById($tid);
                    $ingName = $ing ? $ing->short_name : str_replace('_', ' ', $tid);

                    $matching = array_values(array_filter(
                        $builtToppings,
                        static fn (array $t): bool => ($t['toppingId'] ?? '') === $tid
                    ));

                    if ($matching === []) {
                        $notes[] = $labelPrefix.'Forgot '.$ingName.'.';

                        continue;
                    }

                    $inZone = 0;
                    foreach ($matching as $t) {
                        if ($this->isPointInZone((float) ($t['nx'] ?? 0), (float) ($t['ny'] ?? 0), $zone)) {
                            $inZone++;
                        }
                    }
                    $outZone = count($matching) - $inZone;
                    $minNeeded = max(2, $targetCount);
                    $countRatio = min(1.0, max(0.0, $inZone / $minNeeded));
                    $zonePurity = $inZone / count($matching);
                    $overPenalty = max(0.0, (count($matching) - $targetCount) * 0.06);
                    $score = min(1.0, max(0.0, $countRatio * 0.62 + $zonePurity * 0.38 - $overPenalty));

                    if ($outZone > 0 && $zone !== 'full') {
                        $notes[] = $labelPrefix.'Keep '.$ingName.' strictly on '.($zoneLabels[$zone] ?? $zone).'.';
                    } elseif ($inZone < $minNeeded) {
                        $deficit = $minNeeded - $inZone;
                        $notes[] = $labelPrefix.'Needed '.$deficit.' more '.$ingName.'.';
                    } elseif ($overPenalty > 0.05) {
                        $notes[] = $labelPrefix.'Too much '.$ingName.'.';
                    }
                    $ruleSum += $score;
                }

                $unexpected = 0;
                foreach ($builtToppings as $t) {
                    if (! isset($expectedIds[$t['toppingId'] ?? ''])) {
                        $unexpected++;
                    }
                }
                $extraPenalty = min(0.65, $unexpected * 0.18);
                if ($unexpected > 0) {
                    $notes[] = $labelPrefix.'Included '.$unexpected.' unrequested topping'.($unexpected === 1 ? '' : 's').'.';
                }
                $toppingScore = min(1.0, max(0.0, ($ruleSum / count($specToppings)) - $extraPenalty));
            }

            $bakeProgress = (float) ($built['bakeProgress'] ?? 0.0);
            $doneness = $this->resolveDoneness($bakeProgress, $ovenSweetSpotBonus);
            $bakePref = $spec['bakePreference'] ?? 'regular';

            if ($bakePref === 'regular') {
                $bakeScore = match ($doneness) {
                    'golden' => 1.0,
                    'wellDone' => 0.62,
                    'underbaked' => 0.40,
                    'raw' => 0.08,
                    default => 0.10,
                };
                if ($doneness === 'wellDone') {
                    $notes[] = $labelPrefix.'Too crispy — wanted a classic golden bake.';
                } elseif ($doneness === 'underbaked') {
                    $notes[] = $labelPrefix.'Pulled early — bake until the green band.';
                } elseif ($doneness === 'raw') {
                    $notes[] = $labelPrefix.'Crust was still raw!';
                } elseif ($doneness === 'burnt') {
                    $notes[] = $labelPrefix.'Burnt in the oven!';
                }
            } else {
                $bakeScore = match ($doneness) {
                    'wellDone' => 1.0,
                    'golden' => 0.62,
                    'underbaked' => 0.30,
                    'raw' => 0.06,
                    default => 0.20,
                };
                if ($doneness === 'golden') {
                    $notes[] = $labelPrefix.'Wanted crisp well-done (upper band).';
                } elseif ($doneness === 'underbaked') {
                    $notes[] = $labelPrefix.'Needed much longer bake for crispy crust.';
                } elseif ($doneness === 'raw') {
                    $notes[] = $labelPrefix.'Crust was still raw.';
                } elseif ($doneness === 'burnt') {
                    $notes[] = $labelPrefix.'Baked past crispy into burnt.';
                }
            }

            $targetSlices = (int) ($spec['targetSlices'] ?? 6);
            $builtSlices = (int) ($built['sliceCount'] ?? 1);
            $sliceDiff = abs($builtSlices - $targetSlices);
            if ($sliceDiff === 0) {
                $sliceScore = 1.0;
            } elseif ($sliceDiff <= 2) {
                $sliceScore = 0.58;
                $notes[] = $labelPrefix."Wanted {$targetSlices} slices, cut {$builtSlices}.";
            } else {
                $sliceScore = 0.20;
                $notes[] = $labelPrefix."Needed {$targetSlices} slices (got {$builtSlices}).";
            }

            $sumDough += $doughScore;
            $sumSauceCheese += $sauceCheeseScore;
            $sumToppings += $toppingScore;
            $sumBake += $bakeScore;
            $sumSlice += $sliceScore;
        }

        $avgDough = $sumDough / $count;
        $avgSauceCheese = $sumSauceCheese / $count;
        $avgToppings = $sumToppings / $count;
        $avgBake = $sumBake / $count;
        $avgSlice = $sumSlice / $count;

        $foodScore = min(1.0, max(0.0, (
            $avgDough * 0.15 +
            $avgSauceCheese * 0.25 +
            $avgToppings * 0.30 +
            $avgBake * 0.20 +
            $avgSlice * 0.10
        )));

        $patience = min(1.0, max(0.0, $patienceRemainingRatio));
        $service = min(1.0, max(0.0, $patience / 0.60));
        $completeness = $count / max(1, count($specs));
        $totalScore = $foodScore * (0.75 + $service * 0.25) * $completeness;

        if ($patience <= 0.32) {
            array_unshift($notes, 'They waited a bit long — quicker bakes earn bigger tips.');
        }

        if (
            $totalScore >= 0.93
            && $patience > 0.32
            && $avgDough == 1.0
            && $avgSauceCheese >= 0.92
            && $avgToppings >= 0.92
            && $avgBake >= 0.92
            && $avgSlice == 1.0
        ) {
            $outcome = 'perfect';
            $tier = 'ecstatic';
            if ($notes === []) {
                $notes[] = 'Flawless crust, toppings, bake, and crisp cuts!';
            }
        } elseif ($totalScore >= 0.62) {
            $outcome = 'acceptable';
            $tier = ($totalScore >= 0.80 && $patience > 0.32) ? 'happy' : 'okay';
            if ($notes === []) {
                $notes[] = 'Tasty bake — tighten precision for a 100% Perfect!';
            }
        } else {
            $outcome = 'failed';
            $tier = 'disappointed';
        }

        $basePay = 0;
        foreach ($specs as $sp) {
            $basePay += (int) ($sp['basePay'] ?? 18);
        }

        $basePay = (int) round($basePay * 0.62);
        $coinsEarned = match ($outcome) {
            'perfect' => $basePay,
            'acceptable' => (int) round($basePay * (0.56 + $totalScore * 0.36)),
            default => (int) round($basePay * 0.15),
        };

        $sideBonusCoins = 0;
        $sideTipBonus = 0;
        $requestedSideId = isset($order['sideItemId']) && is_string($order['sideItemId']) ? $order['sideItemId'] : null;
        if ($requestedSideId !== null && $requestedSideId !== '') {
            $side = $this->catalog->sideItemById($requestedSideId);
            if ($side !== null) {
                if ($packedSideId === $requestedSideId) {
                    $sideBonusCoins = (int) $side->price_coins;
                    $sideTipBonus = max(2, (int) round($side->price_coins * 0.45));
                } else {
                    $notes[] = 'Forgot to pack the '.$side->name.' side on the Slice desk.';
                }
            }
        }

        $isVipCritic = (bool) ($order['isVipCritic'] ?? false);
        $vipMultiplier = ($isVipCritic && $outcome !== 'failed') ? 2.0 : 1.0;

        $coinsEarned = (int) round(($coinsEarned + $sideBonusCoins) * $vipMultiplier);

        $streakMult = $outcome === 'perfect'
            ? ($currentPerfectStreak >= 9 ? 0.22 : ($currentPerfectStreak >= 4 ? 0.15 : ($currentPerfectStreak >= 2 ? 0.08 : 0.0)))
            : 0.0;

        $rawTip = $outcome === 'failed'
            ? 0
            : (int) round(($basePay * (0.06 + $totalScore * 0.13) * $service * $tipMultiplier + $sideTipBonus) * $vipMultiplier);
        $rushBonus = ($isRushHour && $outcome !== 'failed' && $patience >= 0.60) ? max(2, (int) round($rawTip * 0.15)) : 0;
        $streakBonus = $rawTip > 0 ? (int) round($rawTip * $streakMult) : 0;

        $xpEarned = match ($outcome) {
            'perfect' => 38 * $count,
            'acceptable' => 24 * $count,
            default => 8 * $count,
        };
        if ($isVipCritic && $outcome !== 'failed') {
            $xpEarned = (int) round($xpEarned * 1.5);
        }

        return [
            'doughScore' => $avgDough,
            'sauceCheeseScore' => $avgSauceCheese,
            'toppingScore' => $avgToppings,
            'bakeScore' => $avgBake,
            'sliceScore' => $avgSlice,
            'craftScore' => $foodScore,
            'serviceScore' => $service,
            'totalScore' => $totalScore,
            'patienceRatio' => $patience,
            'outcome' => $outcome,
            'reactionTier' => $tier,
            'coinsEarned' => $coinsEarned,
            'tipEarned' => $rawTip + $streakBonus + $rushBonus,
            'streakBonusCoins' => $streakBonus,
            'rushBonusCoins' => $rushBonus,
            'sideBonusCoins' => $sideBonusCoins,
            'isVipCritic' => $isVipCritic,
            'xpEarned' => $xpEarned,
            'feedbackNotes' => array_slice($notes, 0, 3),
        ];
    }
}
