import { pantryUse } from './pantry';
import walkIns from '../../../database/data/walkins.json';
import { formatZoneLabel } from './assets.js';
import { catalogCharacter, catalogIngredient, catalogSideItem, getCatalogs, weatherForDay } from './store.js';

const MEAT_TOPPINGS = new Set([
    'pepperoni', 'sausage', 'ham', 'bacon', 'chicken', 'anchovies', 'shrimp', 'prosciutto', 'salami',
]);

const DOUGH_RADIUS_NORM = 0.83;
const GRID_SIZE = 20;

const SAMPLE_POINTS = (() => {
    const pts = [];
    const r = DOUGH_RADIUS_NORM;
    const rSq = r * r;
    for (let x = 0; x < GRID_SIZE; x++) {
        for (let y = 0; y < GRID_SIZE; y++) {
            const px = -r + (x / (GRID_SIZE - 1)) * (r * 2.0);
            const py = -r + (y / (GRID_SIZE - 1)) * (r * 2.0);
            if (px * px + py * py <= rSq) {
                pts.push([px, py]);
            }
        }
    }
    return pts;
})();

export function xpNeededForLevel(level) {
    return 150 + Math.max(0, Number(level || 1) - 1) * 85;
}

export function estimateCoverage(strokes, brushRadiusNorm, zone = 'full', matchSauce = null) {
    if (!Array.isArray(strokes) || strokes.length === 0 || SAMPLE_POINTS.length === 0) {
        return 0;
    }
    const filtered = matchSauce === null
        ? strokes
        : strokes.filter((pt) => (pt.sauce || null) === matchSauce);
    if (filtered.length === 0) return 0;

    const rSq = brushRadiusNorm * brushRadiusNorm;
    let zoneTotal = 0;
    let covered = 0;
    for (let i = 0; i < SAMPLE_POINTS.length; i++) {
        const [sx, sy] = SAMPLE_POINTS[i];
        if (zone !== 'full' && !isPointInZone(sx, sy, zone)) continue;
        zoneTotal++;
        for (let j = 0; j < filtered.length; j++) {
            const pt = filtered[j];
            const dx = sx - Number(pt.dx ?? pt[0] ?? 0);
            const dy = sy - Number(pt.dy ?? pt[1] ?? 0);
            if (dx * dx + dy * dy <= rSq) {
                covered++;
                break;
            }
        }
    }
    return zoneTotal > 0 ? covered / zoneTotal : 0;
}

export function isPointInZone(nx, ny, zone) {
    switch (zone) {
        case 'leftHalf': return nx <= 0.04;
        case 'rightHalf': return nx >= -0.04;
        case 'topLeft': return nx <= 0.04 && ny <= 0.04;
        case 'topRight': return nx >= -0.04 && ny <= 0.04;
        case 'bottomLeft': return nx <= 0.04 && ny >= -0.04;
        case 'bottomRight': return nx >= -0.04 && ny >= -0.04;
        default: return true;
    }
}

export function resolveDoneness(bakeProgress, sweetSpotBonus = 0) {
    const bonus = Math.min(0.12, Math.max(0, Number(sweetSpotBonus || 0)));
    const goldenLow = Math.min(0.62, Math.max(0.54, 0.62 - bonus * 0.45));
    const goldenHigh = Math.min(0.91, Math.max(0.85, 0.85 + bonus * 0.45));
    const wellDoneHigh = Math.min(0.99, Math.max(0.96, 0.96 + bonus * 0.25));

    if (bakeProgress < 0.30) return 'raw';
    if (bakeProgress < goldenLow) return 'underbaked';
    if (bakeProgress <= goldenHigh) return 'golden';
    if (bakeProgress <= wellDoneHigh) return 'wellDone';
    return 'burnt';
}

