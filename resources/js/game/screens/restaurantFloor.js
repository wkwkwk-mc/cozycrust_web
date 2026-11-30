import { revealDialogue, stopDialogue, typeDialogue } from '../ui/dialogue.js';
import { CozyApi } from '../api.js';
import { AUDIO_PATHS, CozyAudio } from '../audio.js';
import { coinIconHtml, escapeHtml, formatCurrencyHtml, gemIconHtml, personalizeText } from '../assets.js';
import { RestaurantStageRenderer } from '../restaurantRenderer.js';
import { CozyModal } from '../ui/modal.js';
import { CozyNotice } from '../ui/toast.js';
import { showPauseModal } from '../ui/gameModals.js';
import { playCutscene, stopCutscene, isCutsceneActive } from './cutscenePlayer.js';
import {
    applyServerPayload,
    catalogCharacter,
    catalogDecor,
    getCatalogs,
    getSettings,
    getState,
    persistLocalProgress,
} from '../store.js';

let _navigateTo = null;
let _openKitchen = null;
let _renderer = null;

let _dayData = null;
let _orderIndex = 0;
let _phase = 'greeting';
let _clarified = false;
let _hintRevealed = false;
let _lastGrade = null;
let _lastPayoutHtml = '';
let _servingDelivery = false;
let _busyTransition = false;

let _patienceRatio = 1.0;
let _patienceInterval = null;
let _patiencePaused = false;
let _patienceElapsedMs = 0;
let _patienceLastTickMs = 0;

let _seatedDiners = [];
let _nextSeatSlot = 0;
let _ledger = null;

export function initRestaurantFloor({ navigateTo, openKitchen }) {
    _navigateTo = navigateTo;
    _openKitchen = openKitchen;

    document.getElementById('btn-floor-pause')?.addEventListener('click', _onPauseClicked);
    document.getElementById('btn-floor-quests')?.addEventListener('click', _openQuestsModal);
    document.getElementById('btn-floor-delivery')?.addEventListener('click', _onStartDeliveryOrder);
    document.getElementById('floor-dialogue-card')?.addEventListener('click', _onFloorDialogueTap);

    document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
            pausePatience();
        } else if (
            _dayData
            && (_phase === 'greeting' || _phase === 'ordering')
            && !_busyTransition
            && !CozyModal.isOpen()
            && !document.getElementById('screen-floor')?.classList.contains('hidden')
        ) {
            resumePatience();
        }
    });
}

export function enterFloor(ctx = null) {
    _busyTransition = false;

    const canvas = document.getElementById('floor-interior-canvas');
    if (canvas && !_renderer) {
        _renderer = new RestaurantStageRenderer(canvas, getCatalogs(), true);
    }

    if (ctx?.dayData) {
        _dayData = ctx.dayData;
        _orderIndex = 0;
        _seatedDiners = [];
        _nextSeatSlot = 0;
        _lastGrade = null;
        _lastPayoutHtml = '';
        _servingDelivery = false;
        _ledger = {
            day: Number(_dayData.day || 1),
            ordersServed: 0,
            perfectOrders: 0,
            salesCoins: 0,
            tipCoins: 0,
            questCoins: 0,
            questGems: 0,
            autoClaimedQuests: [],
            ingredientCost: 0,
            xpGained: 0,
            tossedPizzas: 0,
            reviews: [],
        };

        _syncRenderer();
        _renderer?.start();
        _refreshHud();

        if (_dayData.storyBeat && Array.isArray(_dayData.storyBeat.lines) && _dayData.storyBeat.lines.length > 0) {
            _phase = 'cutscene';
            _hidePatienceBar();
            _hideGradeMeter();
            playCutscene(_dayData.storyBeat, {
                onStageSync: ({ customer, owner }) => {
                    _syncRenderer({ customer, owner });
                },
                onComplete: _onCutsceneFinished,
            });
            return;
        }
    } else {
        _syncRenderer();
        _renderer?.start();
        _refreshHud();
    }

    if (!isCutsceneActive()) {
        CozyAudio.playBgm(AUDIO_PATHS.bgmFloor);
        if (ctx?.fromKitchenResult) {
            _handleKitchenResult(ctx.fromKitchenResult);
        } else {
            _prepareCurrentOrder();
        }
    }
}

export function exitFloor() {
    _renderer?.stop();
    stopDialogue();
    stopCutscene();
}

export function pausePatience() {
    _patiencePaused = true;
}

export function resumePatience() {
    if (_patienceInterval) {
        _patiencePaused = false;
        _patienceLastTickMs = performance.now();
    }
}

export function stopPatience() {
    if (_patienceInterval) {
        clearInterval(_patienceInterval);
        _patienceInterval = null;
    }
}

export function getPatienceRatio() {
    return _patienceRatio;
}

