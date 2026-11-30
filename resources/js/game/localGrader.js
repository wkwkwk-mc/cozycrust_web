import { formatZoneLabel } from './assets.js';
import { catalogCharacter, catalogIngredient, getCatalogs, weatherForDay } from './store.js';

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

export function estimateCoverage(strokes, brushRadiusNorm) {
    if (!Array.isArray(strokes) || strokes.length === 0 || SAMPLE_POINTS.length === 0) {
        return 0;
    }
    const rSq = brushRadiusNorm * brushRadiusNorm;
    let covered = 0;
    for (let i = 0; i < SAMPLE_POINTS.length; i++) {
        const [sx, sy] = SAMPLE_POINTS[i];
        for (let j = 0; j < strokes.length; j++) {
            const pt = strokes[j];
            const dx = sx - Number(pt.dx ?? pt[0] ?? 0);
            const dy = sy - Number(pt.dy ?? pt[1] ?? 0);
            if (dx * dx + dy * dy <= rSq) {
                covered++;
                break;
            }
        }
    }
    return covered / SAMPLE_POINTS.length;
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
        const builtSauce = built.sauce || 'tomato';
        const sauceCov = Array.isArray(built.sauceStrokes)
            ? (builtSauce === 'none' ? 0 : estimateCoverage(built.sauceStrokes, brushRadius * 0.86))
            : Number(built.sauceCoverage || 0);
        const cheeseCov = Array.isArray(built.cheeseStrokes)
            ? estimateCoverage(built.cheeseStrokes, brushRadius * 0.74)
            : Number(built.cheeseCoverage || 0);

        let saucePart = 1.0;
        if (specSauce === 'none') {
            saucePart = (builtSauce === 'none' || sauceCov < 0.08) ? 1.0 : 0.15;
            if (saucePart < 0.5) notes.push(`${labelPrefix}Asked for no sauce.`);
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
        let cheesePart = 1.0;
        if (!wantCheese) {
            cheesePart = cheeseCov < 0.08 ? 1.0 : 0.15;
            if (cheesePart < 0.5) notes.push(`${labelPrefix}Asked for no cheese.`);
        } else {
            cheesePart = Math.min(1.0, Math.max(0, cheeseCov / 0.88));
            if (cheesePart < 0.90) {
                notes.push(`${labelPrefix}Spread a fuller, even coat of mozzarella.`);
            }
        }
        const sauceCheeseScore = (saucePart + cheesePart) * 0.5;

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

        sumDough += doughScore;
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

    const coinsEarned = outcome === 'perfect'
        ? basePay
        : outcome === 'acceptable'
        ? Math.round(basePay * (0.68 + totalScore * 0.32))
        : Math.round(basePay * 0.25);

    const streakMult = outcome === 'perfect'
        ? (currentPerfectStreak >= 9 ? 0.30 : currentPerfectStreak >= 4 ? 0.20 : currentPerfectStreak >= 2 ? 0.10 : 0)
        : 0;

    const rawTip = outcome === 'failed'
        ? 0
        : Math.round(basePay * (0.09 + totalScore * 0.17) * service * Number(tipMultiplier || 1));
    const streakBonusCoins = rawTip > 0 ? Math.round(rawTip * streakMult) : 0;

    const xpEarned = outcome === 'perfect' ? 38 * count : outcome === 'acceptable' ? 24 * count : 8 * count;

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
        tipEarned: rawTip + streakBonusCoins,
        streakBonusCoins,
        xpEarned,
        feedbackNotes: notes.slice(0, 3),
    };
}

/**
 * Apply the exact order completion progression to the client state immediately
 * so the HUD, XP, level-ups, and unlocks respond with 0ms latency even offline.
 */