export function gradeOrderLocally({
    order,
    builtPizzas,
    patienceRemainingRatio,
    tipMultiplier,
    currentPerfectStreak = 0,
    ovenSweetSpotBonus = 0,
    brushRadius = 0.23,
    packedSideId = null,
    isRushHour = false,
}) {
    const specs = order?.pizzas || [];
    const builtList = builtPizzas || [];
    const count = Math.min(specs.length, builtList.length);
    if (count === 0) {
        return {
            doughScore: 0,
            sauceCheeseScore: 0,
            toppingScore: 0,
            bakeScore: 0,
            sliceScore: 0,
            craftScore: 0,
            serviceScore: 0,
            totalScore: 0,
            patienceRatio: 0,
            outcome: 'failed',
            reactionTier: 'disappointed',
            coinsEarned: 0,
            tipEarned: 0,
            streakBonusCoins: 0,
            xpEarned: 5,
            feedbackNotes: ['No pizza was served.'],
        };
    }

    const doughLabels = { classic: 'Classic Dough', wheat: 'Wheat Dough' };
    const sauceLabels = {
        none: 'No Sauce',
        tomato: 'Tomato Sauce',
        pesto: 'Basil Pesto',
        whiteGarlic: 'Garlic Cream',
    };

    let sumDough = 0;
    let sumSauceCheese = 0;
    let sumToppings = 0;
    let sumBake = 0;
    let sumSlice = 0;
    const notes = [];

    for (let i = 0; i < count; i++) {
        const spec = specs[i];
        const built = builtList[i];
        const labelPrefix = count > 1 ? `Pie ${i + 1}: ` : '';

        const specDough = spec.dough || 'classic';
        const builtDough = built.dough || 'classic';
        const doughScore = builtDough === specDough ? 1.0 : 0.18;
        if (doughScore < 1.0) {
            notes.push(`${labelPrefix}Wanted ${doughLabels[specDough] || specDough} crust.`);
        }

        const specSauce = spec.sauce || 'tomato';
        const specSauceLeft = spec.sauceLeft || null;
        const specSauceRight = spec.sauceRight || null;
        const builtSauce = built.sauce || 'tomato';
        const rawSauceStrokes = Array.isArray(built.sauceStrokes) ? built.sauceStrokes : [];
        const taggedSauceStrokes = rawSauceStrokes.map((pt) => (pt.sauce ? pt : { ...pt, sauce: builtSauce }));
        const rawCheeseStrokes = Array.isArray(built.cheeseStrokes) ? built.cheeseStrokes : [];

        const sauceCov = rawSauceStrokes.length > 0
            ? (builtSauce === 'none' && !specSauceLeft ? 0 : estimateCoverage(taggedSauceStrokes, brushRadius * 0.86))
            : Number(built.sauceCoverage || 0);
        const cheeseCov = rawCheeseStrokes.length > 0
            ? estimateCoverage(rawCheeseStrokes, brushRadius * 0.74)
            : Number(built.cheeseCoverage || 0);

        let saucePart = 1.0;
        if (specSauceLeft && specSauceRight && specSauceLeft !== specSauceRight) {
            const leftScore = specSauceLeft === 'none'
                ? (estimateCoverage(taggedSauceStrokes, brushRadius * 0.86, 'leftHalf') < 0.12 ? 1.0 : 0.2)
                : Math.min(1.0, estimateCoverage(taggedSauceStrokes, brushRadius * 0.86, 'leftHalf', specSauceLeft) / 0.82);
            const rightScore = specSauceRight === 'none'
                ? (estimateCoverage(taggedSauceStrokes, brushRadius * 0.86, 'rightHalf') < 0.12 ? 1.0 : 0.2)
                : Math.min(1.0, estimateCoverage(taggedSauceStrokes, brushRadius * 0.86, 'rightHalf', specSauceRight) / 0.82);
            saucePart = (leftScore + rightScore) * 0.5;
            if (saucePart < 0.90) {
                notes.push(`${labelPrefix}Wanted ${sauceLabels[specSauceLeft] || specSauceLeft} on left and ${sauceLabels[specSauceRight] || specSauceRight} on right.`);
            }
        } else if (specSauce === 'none') {
            saucePart = (builtSauce === 'none' || sauceCov < 0.08) ? 1.0 : 0.15;
            if (saucePart < 0.5) notes.push(`${labelPrefix}Asked for no sauce.`);
        } else if (rawSauceStrokes.length > 0) {
            const matchCov = estimateCoverage(taggedSauceStrokes, brushRadius * 0.86, 'full', specSauce);
            if (matchCov <= 0.04 && builtSauce !== specSauce) {
                saucePart = 0.12;
                notes.push(`${labelPrefix}Wrong sauce — needed ${sauceLabels[specSauce] || specSauce}.`);
            } else {
                saucePart = Math.min(1.0, Math.max(0, matchCov / 0.88));
                if (saucePart < 0.90) {
                    notes.push(`${labelPrefix}Spread ${sauceLabels[specSauce] || specSauce} evenly to the crust edge.`);
                }
            }
        } else if (builtSauce !== specSauce) {
            saucePart = 0.12;
            notes.push(`${labelPrefix}Wrong sauce — needed ${sauceLabels[specSauce] || specSauce}.`);
        } else {
            saucePart = Math.min(1.0, Math.max(0, sauceCov / 0.88));
            if (saucePart < 0.90) {
                notes.push(`${labelPrefix}Spread ${sauceLabels[specSauce] || specSauce} evenly to the crust edge.`);
            }
        }

        const wantCheese = spec.wantCheese !== false;
        const cheeseZone = spec.cheeseZone || (wantCheese ? 'full' : 'none');
        let cheesePart = 1.0;
        if (cheeseZone === 'none' || !wantCheese) {
            cheesePart = cheeseCov < 0.08 ? 1.0 : 0.15;
            if (cheesePart < 0.5) notes.push(`${labelPrefix}Asked for no cheese.`);
        } else if (cheeseZone === 'leftHalf' || cheeseZone === 'rightHalf') {
            const otherZone = cheeseZone === 'leftHalf' ? 'rightHalf' : 'leftHalf';
            const targetCov = estimateCoverage(rawCheeseStrokes, brushRadius * 0.74, cheeseZone);
            const leakCov = estimateCoverage(rawCheeseStrokes, brushRadius * 0.74, otherZone);
            cheesePart = Math.min(1.0, Math.max(0, (targetCov / 0.82) - Math.max(0, leakCov - 0.16) * 0.75));
            if (cheesePart < 0.90) {
                notes.push(`${labelPrefix}Keep mozzarella strictly on the ${formatZoneLabel(cheeseZone)}.`);
            }
        } else {
            cheesePart = Math.min(1.0, Math.max(0, cheeseCov / 0.88));
            if (cheesePart < 0.90) {
                notes.push(`${labelPrefix}Spread a fuller, even coat of mozzarella.`);
            }
        }
        let sauceCheeseScore = (saucePart + cheesePart) * 0.5;

        const dietaryTag = order?.dietaryTag || null;
        let finalDoughScore = doughScore;
        if (dietaryTag) {
            const hasMeat = (built.toppings || []).some((bt) => MEAT_TOPPINGS.has(bt.toppingId));
            if ((dietaryTag === 'vegetarian' || dietaryTag === 'vegan') && hasMeat) {
                sauceCheeseScore = Math.min(sauceCheeseScore, 0.45);
                notes.push(`${labelPrefix}Dietary alert: guest requested no meat!`);
            }
            if ((dietaryTag === 'vegan' || dietaryTag === 'dairy_free') && cheeseCov >= 0.08) {
                sauceCheeseScore = Math.min(sauceCheeseScore, 0.40);
                notes.push(`${labelPrefix}Allergy alert: guest requested dairy-free (no cheese)!`);
            }
            if (dietaryTag === 'wheat_only' && builtDough !== 'wheat') {
                finalDoughScore = 0.15;
                notes.push(`${labelPrefix}Dietary alert: guest requested 100% Wheat dough!`);
            }
        }

        const specToppings = spec.toppings || [];
        const builtToppings = built.toppings || [];
        let toppingScore = 1.0;

        if (specToppings.length === 0) {
            if (builtToppings.length > 0) {
                toppingScore = Math.max(0.15, 1.0 - builtToppings.length * 0.22);
                notes.push(`${labelPrefix}Wanted plain cheese without extra toppings.`);
            }
        } else {
            const expectedIds = new Set(specToppings.map((r) => r.toppingId));
            let ruleSum = 0;

            for (const rule of specToppings) {
                const tid = rule.toppingId;
                const zone = rule.zone || 'full';
                const targetCount = Number(rule.targetCount ?? 6);
                const ing = catalogIngredient(tid);
                const ingName = ing?.shortName || tid.replaceAll('_', ' ');

                const matching = builtToppings.filter((t) => t.toppingId === tid);
                if (matching.length === 0) {
                    notes.push(`${labelPrefix}Forgot ${ingName}.`);
                    continue;
                }

                let inZone = 0;
                for (const t of matching) {
                    if (isPointInZone(Number(t.nx || 0), Number(t.ny || 0), zone)) inZone++;
                }
                const outZone = matching.length - inZone;
                const minNeeded = Math.max(2, targetCount);
                const countRatio = Math.min(1.0, Math.max(0, inZone / minNeeded));
                const zonePurity = inZone / matching.length;
                const overPenalty = Math.max(0, (matching.length - targetCount) * 0.06);
                const score = Math.min(1.0, Math.max(0, countRatio * 0.62 + zonePurity * 0.38 - overPenalty));

                if (outZone > 0 && zone !== 'full') {
                    notes.push(`${labelPrefix}Keep ${ingName} strictly on ${formatZoneLabel(zone)}.`);
                } else if (inZone < minNeeded) {
                    notes.push(`${labelPrefix}Needed ${minNeeded - inZone} more ${ingName}.`);
                } else if (overPenalty > 0.05) {
                    notes.push(`${labelPrefix}Too much ${ingName}.`);
                }
                ruleSum += score;
            }

            let unexpected = 0;
            for (const t of builtToppings) {
                if (!expectedIds.has(t.toppingId)) unexpected++;
            }
            const extraPenalty = Math.min(0.65, unexpected * 0.18);
            if (unexpected > 0) {
                notes.push(`${labelPrefix}Included ${unexpected} unrequested topping${unexpected === 1 ? '' : 's'}.`);
            }
            toppingScore = Math.min(1.0, Math.max(0, (ruleSum / specToppings.length) - extraPenalty));
        }

        const bakeProgress = Number(built.bakeProgress || 0);
        const doneness = resolveDoneness(bakeProgress, ovenSweetSpotBonus);
        const bakePref = spec.bakePreference || 'regular';
        let bakeScore = 0.10;

        if (bakePref === 'regular') {
            bakeScore = doneness === 'golden' ? 1.0
                : doneness === 'wellDone' ? 0.62
                : doneness === 'underbaked' ? 0.40
                : doneness === 'raw' ? 0.08 : 0.10;
            if (doneness === 'wellDone') notes.push(`${labelPrefix}Too crispy — wanted a classic golden bake.`);
            else if (doneness === 'underbaked') notes.push(`${labelPrefix}Pulled early — bake until the green band.`);
            else if (doneness === 'raw') notes.push(`${labelPrefix}Crust was still raw!`);
            else if (doneness === 'burnt') notes.push(`${labelPrefix}Burnt in the oven!`);
        } else {
            bakeScore = doneness === 'wellDone' ? 1.0
                : doneness === 'golden' ? 0.62
                : doneness === 'underbaked' ? 0.30
                : doneness === 'raw' ? 0.06 : 0.20;
            if (doneness === 'golden') notes.push(`${labelPrefix}Wanted crisp well-done (upper band).`);
            else if (doneness === 'underbaked') notes.push(`${labelPrefix}Needed much longer bake for crispy crust.`);
            else if (doneness === 'raw') notes.push(`${labelPrefix}Crust was still raw.`);
            else if (doneness === 'burnt') notes.push(`${labelPrefix}Baked past crispy into burnt.`);
        }

        const targetSlices = Number(spec.targetSlices || 6);
        const builtSlices = Number(built.sliceCount || 1);
        const sliceDiff = Math.abs(builtSlices - targetSlices);
        let sliceScore = 0.20;
        if (sliceDiff === 0) {
            sliceScore = 1.0;
        } else if (sliceDiff <= 2) {
            sliceScore = 0.58;
            notes.push(`${labelPrefix}Wanted ${targetSlices} slices, cut ${builtSlices}.`);
        } else {
            notes.push(`${labelPrefix}Needed ${targetSlices} slices (got ${builtSlices}).`);
        }

        sumDough += finalDoughScore;
        sumSauceCheese += sauceCheeseScore;
        sumToppings += toppingScore;
        sumBake += bakeScore;
        sumSlice += sliceScore;
    }

    const avgDough = sumDough / count;
    const avgSauceCheese = sumSauceCheese / count;
    const avgToppings = sumToppings / count;
    const avgBake = sumBake / count;
    const avgSlice = sumSlice / count;

    const foodScore = Math.min(1.0, Math.max(0,
        avgDough * 0.15 +
        avgSauceCheese * 0.25 +
        avgToppings * 0.30 +
        avgBake * 0.20 +
        avgSlice * 0.10
    ));

    const patience = Math.min(1.0, Math.max(0, Number(patienceRemainingRatio || 0)));
    const service = Math.min(1.0, Math.max(0, patience / 0.60));
    const completeness = count / Math.max(1, specs.length);
    const totalScore = foodScore * (0.75 + service * 0.25) * completeness;

    if (patience <= 0.32) {
        notes.unshift('They waited a bit long — quicker bakes earn bigger tips.');
    }

    let outcome = 'failed';
    let reactionTier = 'disappointed';
    if (
        totalScore >= 0.93
        && patience > 0.32
        && avgDough === 1.0
        && avgSauceCheese >= 0.92
        && avgToppings >= 0.92
        && avgBake >= 0.92
        && avgSlice === 1.0
    ) {
        outcome = 'perfect';
        reactionTier = 'ecstatic';
        if (notes.length === 0) notes.push('Flawless crust, toppings, bake, and crisp cuts!');
    } else if (totalScore >= 0.62) {
        outcome = 'acceptable';
        reactionTier = (totalScore >= 0.80 && patience > 0.32) ? 'happy' : 'okay';
        if (notes.length === 0) notes.push('Tasty bake — tighten precision for a 100% Perfect!');
    }

    let basePay = 0;
    for (const sp of specs) {
        basePay += Math.min(65, Math.max(8, Number(sp.basePay ?? 18)));
    }

    basePay = Math.round(basePay * 0.62);
    const rawCoinsEarned = outcome === 'perfect'
        ? basePay
        : outcome === 'acceptable'
        ? Math.round(basePay * (0.56 + totalScore * 0.36))
        : Math.round(basePay * 0.15);

    let sideBonusCoins = 0;
    let sideTipBonus = 0;
    const requestedSideId = order?.sideItemId || null;
    if (requestedSideId) {
        const side = catalogSideItem(requestedSideId);
        if (side) {
            if (packedSideId === requestedSideId) {
                sideBonusCoins = Number(side.priceCoins || 6);
                sideTipBonus = Math.max(2, Math.round(sideBonusCoins * 0.45));
            } else {
                notes.push(`Forgot to pack the ${side.name} side on the Slice desk.`);
            }
        }
    }

    const isVipCritic = Boolean(order?.isVipCritic);
    const vipMult = (isVipCritic && outcome !== 'failed') ? 2.0 : 1.0;
    const coinsEarned = Math.round((rawCoinsEarned + sideBonusCoins) * vipMult);

    const streakMult = outcome === 'perfect'
        ? (currentPerfectStreak >= 9 ? 0.22 : currentPerfectStreak >= 4 ? 0.15 : currentPerfectStreak >= 2 ? 0.08 : 0)
        : 0;

    const rawTip = outcome === 'failed'
        ? 0
        : Math.round((basePay * (0.06 + totalScore * 0.13) * service * Number(tipMultiplier || 1) + sideTipBonus) * vipMult);
    const rushBonusCoins = (isRushHour && outcome !== 'failed' && patience >= 0.60) ? Math.max(2, Math.round(rawTip * 0.15)) : 0;
    const streakBonusCoins = rawTip > 0 ? Math.round(rawTip * streakMult) : 0;

    let xpEarned = outcome === 'perfect' ? 38 * count : outcome === 'acceptable' ? 24 * count : 8 * count;
    if (isVipCritic && outcome !== 'failed') xpEarned = Math.round(xpEarned * 1.5);

    return {
        doughScore: avgDough,
        sauceCheeseScore: avgSauceCheese,
        toppingScore: avgToppings,
        bakeScore: avgBake,
        sliceScore: avgSlice,
        craftScore: foodScore,
        serviceScore: service,
        totalScore,
        patienceRatio: patience,
        outcome,
        reactionTier,
        coinsEarned,
        tipEarned: rawTip + streakBonusCoins + rushBonusCoins,
        streakBonusCoins,
        rushBonusCoins,
        sideBonusCoins,
        isVipCritic,
        xpEarned,
        feedbackNotes: notes.slice(0, 3),
    };
}