function _hideGradeMeter() {
    document.getElementById('floor-grade-bar-wrap')?.classList.add('hidden');
}

function _renderGradeMeter(grade, payoutHtml) {
    const wrap = document.getElementById('floor-grade-bar-wrap');
    if (!wrap || !grade) return;

    const pct = Math.max(0, Math.min(100, Math.round(Number(grade.craftScore ?? grade.totalScore ?? 0) * 100)));
    const barClass = grade.outcome === 'perfect'
        ? 'bg-[#568971]'
        : grade.outcome === 'acceptable'
        ? 'bg-[#E5A93B]'
        : 'bg-[#C94C4C]';
    const labelText = grade.outcome === 'perfect'
        ? 'Perfect!'
        : grade.outcome === 'acceptable'
        ? 'Tasty'
        : 'Needs Work';
    const labelClass = grade.outcome === 'perfect'
        ? 'text-[#2D5940]'
        : grade.outcome === 'acceptable'
        ? 'text-[#8A5A12]'
        : 'text-[#9B2C2C]';

    const lblEl = document.getElementById('floor-grade-label');
    if (lblEl) {
        lblEl.textContent = labelText;
        lblEl.className = `text-xs font-black ${labelClass}`;
    }
    _setText('floor-grade-pct', `${pct}%`);

    const fillEl = document.getElementById('floor-grade-fill');
    if (fillEl) {
        fillEl.style.width = `${pct}%`;
        fillEl.className = `h-full transition-all duration-300 ${barClass}`;
    }

    const payEl = document.getElementById('floor-grade-payout');
    if (payEl) {
        payEl.innerHTML = payoutHtml || '';
    }

    wrap.classList.remove('hidden');
}

async function _onCutsceneFinished() {
    if (_dayData?.cutsceneOnlyRetry) {
        try {
            const res = await CozyApi.finalizeChapterMastery();
            applyServerPayload(res);
            await CozyModal.showRewardSequence(res.unlocks || [], res.tutorials || []);
        } catch (err) {
            CozyNotice.show('Could not save replay progress', err.message, 'warning');
        }
        _navigateTo('morning');
        return;
    }

    CozyAudio.playBgm(AUDIO_PATHS.bgmFloor);
    _prepareCurrentOrder();
}

function _currentOrder() {
    const orders = _dayData?.orders || [];
    return _orderIndex < orders.length ? orders[_orderIndex] : null;
}

function _prepareCurrentOrder() {
    const order = _currentOrder();
    if (!order) {
        _finishDayAndOpenEod();
        return;
    }

    _seatedDiners = _seatedDiners.filter((d) => d.characterId !== order.characterId);
    _phase = 'greeting';
    _clarified = false;
    _hintRevealed = false;
    _lastGrade = null;
    _lastPayoutHtml = '';
    _servingDelivery = false;
    _busyTransition = false;
    _hideGradeMeter();

    _startPatienceTimer(order.patienceSeconds || 100);
    _renderFloorDialogue(true);
    _refreshHud();
}