export function applyOrderLocally(state, { order, builtPizzas, patienceRemainingRatio, ingredientSpend, isDelivery }) {
    const perks = state.perks || {};
    const weather = weatherForDay(Number(state.currentDay || 1));
    const tipMult = Number(perks.tipMultiplier || 1) + Number(weather.tipMultiplierBonus || 0);

    const grade = gradeOrderLocally({
        order,
        builtPizzas,
        patienceRemainingRatio,
        tipMultiplier: tipMult,
        currentPerfectStreak: Number(state.currentPerfectStreak || 0),
        ovenSweetSpotBonus: Number(perks.ovenSweetSpotBonus || 0),
        brushRadius: Number(perks.ladleBrushRadius || 0.23),
    });

    const boostedCoins = Math.round(grade.coinsEarned * Number(perks.craftPayMultiplier || 1));
    const discountedSpend = Math.round(Number(ingredientSpend || 0) * Number(perks.ingredientCostMultiplier || 1));
    const earned = boostedCoins + Number(grade.tipEarned || 0);
    const xpGain = Math.round(grade.xpEarned * Number(perks.xpMultiplier || 1));
    const pizzaCount = (order?.pizzas || []).length || 1;
    const deliveryGemBonus = (isDelivery && grade.outcome === 'perfect') ? 1 : 0;

    const nextStreak = grade.outcome === 'perfect' ? (Number(state.currentPerfectStreak || 0) + 1) : 0;
    const bestStreak = Math.max(nextStreak, Number(state.bestPerfectStreak || 0));

    let level = Number(state.chefLevel || 1);
    let xp = Number(state.chefXp || 0) + xpGain;
    const unlocks = [];
    const tutorials = [];

    while (xp >= xpNeededForLevel(level)) {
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
    state.coins = Math.min(9999999, Math.max(0, Number(state.coins || 0) + earned - discountedSpend));
    state.gems = Math.min(999999, Number(state.gems || 0) + deliveryGemBonus);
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
    const charId = order.characterId;
    const affMap = { ...(state.characterAffinity || { nonno_bruno: 10 }) };
    const affDelta = grade.outcome === 'perfect' ? 4 : (grade.outcome === 'acceptable' ? 2 : -1);
    affMap[charId] = Math.min(100, Math.max(0, Number(affMap[charId] || 0) + affDelta));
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
        unlocks,
        tutorials,
    };
}

/**
 * Offline fallback day generator so the player can seamlessly start and play new days
 * while disconnected, with all completed orders and days replaying once back online.
 */
export function buildOfflineDayPayload(state, catalogs) {
    const day = Number(state.currentDay || 1);
    const weather = weatherForDay(day);
    const unlockedRecSet = new Set(state.unlockedRecipes || ['classic_cheese', 'pepperoni_classic', 'margherita']);
    const recipes = (catalogs.recipes || []).filter((r) => unlockedRecSet.has(r.id));
    const safeRecipes = recipes.length ? recipes : (catalogs.recipes || []).slice(0, 3);
    const chars = (catalogs.characters || []).filter((c) => day >= Number(c.unlockDay || 1));
    const safeChars = chars.length ? chars : (catalogs.characters || []).slice(0, 4);

    const guestCount = Math.min(7, 3 + Math.floor(day / 3) + Number(state.perks?.extraGuestsPerDay || 0));
    const orders = [];

    for (let i = 0; i < guestCount; i++) {
        const char = safeChars[(day * 3 + i) % safeChars.length] || { id: 'nonno_bruno', name: 'Bruno' };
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
            greetingLine: `Good to see you, {player}! Fresh pie today?`,
            orderLine: `Can I get a ${rec.name}, golden and sliced into ${rec.defaultSlices || 6}?`,
            clarifyLine: `One ${rec.name} on ${rec.dough === 'wheat' ? 'wheat' : 'classic'} dough, ${rec.defaultSlices || 6} slices!`,
            hintReply: rec.description || 'Just follow the recipe book!',
            perfectReaction: `Perfetto, {player}! Best ${rec.name} on Maple Street!`,
            acceptableReaction: `Thanks, {player}! Pretty tasty ${rec.name}.`,
            failedReaction: `Hmm, this isn't quite the ${rec.name} I asked for, {player}.`,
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

    const claimedSet = new Set(state.claimedDailyQuests || []);
    const dailyQuests = [
        {
            id: `dq_${day}_serve`,
            kind: 'serveOrders',
            title: `Serve ${Math.min(guestCount, 3)} customers today`,
            progress: claimedSet.has(`dq_${day}_serve`) ? Math.min(guestCount, 3) : 0,
            target: Math.min(guestCount, 3),
            rewardCoins: 18 + Math.min(20, day),
            rewardGems: 0,
            claimed: claimedSet.has(`dq_${day}_serve`),
        },
        {
            id: `dq_${day}_perfect`,
            kind: 'perfectOrders',
            title: 'Serve 2 perfect pizzas',
            progress: claimedSet.has(`dq_${day}_perfect`) ? 2 : 0,
            target: 2,
            rewardCoins: 22 + Math.min(25, day),
            rewardGems: 1,
            claimed: claimedSet.has(`dq_${day}_perfect`),
        },
    ];

    return {
        day,
        weatherEvent: weather,
        patienceDrainMultiplier: Math.max(0.55, 1.0 - Number(state.perks?.calmPatienceBonus || 0) - Number(weather.patienceBonus || 0)),
        storyBeat: null,
        orders,
        dailyQuests,
        pendingDeliveryOrder: null,
        offlineFallback: true,
    };
}