export function applyOrderLocally(state, { order, builtPizzas, patienceRemainingRatio, ingredientSpend, isDelivery, packedSideId = null, isRushHour = false, hearthStokeBonus = 0 }) {
    const perks = state.perks || {};
    const weather = weatherForDay(Number(state.currentDay || 1));
    const tipMult = Number(perks.tipMultiplier || 1) + Number(weather.tipMultiplierBonus || 0);

    const grade = gradeOrderLocally({
        order,
        builtPizzas,
        patienceRemainingRatio,
        tipMultiplier: tipMult,
        currentPerfectStreak: Number(state.currentPerfectStreak || 0),
        ovenSweetSpotBonus: Number(perks.ovenSweetSpotBonus || 0) + Number(hearthStokeBonus || 0),
        brushRadius: Number(perks.ladleBrushRadius || 0.23),
        packedSideId,
        isRushHour,
    });

    const boostedCoins = Math.round(grade.coinsEarned * Number(perks.craftPayMultiplier || 1));
    const discountedSpend = pantryUse(Number(ingredientSpend || 0), Number(perks.ingredientCostMultiplier || 1));
    const earned = boostedCoins + Number(grade.tipEarned || 0);
    const xpGain = Math.round(grade.xpEarned * Number(perks.xpMultiplier || 1));
    const pizzaCount = (order?.pizzas || []).length || 1;
    const deliveryGemBonus = (isDelivery && grade.outcome === 'perfect') ? 1 : 0;
    const vipGemBonus = (Boolean(order?.isVipCritic) && grade.outcome !== 'failed') ? 2 : 0;
    if (vipGemBonus > 0) {
        state.viralBuzzDay = Number(state.currentDay || 1) + 1;
    }

    const nextStreak = grade.outcome === 'perfect' ? (Number(state.currentPerfectStreak || 0) + 1) : 0;
    const bestStreak = Math.max(nextStreak, Number(state.bestPerfectStreak || 0));

    let level = Number(state.chefLevel || 1);
    let xp = Number(state.chefXp || 0) + xpGain;
    const unlocks = [];
    const tutorials = [];

    while (level < 99 && xp >= xpNeededForLevel(level)) {
        xp -= xpNeededForLevel(level);
        level++;
        const lvCoins = 12 + Math.min(18, Math.max(1, level));
        unlocks.push({
            category: 'Chef Level Up',
            title: `Reached Chef Level ${level}!`,
            subtitle: 'Your baking craft is growing on Maple Street.',
            assetPath: 'assets/images/characters/main_chef_happy.webp',
            bonusCoins: lvCoins,
            bonusGems: 1,
        });
        state.coins = Math.min(9999999, Number(state.coins || 0) + lvCoins);
        state.gems = Math.min(999999, Number(state.gems || 0) + 1);
    }

    state.hasStarted = true;
    state.isEmpty = false;
    state.pantryUnits = Math.max(0, (state.pantryUnits ?? 100) - discountedSpend);
    state.coins = Math.min(9999999, Math.max(0, Number(state.coins || 0) + earned));
    state.gems = Math.min(999999, Number(state.gems || 0) + deliveryGemBonus + vipGemBonus);
    if (vipGemBonus > 0) {
        unlocks.push({
            category: 'VIP Critic Rave Review!',
            title: 'Viral Buzz Tomorrow (+25% Tips)',
            subtitle: 'Maple Street foodies loved the review! Expect +25% tips all next shift.',
            assetPath: 'assets/images/ui/icon_star.webp',
            bonusCoins: 0,
            bonusGems: vipGemBonus,
        });
    }
    state.chefLevel = level;
    state.chefXp = xp;
    state.xpNeeded = xpNeededForLevel(level);
    state.totalPizzasServed = Number(state.totalPizzasServed || 0) + pizzaCount;
    state.totalOrdersServed = Number(state.totalOrdersServed || 0) + 1;
    state.currentPerfectStreak = nextStreak;
    state.bestPerfectStreak = bestStreak;
    state.isComboFever = nextStreak >= 3;
    state.lifetimeCoinsEarned = Number(state.lifetimeCoinsEarned || 0) + earned;

    // Update character affinity & loyalty milestones
    if (order.isStoryOrder || order.id.startsWith('story_')) {
        state.attemptedStoryOrders = [...new Set([...(state.attemptedStoryOrders || []), order.id])];
    }
    const charId = order.characterId;
    state.serviceGuests = [...new Set([...(state.serviceGuests || []), charId])];
    const affMap = { ...(state.characterAffinity || { nonno_bruno: 10 }) };
    const affDelta = grade.outcome === 'perfect' ? 4 : (grade.outcome === 'acceptable' ? 2 : -1);
    if (!charId.startsWith('guest_') && charId !== 'dispatch') affMap[charId] = Math.min(100, Math.max(0, Number(affMap[charId] || 0) + affDelta));
    state.characterAffinity = affMap;

    const char = catalogCharacter(charId);
    if (char && char.id === charId && char.keepsakeId) {
        const keeps = [...(state.unlockedKeepsakes || [])];
        const sigs = [...(state.unlockedSignatures || [])];
        if (affMap[charId] >= 50 && !keeps.includes(char.keepsakeId)) {
            keeps.push(char.keepsakeId);
            state.unlockedKeepsakes = keeps;
            state.gems += 1;
            unlocks.push({
                category: 'Friendship Gift',
                title: char.keepsakeTitle,
                subtitle: `${char.keepsakeDescription || ''} (${char.perkLabel || ''} permanently!)`,
                assetPath: 'assets/images/ui/icon_keepsake.webp',
                bonusCoins: 0,
                bonusGems: 1,
            });
        }
        if (affMap[charId] >= 100 && char.signatureId && !sigs.includes(char.signatureId)) {
            sigs.push(char.signatureId);
            state.unlockedSignatures = sigs;
            state.gems += 2;
            unlocks.push({
                category: 'Special Order Unlocked',
                title: char.signatureName,
                subtitle: 'Best-friend special order unlocked in your Maple Street rotation!',
                assetPath: `assets/images/characters/${charId}_happy.webp`,
                bonusCoins: 0,
                bonusGems: 2,
            });
        }
    }

    // Evaluate newly unlocked ingredients & recipes locally
    const catalogs = getCatalogs();
    const completedSet = new Set(state.completedChapters || []);
    const seenSet = new Set(state.seenTutorials || []);
    const unlockedIng = new Set(state.unlockedIngredients || ['pepperoni', 'mushroom', 'basil']);
    const unlockedRec = new Set(state.unlockedRecipes || ['classic_cheese', 'pepperoni_classic', 'margherita']);
    const curCh = Number(state.currentChapter || 1);

    for (const item of catalogs.ingredients || []) {
        if (!unlockedIng.has(item.id) && (level >= item.unlockLevel || curCh >= item.unlockChapter || completedSet.has(item.unlockChapter - 1))) {
            unlockedIng.add(item.id);
            unlocks.push({
                category: 'New Topping',
                title: item.name,
                subtitle: item.description,
                assetPath: item.assetPath,
                bonusCoins: 0,
                bonusGems: 0,
            });
            const tipId = `tut_ing_${item.id}`;
            if (!seenSet.has(tipId)) {
                tutorials.push({
                    id: tipId,
                    badge: 'Topping Guide',
                    title: `How to Use ${item.name}`,
                    body: item.description,
                    tipLine: `Use ${item.standardPortion} pieces for each pizza that calls for ${item.name}. A portion costs ${item.costPerPortion} coins.`,
                    assetPath: item.assetPath,
                });
            }
        }
    }

    for (const recipe of catalogs.recipes || []) {
        if (unlockedRec.has(recipe.id)) continue;
        const hasAll = (recipe.toppings || []).every((t) => unlockedIng.has(t.toppingId));
        if (hasAll && (level >= recipe.unlockLevel || curCh >= recipe.unlockChapter)) {
            unlockedRec.add(recipe.id);
            unlocks.push({
                category: 'New Recipe',
                title: recipe.name,
                subtitle: recipe.description,
                assetPath: `assets/images/ui/recipe_${recipe.id}.webp`,
                bonusCoins: 0,
                bonusGems: 0,
            });
            const tipId = `tut_rec_${recipe.id}`;
            if (!seenSet.has(tipId)) {
                const sauceLbl = recipe.sauce === 'pesto' ? 'Basil Pesto'
                    : recipe.sauce === 'whiteGarlic' ? 'Garlic Cream'
                    : recipe.sauce === 'none' ? 'No Sauce' : 'Tomato Sauce';
                const doughLbl = recipe.dough === 'wheat' ? 'Wheat Dough' : 'Classic Dough';
                const topText = !(recipe.toppings || []).length
                    ? `No toppings needed (just ${sauceLbl} + Cheese).`
                    : `Exact amounts: ${recipe.toppings.map((t) => {
                        const name = catalogIngredient(t.toppingId)?.name || t.toppingId.replaceAll('_', ' ');
                        const zone = t.zone && t.zone !== 'full' ? ` (${formatZoneLabel(t.zone)})` : '';
                        return `${name} x${t.targetCount || 6}${zone}`;
                    }).join(', ')}.`;
                tutorials.push({
                    id: tipId,
                    badge: 'Recipe Guide',
                    title: recipe.name,
                    body: `${recipe.description} ${topText}`.trim(),
                    tipLine: `${doughLbl} + ${sauceLbl} (90%+) + ${recipe.hasCheese ? 'Cheese (90%+)' : 'No Cheese'} | Cut: ${recipe.defaultSlices} slices.`,
                    assetPath: `assets/images/ui/recipe_${recipe.id}.webp`,
                });
            }
        }
    }

    state.unlockedIngredients = [...unlockedIng];
    state.unlockedRecipes = [...unlockedRec];

    if (state.stats) {
        state.stats.totalPizzasServed = state.totalPizzasServed;
        state.stats.totalOrdersServed = state.totalOrdersServed;
        state.stats.bestPerfectStreak = state.bestPerfectStreak;
        state.stats.lifetimeCoinsEarned = state.lifetimeCoinsEarned;
        state.stats.chefLevel = state.chefLevel;
    }

    return {
        grade,
        boostedCoins,
        discountedSpend,
        xpGain,
        deliveryGemBonus,
        vipGemBonus,
        viralBuzzGranted: vipGemBonus > 0,
        unlocks,
        tutorials,
    };
}