function _renderFloorDialogue(bounce = false) {
    const order = _currentOrder();
    if (!order) return;

    const state = getState();
    const customer = catalogCharacter(order.characterId);
    const bubble = document.getElementById('floor-bubble');
    if (bubble) bubble.dataset.speaker = 'guest';

    const badgeEl = document.getElementById('floor-speaker-badge');
    if (badgeEl) {
        badgeEl.className = 'px-2.5 py-0.5 rounded-lg bg-[#E07A5F] text-white border border-[#3A2E34] text-xs font-black shrink-0';
    }
    _setText('floor-speaker-badge', customer.name || 'Neighbor');
    _setText('floor-speaker-role', customer.role || 'Maple Street Regular');

    document.getElementById('floor-dialogue-card')?.classList.remove('hidden');

    const textEl = document.getElementById('floor-dialogue-text');
    const actionsEl = document.getElementById('floor-dialogue-actions');
    const hintEl = document.getElementById('floor-dialogue-hint');
    if (!textEl || !actionsEl || !hintEl) return;

    actionsEl.innerHTML = '';

    let dialogueRaw = '';
    let exp = 'neutral';

    if (_phase === 'greeting') {
        _hideGradeMeter();
        dialogueRaw = order.greetingLine || 'Hey Chef! Ready to bake something warm?';
        hintEl.textContent = 'Tap to take order';
        exp = 'neutral';
    } else if (_phase === 'ordering') {
        _hideGradeMeter();
        if (_hintRevealed) {
            dialogueRaw = `${order.clarifyLine || order.orderLine} (${order.hintReply || ''})`;
            exp = 'happy';
        } else if (_clarified) {
            dialogueRaw = order.clarifyLine || order.orderLine;
            exp = 'thinking';
        } else {
            dialogueRaw = order.orderLine || '';
            exp = 'neutral';
        }
        hintEl.textContent = 'Ready to bake';

        if (!_clarified) {
            actionsEl.insertAdjacentHTML(
                'beforeend',
                '<button type="button" id="btn-floor-what" class="cozy-btn cozy-btn-butter px-4 py-2 text-xs sm:text-sm">What?</button>'
            );
        } else if (!_hintRevealed) {
            actionsEl.insertAdjacentHTML(
                'beforeend',
                `<button type="button" id="btn-floor-ticket" class="cozy-btn cozy-btn-cream px-4 py-2 text-xs sm:text-sm">
                    <img src="/assets/images/ui/icon_book.webp" alt="" class="w-4 h-4">
                    <span>Order Slip</span>
                 </button>`
            );
        }

        actionsEl.insertAdjacentHTML(
            'beforeend',
            `<button type="button" id="btn-floor-bake" class="cozy-btn cozy-btn-sage px-5 py-2 text-xs sm:text-sm">
                <img src="/assets/images/ui/icon_pizza.webp" alt="" class="w-4 h-4">
                <span>Bake!</span>
             </button>`
        );

        document.getElementById('btn-floor-what')?.addEventListener('click', (e) => {
            e.stopPropagation();
            if (_busyTransition) return;
            CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
            _clarified = true;
            _renderFloorDialogue(true);
        });
        document.getElementById('btn-floor-ticket')?.addEventListener('click', (e) => {
            e.stopPropagation();
            if (_busyTransition) return;
            CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
            _hintRevealed = true;
            _renderFloorDialogue(true);
        });
        document.getElementById('btn-floor-bake')?.addEventListener('click', (e) => {
            e.stopPropagation();
            if (_busyTransition) return;
            CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
            _launchKitchenForOrder(order, false);
        });
    } else if (_phase === 'reaction') {
        const g = _lastGrade;
        _renderGradeMeter(g, _lastPayoutHtml);

        if (g?.patienceRatio <= 0.32) {
            dialogueRaw = g.outcome === 'failed'
                ? 'I waited a long time, {player}, and this is not what I ordered.'
                : 'Thanks, {player} — I waited a while, so I will take it to go.';
        } else {
            dialogueRaw = g?.outcome === 'perfect'
                ? order.perfectReaction
                : (g?.outcome === 'acceptable' ? order.acceptableReaction : order.failedReaction);
        }
        exp = _expressionForReaction(g?.reactionTier);

        const isLastOrder = _orderIndex + 1 >= (_dayData?.orders || []).length;
        const btnLabel = _dayData?.orderOnlyRetry
            ? 'Finish Replay'
            : (isLastOrder ? 'Close Shop' : 'Next Customer');

        hintEl.textContent = '';
        actionsEl.innerHTML = `
            <button type="button" id="btn-floor-next-guest" class="cozy-btn cozy-btn-terracotta px-5 py-2 text-xs sm:text-sm">
                <img src="/assets/images/ui/icon_star.webp" alt="" class="w-4 h-4">
                <span>${btnLabel}</span>
            </button>`;
        document.getElementById('btn-floor-next-guest')?.addEventListener('click', (e) => {
            e.stopPropagation();
            CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
            _advanceToNextCustomer();
        });
    }

    const portrait = { id: order.characterId, expression: exp, bounceAt: bounce ? performance.now() : 0 };
    _syncRenderer({ customer: { ...portrait, talking: true }, owner: null });
    typeDialogue(personalizeText(dialogueRaw, state), customer.voicePitch || 'mid', () => {
        _syncRenderer({ customer: { ...portrait, talking: false }, owner: null });
    });
}

function _onFloorDialogueTap(e) {
    if (isCutsceneActive() || _busyTransition || e.target.closest('button')) return;

    if (_phase === 'greeting') {
        stopDialogue();
        CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
        _phase = 'ordering';
        _renderFloorDialogue(true);
        return;
    }

    revealDialogue();
}

function _launchKitchenForOrder(order, isDelivery) {
    if (_busyTransition) return;
    _busyTransition = true;
    _servingDelivery = isDelivery;
    if (isDelivery) pausePatience();
    _renderer?.stop();
    _openKitchen?.({
        order,
        isDelivery,
        showHintDetails: isDelivery || _clarified || _hintRevealed,
        patienceRatioFn: () => (isDelivery ? 0.92 : _patienceRatio),
        pausePatienceFn: pausePatience,
        resumePatienceFn: resumePatience,
        stopPatienceFn: stopPatience,
        weatherTipBonus: Number(_dayData?.weatherEvent?.tipMultiplierBonus || 0),
    });
}

function _onStartDeliveryOrder() {
    const delivery = _dayData?.pendingDeliveryOrder;
    if (!delivery || _phase === 'cutscene' || _phase === 'serving' || _busyTransition) return;
    CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
    _launchKitchenForOrder(delivery, true);
}

function _handleKitchenResult(result) {
    if (result.action === 'restart_day') {
        stopPatience();
        _navigateTo('morning');
        return;
    }
    if (result.action === 'exit_menu') {
        stopPatience();
        _navigateTo('main-menu');
        return;
    }

    const { order, isDelivery, ingredientSpend, tossedCount, localResolution, orderPromise } = result;
    const wasFever = Boolean(getState().isComboFever);

    if (!isDelivery) {
        stopPatience();
    }

    // Apply immediately using the local resolution — 0ms latency!
    const shownKeys = new Set();
    if (localResolution) {
        for (const u of localResolution.unlocks || []) {
            shownKeys.add(`${u.category || ''}|${u.title || ''}`);
        }
        _presentOrderOutcome({
            resolution: localResolution,
            order,
            isDelivery,
            ingredientSpend,
            tossedCount,
            wasFever,
        });
    }

    // Reconcile silently with server response when it arrives (or stays safely queued offline)
    if (orderPromise) {
        orderPromise.then((settled) => {
            if (!settled || !settled.ok) {
                return;
            }
            const serverRes = settled.data;
            if (!serverRes || serverRes._offlineQueued) return;

            applyServerPayload(serverRes);
            _refreshHud();

            const extraUnlocks = (serverRes.unlocks || []).filter(
                (u) => !shownKeys.has(`${u.category || ''}|${u.title || ''}`)
            );
            const seenSet = new Set(getState().seenTutorials || []);
            const extraTutorials = (serverRes.tutorials || []).filter(
                (t) => t.id && !seenSet.has(t.id)
            );
            if (extraUnlocks.length > 0 || extraTutorials.length > 0) {
                CozyModal.showRewardSequence(extraUnlocks, extraTutorials);
            }
        });
    }
}

async function _presentOrderOutcome({ resolution, order, isDelivery, ingredientSpend, tossedCount, wasFever }) {
    const grade = resolution.grade;
    const stateAfter = getState();
    const nowFever = Boolean(stateAfter.isComboFever);
    const boostedCoins = Number(resolution.boostedCoins ?? grade.coinsEarned);
    const discountedSpend = Number(resolution.discountedSpend ?? ingredientSpend);
    const xpGain = Number(resolution.xpGain ?? grade.xpEarned);

    if (_ledger) {
        _ledger.ordersServed += 1;
        _ledger.tossedPizzas += Number(tossedCount || 0);
        if (grade.outcome === 'perfect') _ledger.perfectOrders += 1;
        _ledger.salesCoins += boostedCoins;
        _ledger.tipCoins += Number(grade.tipEarned || 0);
        _ledger.ingredientCost += discountedSpend;
        _ledger.xpGained += xpGain;
        _ledger.reviews.push(_composeReview(order, grade));
        if (_ledger.reviews.length > 3) {
            const sorted = [..._ledger.reviews].sort((a, b) => b.scorePct - a.scorePct);
            _ledger.reviews = [sorted[0], sorted[1], sorted[sorted.length - 1]].filter(Boolean);
        }
    }

    _updateQuestsProgress({ isDelivery, outcome: grade.outcome, tipEarned: Number(grade.tipEarned || 0) });

    if (grade.outcome === 'perfect') {
        CozyAudio.playSfx(!wasFever && nowFever ? AUDIO_PATHS.sfxUnlockFanfare : AUDIO_PATHS.sfxCoinChime);
        CozyAudio.haptic(true);
    } else if (grade.outcome === 'acceptable') {
        CozyAudio.playSfx(AUDIO_PATHS.sfxCoinChime, 0.72);
    } else {
        CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
        if (getSettings().screenShakeEnabled) {
            const floorEl = document.getElementById('screen-floor');
            floorEl?.classList.remove('animate-cozy-shake');
            void floorEl?.offsetWidth;
            floorEl?.classList.add('animate-cozy-shake');
        }
    }

    if (!wasFever && nowFever) {
        CozyNotice.show(
            'Hot Streak Active!',
            '3+ perfect pizzas in a row! Extra XP and bigger tips are active.',
            'success',
            '/assets/images/ui/icon_fever.webp'
        );
    }

    const tipEarned = Number(grade.tipEarned || 0);
    const gemBonus = Number(resolution.deliveryGemBonus || 0);
    const payoutParts = [
        `<span class="inline-flex items-center gap-0.5 text-[#2D5940]">+${boostedCoins}${coinIconHtml('w-3.5 h-3.5')}</span>`,
    ];
    if (tipEarned > 0) {
        payoutParts.push(`<span class="inline-flex items-center gap-0.5 text-[#A76A36]">+${tipEarned}${coinIconHtml('w-3.5 h-3.5')} tip</span>`);
    }
    if (gemBonus > 0) {
        payoutParts.push(`<span class="inline-flex items-center gap-0.5 text-[#3B7FA8]">+${gemBonus}${gemIconHtml('w-3.5 h-3.5')}</span>`);
    }
    _lastPayoutHtml = payoutParts.join('<span class="opacity-40 mx-0.5">&bull;</span>');

    _playCounterHandoff(grade.outcome);

    if (isDelivery) {
        _dayData.pendingDeliveryOrder = null;
        _servingDelivery = false;
        _busyTransition = false;
        _refreshHud();
        _renderFloorDialogue(false);
        const scorePct = Math.round(Number(grade.craftScore ?? grade.totalScore ?? 0) * 100);
        CozyNotice.show(
            grade.outcome === 'failed' ? `Delivery Rated ${scorePct}%` : `Delivery Sent (${scorePct}%)!`,
            `Earned +${boostedCoins + tipEarned} coins${gemBonus > 0 ? ' & +1 gem!' : '.'}`,
            grade.outcome === 'failed' ? 'warning' : 'success'
        );
        await CozyModal.showRewardSequence(resolution.unlocks || [], resolution.tutorials || []);
        if (_phase === 'greeting' || _phase === 'ordering') {
            resumePatience();
        }
        return;
    }

    _lastGrade = grade;
    _phase = 'reaction';
    _busyTransition = false;
    _renderFloorDialogue(true);
    _refreshHud();

    await CozyModal.showRewardSequence(resolution.unlocks || [], resolution.tutorials || []);
}