/**
 * Offline fallback day generator so the player can seamlessly start and play new days
 * while disconnected, with all completed orders and days replaying once back online.
 */
export function buildOfflineDayPayload(state, catalogs, options = {}) {
    const day = Number(state.currentDay || 1);
    const weather = weatherForDay(day);
    const unlockedRecSet = new Set(state.unlockedRecipes || ['classic_cheese', 'pepperoni_classic', 'margherita']);
    const recipes = (catalogs.recipes || []).filter((r) => unlockedRecSet.has(r.id));
    const safeRecipes = recipes.length ? recipes : (catalogs.recipes || []).slice(0, 3);
    const guestCount = walkIns.length;
    const orders = [];

    for (let i = 0; i < guestCount; i++) {
        const char = walkIns[(day * 3 + i) % guestCount];
        const rec = safeRecipes[(day * 5 + i * 2) % safeRecipes.length] || {
            id: 'classic_cheese',
            name: 'Classic Cheese',
            dough: 'classic',
            sauce: 'tomato',
            hasCheese: true,
            toppings: [],
            defaultSlices: 6,
            basePrice: 12,
        };
        const toppings = (rec.toppings || []).map((t) => ({
            toppingId: t.toppingId,
            targetCount: Number(t.targetCount || 6),
            zone: t.zone || 'full',
        }));

        orders.push({
            id: `offline_d${day}_o${i + 1}`,
            characterId: char.id,
            isStoryOrder: false,
            patienceSeconds: Math.round(95 * (1 + Number(weather.patienceBonus || 0))),
            greetingLine: char.greeting,
            orderLine: `${char.request} ${rec.name}, golden and sliced into ${rec.defaultSlices || 6}?`,
            clarifyLine: `${char.name}’s ticket: one ${rec.name} on ${rec.dough === 'wheat' ? 'wheat' : 'classic'} dough, ${rec.defaultSlices || 6} slices!`,
            hintReply: rec.description || 'Just follow the recipe book!',
            perfectReaction: char.perfect,
            acceptableReaction: char.acceptable,
            failedReaction: char.failed,
            pizzas: [{
                recipeId: rec.id,
                recipeName: rec.name,
                dough: rec.dough || 'classic',
                sauce: rec.sauce || 'tomato',
                wantCheese: rec.hasCheese !== false,
                toppings,
                bakePreference: 'regular',
                targetSlices: Number(rec.defaultSlices || 6),
                basePay: Number(rec.basePrice || 16),
            }],
        });
    }

    const storyDay = state.storyDay || day;
    const chapter = catalogs.chapters?.find(ch => ch.startDay <= storyDay && ch.endDay >= storyDay);
    const due = (chapter?.beats || []).filter(b => b.triggerDay <= storyDay);
    const explicit = due.find(b => b.id === options.explicitRetryBeatId);
    const seen = new Set(state.completedStoryBeats || []);
    const attempted = new Set(state.attemptedStoryOrders || []);
    const scene = options.skipCutscene ? null : (explicit || due.find(b => !seen.has(b.id)));
    const ticket = options.forceRetryOrder ? explicit?.featuredOrder :
        due.find(b => b.featuredOrder && !attempted.has(b.featuredOrder.id) && (seen.has(b.id) || b === scene))?.featuredOrder;
    if (ticket) orders.unshift({ ...ticket, isStoryOrder: true });
    if (options.forceRetryOrder && ticket) orders.splice(1);

    const claimedSet = new Set(state.claimedDailyQuests || []);
    const serveTarget = day <= 2 ? 2 : day <= 8 ? 3 : 4;
    const perfectTarget = day <= 3 ? 1 : day <= 12 ? 2 : 3;
    const tipTarget = 12 + Math.min(40, day * 2);
    const deliveryDay = day >= 3 && day % 2 === 1;
    const quest = (suffix, kind, title, target, coins, gems) => {
        const id = `dq_${day}_${suffix}`;
        return { id, kind, title, target, rewardCoins: coins, rewardGems: gems,
            claimed: claimedSet.has(id), progress: claimedSet.has(id) ? target : 0 };
    };
    const dailyQuests = [
        quest('serve','serveOrders',`Serve ${serveTarget} orders today`,serveTarget,18+Math.min(24,day),1),
        quest('perfect','perfectOrders',`Nail ${perfectTarget} perfect pies`,perfectTarget,24+Math.min(30,day),1),
        deliveryDay ? quest('delivery','serveDelivery','Complete one delivery',1,26+Math.min(30,day),2) :
            quest('tips','earnTips',`Earn ${tipTarget} coins in tips`,tipTarget,20+Math.min(26,day),1),
    ];
    const delivery = day >= 2 && !options.forceRetryOrder && !options.forceRetryStoryBeat
        && !(state.serviceGuests || []).includes('dispatch')
        ? { ...orders[orders.length-1], id: `delivery_day_${day}`, characterId: 'dispatch', isStoryOrder: false }
        : null;

    return {
        day,
        weatherEvent: weather,
        clock: options.startAtOpening ? {
            openingId: globalThis.crypto?.randomUUID?.() ?? `local-${Date.now()}-${Math.random().toString(36).slice(2)}`,
            elapsedMs: 0, ticketId: null,
        } : null,
        patienceDrainMultiplier: Math.max(0.55, 1.0 - Number(state.perks?.calmPatienceBonus || 0) - Number(weather.patienceBonus || 0)),
        storyDay,
        storyBeat: scene && !options.forceRetryOrder ? { ...scene, chapterNumber: chapter.chapterNumber } : null,
        cutsceneOnlyRetry: Boolean(options.forceRetryStoryBeat && scene),
        orderOnlyRetry: Boolean(options.forceRetryOrder && ticket),
        orders: options.forceRetryOrder ? orders : orders.filter(o => !(state.serviceGuests || []).includes(o.characterId)),
        dailyQuests,
        pendingDeliveryOrder: delivery,
        offlineFallback: true,
    };
}