async function _advanceToNextCustomer() {
    if (_busyTransition) return;
    _busyTransition = true;

    const nextBtn = document.getElementById('btn-floor-next-guest');
    if (nextBtn) nextBtn.disabled = true;

    if (_dayData?.orderOnlyRetry) {
        try {
            const res = await CozyApi.finalizeChapterMastery();
            applyServerPayload(res);
            await CozyModal.showRewardSequence(res.unlocks || [], res.tutorials || []);
        } catch (_) {}
        _navigateTo('morning');
        return;
    }

    const servedOrder = _currentOrder();
    if (servedOrder && _lastGrade && _lastGrade.outcome !== 'failed') {
        const state = getState();
        const boxItem = catalogDecor((state.equippedDecor || {}).pizzaBox || 'box_kraft');
        _seatedDiners = _seatedDiners.filter(
            (d) => d.seatIndex !== _nextSeatSlot && d.characterId !== servedOrder.characterId
        );
        _seatedDiners.push({
            seatIndex: _nextSeatSlot,
            characterId: servedOrder.characterId,
            pizzaBoxAsset: boxItem?.sceneAsset || 'assets/images/restaurant/box_kraft.webp',
            startedAt: performance.now(),
        });
        _nextSeatSlot = (_nextSeatSlot + 1) % 2;
    }

    _orderIndex++;
    _busyTransition = false;
    _prepareCurrentOrder();
}

async function _finishDayAndOpenEod() {
    if (_busyTransition) return;
    _busyTransition = true;
    stopPatience();
    _hidePatienceBar();

    const state = getState();
    const constants = getCatalogs().constants || {};
    const baseRent = Number(constants.dailyRentBase || 22);
    const day = Number(_dayData?.day || state.currentDay || 1);
    const rentCost = baseRent + Math.min(18, Math.floor(day / 3));

    // Auto-claim any completed, unclaimed daily quests before closing the day
    const autoClaimedQuests = [];
    const autoClaimQuestIds = [];
    let autoQuestCoins = 0;
    let autoQuestGems = 0;

    for (const q of _dayData?.dailyQuests || []) {
        if (!q.claimed && q.progress >= q.target) {
            q.claimed = true;
            const rc = Number(q.rewardCoins || 0);
            const rg = Number(q.rewardGems || 0);
            autoQuestCoins += rc;
            autoQuestGems += rg;
            autoClaimQuestIds.push(q.id);
            autoClaimedQuests.push({
                id: q.id,
                title: q.title,
                rewardCoins: rc,
                rewardGems: rg,
            });
        }
    }

    const summary = {
        ..._ledger,
        day,
        rentCost,
        questCoins: autoQuestCoins,
        questGems: autoQuestGems,
        autoClaimedQuests,
        autoClaimQuestIds,
    };

    // Update local state immediately so offline progression never rolls back
    const claimedList = [...(state.claimedDailyQuests || [])];
    for (const qid of autoClaimQuestIds) {
        if (!claimedList.includes(qid)) claimedList.push(qid);
    }
    state.claimedDailyQuests = claimedList.slice(-40);
    state.coins = Math.min(9999999, Math.max(0, Number(state.coins || 0) - rentCost) + autoQuestCoins);
    state.gems = Math.min(999999, Number(state.gems || 0) + autoQuestGems);
    state.lifetimeCoinsEarned = Number(state.lifetimeCoinsEarned || 0) + autoQuestCoins;
    state.currentDay = day + 1;
    state.storyDay = Number(state.currentDay) - Number(state.storyDayOffset || 0);
    state.recentDays = [...(state.recentDays || []), summary].slice(-40);
    if ((summary.ordersServed || 0) > 0 && (summary.tossedPizzas || 0) === 0) {
        state.zeroWasteDaysStreak = Number(state.zeroWasteDaysStreak || 0) + 1;
        state.bestZeroWasteStreak = Math.max(state.zeroWasteDaysStreak, Number(state.bestZeroWasteStreak || 0));
    } else {
        state.zeroWasteDaysStreak = 0;
    }
    persistLocalProgress();

    try {
        const res = await CozyApi.completeDay(summary);
        if (!res?._offlineQueued) {
            applyServerPayload(res);
        }
        _navigateTo('end-of-day', {
            summary: res?.summary || summary,
            unlocks: res?.unlocks || [],
            tutorials: res?.tutorials || [],
        });
    } catch (err) {
        CozyNotice.show('Saved locally', err.message, 'warning');
        _navigateTo('end-of-day', { summary, unlocks: [], tutorials: [] });
    }
}

function _startPatienceTimer(seconds) {
    stopPatience();
    _patienceRatio = 1.0;
    _patienceElapsedMs = 0;
    _patiencePaused = false;
    _patienceLastTickMs = performance.now();

    const drainMult = Number(_dayData?.patienceDrainMultiplier || 1.0);
    const durationMs = Math.max(20000, Number(seconds || 95) * 1000);

    document.getElementById('floor-patience-wrap')?.classList.remove('hidden');
    _syncPatienceUi();

    _patienceInterval = setInterval(() => {
        const now = performance.now();
        if (!_patiencePaused) {
            _patienceElapsedMs += (now - _patienceLastTickMs) * drainMult;
            _patienceRatio = Math.max(0, Math.min(1, 1 - _patienceElapsedMs / durationMs));
            _syncPatienceUi();
            if (_patienceRatio <= 0) {
                clearInterval(_patienceInterval);
                _patienceInterval = null;
            }
        }
        _patienceLastTickMs = now;
    }, 250);
}

function _hidePatienceBar() {
    document.getElementById('floor-patience-wrap')?.classList.add('hidden');
}

function _syncPatienceUi() {
    const pct = Math.round(_patienceRatio * 100);
    const cls = pct > 55 ? 'bg-[#81B29A]' : pct > 28 ? 'bg-[#F3CC8B]' : 'bg-[#C94C4C]';

    [
        ['floor-patience-bar', 'floor-patience-pct'],
        ['kitchen-patience-bar', 'kitchen-patience-pct'],
    ].forEach(([barId, pctId]) => {
        const bar = document.getElementById(barId);
        const lbl = document.getElementById(pctId);
        if (bar) {
            bar.style.width = `${pct}%`;
            bar.className = `h-full ${cls}`;
        }
        if (lbl) lbl.textContent = `${pct}%`;
    });
}

function _updateQuestsProgress({ isDelivery, outcome, tipEarned }) {
    for (const q of _dayData?.dailyQuests || []) {
        if (q.claimed) continue;
        if (q.kind === 'serveOrders') q.progress = Math.min(q.target, q.progress + 1);
        else if (q.kind === 'perfectOrders' && outcome === 'perfect') q.progress = Math.min(q.target, q.progress + 1);
        else if (q.kind === 'earnTips') q.progress = Math.min(q.target, q.progress + tipEarned);
        else if (q.kind === 'serveDelivery' && isDelivery && outcome !== 'failed') q.progress = Math.min(q.target, q.progress + 1);
    }
}

function _openQuestsModal() {
    CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
    pausePatience();

    const weather = _dayData?.weatherEvent;
    const renderBody = () => {
        const quests = _dayData?.dailyQuests || [];
        return `
            ${weather ? `<div class="cozy-card-flat bg-[#FFF6DE] px-3 py-2 text-xs font-black text-[#3A2E34]">${escapeHtml(weather.title)} (${escapeHtml(weather.buffBadge)})</div>` : ''}
            <div class="space-y-2">
                ${quests.map((q) => {
                    const done = q.progress >= q.target;
                    const canClaim = done && !q.claimed;
                    const pct = Math.min(100, Math.round((q.progress / Math.max(1, q.target)) * 100));
                    const rewardHtml = formatCurrencyHtml(q.rewardCoins, q.rewardGems, { sizeClass: 'w-3.5 h-3.5' });
                    return `
                        <div class="cozy-card-flat p-3 flex items-center justify-between gap-2.5 ${q.claimed ? 'bg-[#EAF4EE]' : 'bg-[#FAF4EA]'}">
                            <div class="flex-1 min-w-0 space-y-1.5">
                                <div class="text-xs sm:text-sm font-black text-[#3A2E34]">${escapeHtml(q.title)}</div>
                                <div class="flex items-center gap-2">
                                    <div class="flex-1 h-2.5 rounded-full bg-[#F0E4D2] border border-[#3A2E34] overflow-hidden">
                                        <div class="h-full ${done ? 'bg-[#81B29A]' : 'bg-[#E07A5F]'}" style="width:${pct}%"></div>
                                    </div>
                                    <span class="text-xs font-black">${q.progress}/${q.target}</span>
                                </div>
                            </div>
                            ${q.claimed
                                ? '<span class="px-2.5 py-1 rounded-lg bg-[#EAF4EE] border border-[#568971] text-xs font-black text-[#2D5940] shrink-0">✓ Claimed</span>'
                                : `<button type="button" data-claim-quest="${escapeHtml(q.id)}" ${canClaim ? '' : 'disabled'}
                                    class="cozy-btn ${canClaim ? 'cozy-btn-sage' : 'cozy-btn-butter'} px-3 py-1.5 text-xs shrink-0">
                                    ${canClaim ? 'Claim ' : ''}${rewardHtml}
                                  </button>`}
                        </div>`;
                }).join('') || '<p class="text-xs text-[#4B4756]">No daily quests for this replay.</p>'}
            </div>
            <p class="text-[11px] font-bold text-[#4B4756]">Any completed quests left unclaimed are automatically claimed at the end of the day.</p>
        `;
    };

    const bindClaimHandlers = () => {
        document.querySelectorAll('[data-claim-quest]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const q = (_dayData?.dailyQuests || []).find((x) => x.id === btn.dataset.claimQuest);
                if (!q || q.claimed || q.progress < q.target) return;

                const rewardCoins = Number(q.rewardCoins || 0);
                const rewardGems = Number(q.rewardGems || 0);
                const st = getState();

                q.claimed = true;
                st.coins = Number(st.coins || 0) + rewardCoins;
                st.gems = Number(st.gems || 0) + rewardGems;
                st.claimedDailyQuests = [...new Set([...(st.claimedDailyQuests || []), q.id])];
                persistLocalProgress();

                CozyAudio.playSfx(AUDIO_PATHS.sfxCoinChime);
                CozyAudio.haptic(false);
                _refreshHud();

                const bodyEl = document.getElementById('cozy-modal-body');
                if (bodyEl) {
                    bodyEl.innerHTML = renderBody();
                    bindClaimHandlers();
                }

                CozyApi.claimDailyQuest(q.id, rewardCoins, rewardGems)
                    .then((res) => {
                        applyServerPayload(res);
                        _refreshHud();
                    })
                    .catch((err) => {
                        q.claimed = false;
                        st.coins = Math.max(0, Number(st.coins || 0) - rewardCoins);
                        st.gems = Math.max(0, Number(st.gems || 0) - rewardGems);
                        persistLocalProgress();
                        _refreshHud();
                        CozyNotice.show('Could not claim reward', err.message, 'error');
                        const currentBody = document.getElementById('cozy-modal-body');
                        if (CozyModal.isOpen() && currentBody) {
                            currentBody.innerHTML = renderBody();
                            bindClaimHandlers();
                        }
                    });
            });
        });
    };

    CozyModal.show({
        title: `Day ${_dayData?.day || 1} Daily Quests`,
        icon: '/assets/images/ui/icon_star.webp',
        body: renderBody(),
        onClose: () => {
            if ((_phase === 'greeting' || _phase === 'ordering') && !_busyTransition) {
                resumePatience();
            }
        },
    });
    bindClaimHandlers();
}

function _onPauseClicked() {
    CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
    pausePatience();
    showPauseModal({
        currentDay: Number(_dayData?.day || 1),
        showDayActions: true,
        onResume: () => {
            if ((_phase === 'greeting' || _phase === 'ordering') && !_busyTransition) {
                resumePatience();
            }
        },
        onRestartDay: () => {
            stopPatience();
            _navigateTo('morning');
        },
        onExitToMenu: () => {
            stopPatience();
            _navigateTo('main-menu');
        },
    });
}

function _syncRenderer({ customer, owner } = {}) {
    if (!_renderer) return;
    const state = getState();
    const curOrder = _currentOrder();
    const nextCustomer = customer !== undefined
        ? customer
        : (curOrder ? { id: curOrder.characterId, expression: 'neutral', talking: false, bounceAt: 0 } : null);

    _renderer.setSceneState({
        equippedDecor: state.equippedDecor || {},
        tipJarTier: Number((state.upgradeTiers || {}).golden_tip_jar || 0),
        customer: nextCustomer,
        owner: owner !== undefined ? owner : null,
        seatedDiners: _seatedDiners,
    });
}

function _refreshHud() {
    const state = getState();
    const totalOrders = (_dayData?.orders || []).length;
    const curOrderNum = Math.min(totalOrders, _orderIndex + 1);

    _setText('floor-day-pill', _dayData?.orderOnlyRetry
        ? `Order Replay · ${curOrderNum}/${totalOrders}`
        : `Day ${_dayData?.day || 1} · ${curOrderNum}/${totalOrders}`);
    _setText('floor-weather-pill', _dayData?.weatherEvent?.title || 'Sunny');
    _setText('floor-coins', state.coins ?? 55);
    _setText('floor-gems', state.gems ?? 3);

    const feverPill = document.getElementById('floor-fever-pill');
    if (feverPill) {
        const streak = Number(state.currentPerfectStreak || 0);
        feverPill.classList.toggle('hidden', !state.isComboFever);
        _setText('floor-fever-text', `Hot Streak x${streak}!`);
    }

    const delivBtn = document.getElementById('btn-floor-delivery');
    if (delivBtn) {
        delivBtn.classList.toggle('hidden', !_dayData?.pendingDeliveryOrder || _phase === 'cutscene' || _phase === 'serving');
    }

    const claimable = (_dayData?.dailyQuests || []).filter((q) => q.progress >= q.target && !q.claimed).length;
    const qBadge = document.getElementById('floor-quest-badge');
    if (qBadge) {
        qBadge.textContent = claimable;
        qBadge.classList.toggle('hidden', claimable === 0);
    }
}

function _playCounterHandoff(outcome) {
    const layer = document.getElementById('floor-handoff-layer');
    if (!layer || outcome === 'failed') return;

    const state = getState();
    const boxItem = catalogDecor((state.equippedDecor || {}).pizzaBox || 'box_kraft');
    const boxSrc = `/${boxItem?.sceneAsset || 'assets/images/restaurant/box_kraft.webp'}`;

    const boxEl = document.createElement('img');
    boxEl.src = boxSrc;
    boxEl.alt = '';
    boxEl.className = 'absolute left-1/2 bottom-28 -translate-x-1/2 w-16 h-16 object-contain will-change-transform';
    layer.appendChild(boxEl);

    const anim = boxEl.animate(
        [
            { transform: 'translate(-50%, 0) scale(1)', opacity: 1 },
            { transform: 'translate(-50%, -62px) scale(1.08)', opacity: 0 },
        ],
        { duration: 520, easing: 'ease-out', fill: 'forwards' }
    );
    anim.onfinish = () => boxEl.remove();
}

function _composeReview(order, grade) {
    const char = catalogCharacter(order.characterId);
    const recipeName = order.pizzas?.[0]?.recipeName || 'House Pizza';
    const pct = Math.max(0, Math.min(100, Math.round((grade.craftScore ?? grade.totalScore ?? 0) * 100)));
    const stars = grade.reactionTier === 'ecstatic' ? 5
        : grade.reactionTier === 'happy' ? 4
        : grade.reactionTier === 'okay' ? 3
        : (pct >= 42 ? 2 : 1);

    const headline = grade.reactionTier === 'ecstatic'
        ? `Best ${recipeName} on Maple Street!`
        : grade.reactionTier === 'happy'
        ? `Warm, Crisp ${recipeName}`
        : grade.reactionTier === 'okay'
        ? 'Tasty Slice, Small Mix-Up'
        : 'Not Quite What I Ordered';

    const note = grade.feedbackNotes?.[0] || '';
    const comment = grade.reactionTier === 'ecstatic'
        ? `My ${recipeName} came out piping hot (${pct}% quality). Already craving another!`
        : grade.reactionTier === 'happy'
        ? `Loved the golden crunch on the ${recipeName}! ${note}`
        : grade.reactionTier === 'okay'
        ? `Still enjoyed the ${recipeName}, though next time watch this: ${note}`
        : `Ordered ${recipeName} and ran into a snag: ${note}`;

    return {
        characterId: char.id,
        characterName: char.name,
        recipeName,
        stars,
        scorePct: pct,
        headline,
        comment: comment.trim(),
    };
}

function _expressionForReaction(tier) {
    switch (tier) {
        case 'ecstatic':
        case 'happy':
            return 'happy';
        case 'okay':
            return 'thinking';
        default:
            return 'annoyed';
    }
}

function _setText(id, val) {
    const el = document.getElementById(id);
    if (el) el.textContent = String(val ?? '');
}