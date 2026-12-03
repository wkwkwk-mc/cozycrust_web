import { openPantry, pantryLabel, syncPantryButtons } from '../pantry.js';
import { revealDialogue, stopDialogue, typeDialogue } from '../ui/dialogue.js';
import { CozyApi } from '../api.js';
import { AUDIO_PATHS, CozyAudio } from '../audio.js';
import { coinIconHtml, escapeHtml, formatCurrencyHtml, gemIconHtml, personalizeText, Sprites } from '../assets.js';
import { isGameGateBlocking } from '../fullscreen.js';
import { RestaurantStageRenderer } from '../restaurantRenderer.js';
import { playShopEntrance } from '../shopEntrance.js';
import { CozyModal } from '../ui/modal.js';
import { CozyNotice } from '../ui/toast.js';
import { showPauseModal } from '../ui/gameModals.js';
import { openUserManual } from '../ui/userManual.js';
import { completeTutorialGuide, hideTutorialGuide, isTutorialGuideEnabled, pointTutorialAt } from '../ui/tutorialGuide.js';
import { playCutscene, stopCutscene, isCutsceneActive } from './cutscenePlayer.js';
import {
    applyServerPayload,
    catalogCharacter,
    catalogDecor,
    catalogKitchenSkin,
    catalogSideItem,
    getCatalogs,
    getProfile,
    getSettings,
    getState,
    persistLocalProgress,
} from '../store.js';

let _navigateTo = null;
let _openKitchen = null;
let _renderer = null;
let _entrance = null;

let _dayData = null;
let _challengeRun = null;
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
let _displayedPatiencePct = null;

let _seatedDiners = [];
let _nextSeatSlot = 0;
let _ledger = null;

const SHIFT_MS = 360000;
let _elapsed = 0;
let _lastTick = 0;
let _progressKey = '';
let _served = new Set();
let _lastSave = 0;
let _clockCheckpoint = 0;
let _admittedId = null;
let _overtimeNotified = false;
let _lastClockStr = '';
let _kitchenPrewarmed = false;

function _prewarmKitchenInIdle() {
    if (_kitchenPrewarmed) return;
    _kitchenPrewarmed = true;
    const state = getState();
    const skin = (state.equippedDecor || {}).ovenSkin || 'oven_brick';
    const prepSkinAsset = catalogKitchenSkin(state.equippedKitchenSkins?.prepSkin)?.sceneAsset;
    const sliceSkinAsset = catalogKitchenSkin(state.equippedKitchenSkins?.sliceSkin)?.sceneAsset;
    const assets = [
        prepSkinAsset ? `/${prepSkinAsset}` : '/assets/images/kitchen/kitchen_bg_prep.webp',
        sliceSkinAsset ? `/${sliceSkinAsset}` : '/assets/images/kitchen/kitchen_bg_slice.webp',
        '/assets/images/kitchen/kitchen_bg_prep.webp',
        '/assets/images/kitchen/kitchen_bg_slice.webp',
        `/assets/images/kitchen/kitchen_bg_oven_${skin}_f0.webp`,
        '/assets/images/kitchen/bins/bin_dough_classic.webp',
        '/assets/images/kitchen/bins/bin_dough_wheat.webp',
        '/assets/images/kitchen/bins/bin_sauce_tomato.webp',
        '/assets/images/kitchen/bins/bin_sauce_pesto.webp',
        '/assets/images/kitchen/bins/bin_sauce_garlic.webp',
        '/assets/images/kitchen/bins/bin_cheese.webp',
        ...(state.unlockedIngredients || []).flatMap((id) => [
            `/assets/images/ingredients/${id}.webp`,
            `/assets/images/kitchen/bins/bin_${id}.webp`,
        ]),
    ];
    const run = () => Sprites.preloadBatch(assets, null, 6).catch(() => {});
    if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: 1500 });
    else setTimeout(run, 400);
}

function _saveShift() {
    if (!_progressKey) return;
    try {
        localStorage.setItem(_progressKey, JSON.stringify({
            openingId: _dayData.clock?.openingId ?? null,
            admittedId: _admittedId, generation: getState().saveGeneration, day: _dayData.day, elapsed: _elapsed, served: [..._served], ledger: _ledger,
            quests: _dayData.dailyQuests, deliveryDone: !_dayData.pendingDeliveryOrder,
        }));
    } catch { /* Storage may be unavailable in private browsing. */ }
}

function _checkpointClock() {
    if (!_progressKey || navigator.onLine === false) return;
    const state = getState();
    if (!state.saveGeneration) return;
    _clockCheckpoint = _elapsed;
    CozyApi.checkpointClock({
        day: _dayData.day, slotNumber: state.slotNumber, generation: state.saveGeneration,
        openingId: _dayData.clock?.openingId ?? null, elapsedMs: Math.floor(_elapsed), ticketId: _admittedId,
    }).catch(() => {}); // The device checkpoint also survives a connection loss.
}

function _clockLabel() {
    const minutes = 540 + Math.floor(_elapsed / 500);
    const hours = Math.floor(minutes / 60);
    return `${hours % 12 || 12}:${String(minutes % 60).padStart(2, '0')} ${hours < 12 ? 'AM' : 'PM'}`;
}

function _currentRushPeriod() {
    if (_challengeRun) return 'Daily Rush';
    if (_elapsed >= 90000 && _elapsed < 150000) return 'Lunch Rush';
    if (_elapsed >= 270000 && _elapsed < 330000) return 'Dinner Rush';
    return null;
}

function _upcomingQueueCharacterIds() {
    const rush = _currentRushPeriod();
    if (!rush) return [];
    const orders = _dayData?.orders || [];
    return orders.slice(_orderIndex + 1, _orderIndex + 4).map((o) => o.characterId).filter(Boolean);
}

function _formatDietaryBadge(tag) {
    switch (tag) {
        case 'vegan': return '🌿 Vegan';
        case 'vegetarian': return '🥗 Vegetarian';
        case 'dairy_free': return '🥛 Dairy-Free';
        case 'wheat_only': return '🌾 Wheat Only';
        default: return '';
    }
}

function _syncRushBadgeUi() {
    const rushPill = document.getElementById('floor-rush-pill');
    if (rushPill) {
        const rush = _currentRushPeriod();
        const waiting = _upcomingQueueCharacterIds().length;
        if (rush) {
            rushPill.textContent = waiting > 0 ? `${rush} · ${waiting} waiting` : `${rush} · +15% Tips`;
            rushPill.classList.remove('hidden');
        } else {
            rushPill.classList.add('hidden');
        }
    }
    const viralPill = document.getElementById('floor-viral-pill');
    if (viralPill) {
        const viral = Boolean(getState().perks?.viralBuzzActive) && !_challengeRun;
        viralPill.classList.toggle('hidden', !viral);
    }
}

function _tickShift() {
    const now = performance.now();
    const delta = _lastTick ? now - _lastTick : 0;
    _lastTick = now;
    if (_challengeRun) return;
    if (!_dayData || _dayData.orderOnlyRetry || _dayData.cutsceneOnlyRetry || _phase === 'cutscene' || _phase === 'arriving'
        || document.hidden || CozyModal.isOpen() || isGameGateBlocking()) return;
    const inService = ['screen-floor','screen-kitchen'].some(id => !document.getElementById(id)?.classList.contains('hidden'));
    if (!inService || _phase === 'closed') return;
    const prevRush = _currentRushPeriod();
    _elapsed = Math.min(SHIFT_MS, _elapsed + delta);
    const nextRush = _currentRushPeriod();
    if (_renderer) _renderer.daylightProgress = _elapsed / SHIFT_MS;
    if (prevRush !== nextRush) {
        _syncRushBadgeUi();
        if (_renderer) _renderer.rushQueue = _upcomingQueueCharacterIds();
        if (nextRush) {
            CozyNotice.show(`${nextRush} Started!`, 'Guests are lining up outside! Serve at 60%+ patience for +15% Rush Speed tips.', 'info');
        }
    }
    const clockStr = _clockLabel();
    const isOvertime = _elapsed >= SHIFT_MS;
    const floorPillStr = `Day ${_dayData.day} · ${clockStr}${isOvertime ? ' (Last Order)' : ''}`;
    if (clockStr !== _lastClockStr || isOvertime) {
        _lastClockStr = clockStr;
        _setText('kitchen-clock', clockStr);
        _setText('floor-day-pill', floorPillStr);
    }
    if (_elapsed - _clockCheckpoint >= 30000 || (_elapsed === SHIFT_MS && _clockCheckpoint < SHIFT_MS)) _checkpointClock();
    if (_elapsed === SHIFT_MS) {
        const canClose = ['greeting','ordering'].includes(_phase) && !_busyTransition;
        document.getElementById('btn-floor-close')?.classList.toggle('hidden', !canClose);
        const label = document.querySelector('#btn-floor-next-guest span');
        if (label) label.textContent = 'Close Shop';
        document.getElementById('btn-floor-delivery')?.classList.add('hidden');
        if (!_overtimeNotified && (_phase === 'greeting' || _phase === 'ordering' || !document.getElementById('screen-kitchen')?.classList.contains('hidden'))) {
            _overtimeNotified = true;
            CozyNotice.show(
                '9:00 PM — Overtime Last Order',
                'Finish serving this final customer — the shop will close right after.',
                'info'
            );
        }
        if (_phase === 'quiet' && !_busyTransition) _finishDayAndOpenEod();
    }
    if (now - _lastSave > 4000) { _saveShift(); _lastSave = now; }
}

export function initRestaurantFloor({ navigateTo, openKitchen }) {
    _navigateTo = navigateTo;
    _openKitchen = openKitchen;
    setInterval(_tickShift, 250);
    window.addEventListener('pagehide', _saveShift);
    document.querySelectorAll('[data-pantry]').forEach((el) => el.addEventListener('click', () => {
        CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
        const wasPaused = _patiencePaused;
        pausePatience();
        openPantry(0, {
            onClose: () => {
                syncPantryButtons(getState());
                const inService = ['screen-floor', 'screen-kitchen']
                    .some((id) => !document.getElementById(id)?.classList.contains('hidden'));
                if (!wasPaused && inService && !isGameGateBlocking() && !_busyTransition) {
                    resumePatience();
                }
            },
        });
    }));

    document.getElementById('btn-floor-close')?.addEventListener('click', async () => {
        const close = await CozyModal.confirm({
            title: 'Close for the night?', message: 'Any unfinished story ticket carries over to your next shift.',
            confirmLabel: 'Close shop', cancelLabel: 'Finish ticket',
        });
        if (close && _elapsed === SHIFT_MS && !_busyTransition) _finishDayAndOpenEod();
    });
    document.getElementById('btn-floor-pause')?.addEventListener('click', _onPauseClicked);
    document.getElementById('btn-floor-manual')?.addEventListener('click', () => {
        CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
        const wasPaused = _patiencePaused;
        pausePatience();
        hideTutorialGuide();
        openUserManual('counter', {
            onClose: () => {
                if (!wasPaused && !document.getElementById('screen-floor')?.classList.contains('hidden') && !isGameGateBlocking() && !_busyTransition) {
                    resumePatience();
                }
                _syncFloorTutorial();
            },
        });
    });
    document.getElementById('btn-floor-quests')?.addEventListener('click', _openQuestsModal);
    document.getElementById('btn-floor-delivery')?.addEventListener('click', _onStartDeliveryOrder);
    document.getElementById('floor-dialogue-card')?.addEventListener('click', _onFloorDialogueTap);
    window.addEventListener('cozy:tutorial-refresh', () => {
        if (!document.getElementById('screen-floor')?.classList.contains('hidden')) {
            _syncFloorTutorial();
        }
    });

    const syncServiceResume = () => {
        _lastTick = performance.now();
        if (document.hidden || isGameGateBlocking()) {
            _saveShift();
            _checkpointClock();
            pausePatience();
        } else if (
            _dayData
            && !_busyTransition
            && !CozyModal.isOpen()
            && (
                !document.getElementById('screen-kitchen')?.classList.contains('hidden')
                || (!document.getElementById('screen-floor')?.classList.contains('hidden') && (_phase === 'greeting' || _phase === 'ordering'))
            )
        ) {
            resumePatience();
        }
    };

    document.addEventListener('visibilitychange', syncServiceResume);
    window.addEventListener('cozy:gate-change', syncServiceResume);
}

export function enterFloor(ctx = null) {
    _busyTransition = false;

    const canvas = document.getElementById('floor-interior-canvas');
    if (canvas && !_renderer) {
        _renderer = new RestaurantStageRenderer(canvas, getCatalogs(), true);
    }

    if (ctx?.challengeData) {
        _challengeRun = {
            date: ctx.challengeData.date,
            title: ctx.challengeData.title || 'Daily Rush Challenge',
            startedAtMs: performance.now(),
            pizzasServed: 0,
            perfectOrders: 0,
            coinsEarned: 0,
            tossedPizzas: 0,
            score: 0,
        };
        _dayData = {
            day: Number(getState().currentDay || 1),
            orders: (ctx.challengeData.orders || []).map((o) => ({ ...o, isDailyChallenge: true })),
            dailyQuests: [],
            weatherEvent: { title: 'Daily Rush', buffBadge: 'Ranked Run', tipMultiplierBonus: 0 },
            patienceDrainMultiplier: 1.0,
            isDailyChallenge: true,
        };
        _orderIndex = 0;
        _seatedDiners = [];
        _nextSeatSlot = 0;
        _lastGrade = null;
        _lastPayoutHtml = '';
        _servingDelivery = false;
        _ledger = null;
        _admittedId = null;
        _elapsed = 95000;
        _progressKey = '';
        _served = new Set();
        _prewarmKitchenInIdle();
        if (_renderer) _renderer.daylightProgress = 0.28;
        _syncRenderer();
        _renderer?.start();
        _refreshHud();
    } else if (ctx?.dayData) {
        _challengeRun = null;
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

        _admittedId = _dayData.clock?.ticketId || null;
        _elapsed = _dayData.clock?.elapsedMs || 0;
        _clockCheckpoint = _elapsed;
        _overtimeNotified = _elapsed >= SHIFT_MS;
        _lastClockStr = '';
        _lastTick = performance.now();
        _prewarmKitchenInIdle();
        _served = new Set();
        _progressKey = _dayData.orderOnlyRetry || _dayData.cutsceneOnlyRetry ? '' :
            `cozy:shift:${getProfile()?.linkedUser?.id ?? 'local'}:${getState().slotNumber || 1}`;
        try {
            const saved = JSON.parse(localStorage.getItem(_progressKey));
            if (saved && saved.generation === getState().saveGeneration && saved.day === _dayData.day && _progressKey) {
                const serverOpeningId = _dayData.clock?.openingId ?? null;
                if (serverOpeningId !== null && saved.openingId === serverOpeningId && (saved.elapsed || 0) >= _elapsed) {
                    _elapsed = Math.min(SHIFT_MS, saved.elapsed || 0);
                    _admittedId = saved.admittedId;
                }
                _served = new Set(saved.served);
                _ledger = saved.ledger || _ledger;
                if (saved.deliveryDone) _dayData.pendingDeliveryOrder = null;
                for (const quest of _dayData.dailyQuests || []) {
                    const cached = saved.quests?.find(q => q.id === quest.id);
                    if (cached) {
                        quest.claimed ||= cached.claimed;
                        quest.progress = Math.max(quest.progress, cached.progress);
                    }
                }
                _dayData.orders = _dayData.orders.filter(order => !_served.has(order.characterId));
            }
        } catch { /* Start with today's service schedule. */ }
        _saveShift();
        const admitted = _dayData.orders.find(o => o.id === _admittedId);
        if (admitted) _dayData.orders = [admitted, ..._dayData.orders.filter(o => o !== admitted)];
        if (_renderer) _renderer.daylightProgress = _elapsed / SHIFT_MS;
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
        // When returning from Kitchen after tapping Serve, free the oldest full seat immediately
        // so the player never sees an existing diner abruptly vanish and morph into the newly served guest.
        const kRes = ctx?.fromKitchenResult;
        if (kRes && kRes.action === 'complete' && !kRes.isDelivery) {
            const outcome = kRes.localResolution?.grade?.outcome;
            if (outcome !== 'failed' && _seatedDiners.length >= 4) {
                _seatedDiners = _seatedDiners.filter(
                    (d) => d.seatIndex !== _nextSeatSlot && d.characterId !== kRes.order?.characterId
                );
            }
        }
        _syncRenderer();
        _renderer?.start();
        _refreshHud();
    }

    if (!isCutsceneActive()) {
        CozyAudio.playBgm(AUDIO_PATHS.bgmFloor);
        CozyAudio.setAmbientScene?.('floor', 0.25 + _seatedDiners.length * 0.16);
        if (ctx?.fromKitchenResult) {
            _handleKitchenResult(ctx.fromKitchenResult);
        } else {
            _prepareCurrentOrder();
        }
    }
}

export function exitFloor() {
    hideTutorialGuide();
    CozyAudio.setAmbientScene?.('none', 0);
    _entrance?.abort();
    _entrance = null;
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

async function _prepareCurrentOrder() {
    _entrance?.abort();
    _entrance = null;
    const order = _currentOrder();
    if (_challengeRun && !order) {
        _finishDailyChallenge();
        return;
    }
    if (!order && _elapsed < SHIFT_MS && !_dayData.orderOnlyRetry) {
        _phase = 'quiet';
        _busyTransition = false;
        _syncRenderer({ customer: null, owner: null });
        _hideGradeMeter();
        _hidePatienceBar();
        const bubble = document.getElementById('floor-bubble');
        if (bubble) bubble.dataset.speaker = 'guest';
        _setText('floor-speaker-badge', 'Dining room');
        _setText('floor-speaker-role', '');
        _setText('floor-dialogue-text', 'Everyone on today’s list has been served. There’s time to restock before the lights go out.');
        _setText('floor-dialogue-hint', '');
        document.getElementById('floor-dialogue-card')?.classList.remove('hidden');
        const actions = document.getElementById('floor-dialogue-actions');
        actions.innerHTML = '<button type="button" class="cozy-btn cozy-btn-cream px-4 py-2">Skip ahead to 9 PM</button>';
        actions.firstElementChild.onclick = () => {
            _elapsed = SHIFT_MS;
            _tickShift();
        };
        return;
    }
    if (!order || (_elapsed >= SHIFT_MS && !_dayData.orderOnlyRetry && _admittedId !== order.id)) {
        _finishDayAndOpenEod();
        return;
    }

    const state = getState();
    if (!_challengeRun && !order.isStoryOrder && (state.pantryUnits ?? 100) + 2 * state.coins < 8) {
        order.pizzas = [{ dough: 'classic', sauce: 'tomato', wantCheese: true, toppings: [],
            targetSlices: 6, bakePreference: 'regular', basePay: 14, recipeName: 'Community Cheese Pie' }];
        order.orderLine = `${catalogCharacter(order.characterId).name} here for the community cheese pie. Six slices, please.`;
        order.clarifyLine = 'Classic dough, tomato, cheese, baked golden. The starter basket covers it.';
        order.hintReply = 'Collect a free starter basket at the pantry if the shelves are empty.';
    }
    order.serviceDay = _dayData.day;
    const alreadyAdmitted = _admittedId === order.id;
    _seatedDiners = _seatedDiners.filter((d) => d.characterId !== order.characterId);
    _clarified = false;
    _hintRevealed = false;
    _lastGrade = null;
    _lastPayoutHtml = '';
    _servingDelivery = false;
    _hideGradeMeter();

    _phase = 'arriving';
    _busyTransition = true;
    stopPatience();
    _hidePatienceBar();
    stopDialogue();
    _renderFloorDialogue();
    _syncRenderer({ customer: null, owner: null });
    if (!alreadyAdmitted) {
        const entrance = new AbortController();
        _entrance = entrance;
        await playShopEntrance(document.getElementById('floor-entry'), _renderer, catalogCharacter(order.characterId),
            entrance.signal, () => {
                _admittedId = order.id;
                _setText('floor-dialogue-text', 'Coming to the counter…');
                _saveShift();
                _checkpointClock();
                CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
            }, () => _syncRenderer());
        if (entrance.signal.aborted) return;
        _entrance = null;
    }
    _phase = 'greeting';
    _busyTransition = false;
    _lastTick = performance.now();
    _startPatienceTimer(order.patienceSeconds || 100);
    _renderFloorDialogue();
    _refreshHud();
}

function _renderFloorDialogue(bounce = false) {
    const order = _currentOrder();
    if (!order) return;

    const state = getState();
    const customer = catalogCharacter(order.characterId);
    const bubble = document.getElementById('floor-bubble');
    if (bubble) bubble.dataset.speaker = _phase === 'arriving' ? 'arrival' : 'guest';

    const badgeEl = document.getElementById('floor-speaker-badge');
    if (badgeEl) {
        badgeEl.className = `px-2.5 py-0.5 rounded-lg border border-[#3A2E34] text-xs font-black shrink-0 ${order.isVipCritic ? 'bg-[#D98B2B] text-white' : 'bg-[#E07A5F] text-white'}`;
    }
    _setText('floor-speaker-badge', customer.name || 'Neighbor');
    _setText('floor-speaker-role', order.isVipCritic ? 'VIP Food Critic' : (customer.role || 'Maple Street Regular'));

    const specialEl = document.getElementById('floor-special-tags');
    if (specialEl) {
        const pills = [];
        if (order.isVipCritic) {
            pills.push('<span class="px-2 py-0.5 rounded-md bg-[#F3CC8B] border border-[#3A2E34] text-[10px] font-black text-[#5C3110]">★ 2× Pay + Viral Buzz</span>');
        }
        if (order.dietaryTag) {
            pills.push(`<span class="px-2 py-0.5 rounded-md bg-[#EAF4EE] border border-[#3A2E34] text-[10px] font-black text-[#2D5940]">${escapeHtml(_formatDietaryBadge(order.dietaryTag))}</span>`);
        }
        if (order.sideItemId) {
            const side = catalogSideItem(order.sideItemId);
            if (side) {
                pills.push(`<span class="px-2 py-0.5 rounded-md bg-[#FFF6DE] border border-[#3A2E34] text-[10px] font-black text-[#7A3920]">+ ${escapeHtml(side.name)}</span>`);
            }
        }
        if (pills.length > 0 && _phase !== 'arriving') {
            specialEl.innerHTML = pills.join('');
            specialEl.classList.remove('hidden');
        } else {
            specialEl.innerHTML = '';
            specialEl.classList.add('hidden');
        }
    }

    document.getElementById('floor-dialogue-card')?.classList.remove('hidden');

    const textEl = document.getElementById('floor-dialogue-text');
    const actionsEl = document.getElementById('floor-dialogue-actions');
    const hintEl = document.getElementById('floor-dialogue-hint');
    if (!textEl || !actionsEl || !hintEl) return;

    actionsEl.innerHTML = '';

    if (_phase === 'arriving') {
        textEl.textContent = 'Tap ! above the customer to greet them.';
        hintEl.textContent = '';
        setTimeout(_syncFloorTutorial, 280);
        return;
    }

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

        dialogueRaw = g?.outcome === 'perfect' ? order.perfectReaction :
            (g?.outcome === 'acceptable' ? order.acceptableReaction : order.failedReaction);
        exp = _expressionForReaction(g?.reactionTier);

        const hasMoreOrders = _orderIndex + 1 < (_dayData?.orders || []).length;
        const btnLabel = _challengeRun
            ? (hasMoreOrders ? 'Next Rush Guest' : 'Submit Rush Score')
            : _dayData?.orderOnlyRetry
                ? 'Finish Replay'
                : (_elapsed >= SHIFT_MS ? 'Close Shop' : (hasMoreOrders ? 'Next Customer' : 'Finish Service'));

        hintEl.textContent = '';
        actionsEl.innerHTML = `
            <button type="button" id="btn-floor-next-guest" class="cozy-btn cozy-btn-terracotta px-5 py-2 text-xs sm:text-sm">
                <img src="/assets/images/ui/icon_star.webp" alt="" class="w-4 h-4">
                <span>${btnLabel}</span>
            </button>`;
        document.getElementById('btn-floor-next-guest')?.addEventListener('click', (e) => {
            e.stopPropagation();
            CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
            if (isTutorialGuideEnabled()) {
                completeTutorialGuide();
            }
            _advanceToNextCustomer();
        });
    }

    const portrait = { id: order.characterId, expression: exp, bounceAt: bounce ? performance.now() : 0 };
    _syncRenderer({ customer: { ...portrait, talking: true }, owner: null });
    typeDialogue(personalizeText(dialogueRaw, state), customer.voicePitch || 'mid', () => {
        _syncRenderer({ customer: { ...portrait, talking: false }, owner: null });
    });
    _syncFloorTutorial();
}

function _syncFloorTutorial() {
    if (!isTutorialGuideEnabled() || document.getElementById('screen-floor')?.classList.contains('hidden')) {
        hideTutorialGuide();
        return;
    }
    if (_phase === 'arriving') {
        const greetBtn = document.getElementById('btn-greet-arrival');
        if (greetBtn && !greetBtn.classList.contains('hidden')) {
            pointTutorialAt({
                element: greetBtn,
                title: 'Step 1 · Greet Guest',
                text: 'Tap ! above the arriving neighbor to welcome them to the counter.',
                side: 'right',
                padding: 8,
            });
            return;
        }
    } else if (_phase === 'greeting') {
        pointTutorialAt({
            selector: '#floor-dialogue-card',
            title: 'Step 2 · Take Order',
            text: 'Tap the speech card to listen to what pizza they want.',
            side: 'bottom',
            padding: 6,
        });
        return;
    } else if (_phase === 'ordering') {
        pointTutorialAt({
            selector: '#btn-floor-bake',
            title: 'Step 3 · Head to Kitchen',
            text: 'Tap Bake! to start prepping this pizza (or tap What? if you want a clearer clue).',
            side: 'left',
            padding: 6,
        });
        return;
    } else if (_phase === 'reaction') {
        pointTutorialAt({
            selector: '#btn-floor-next-guest',
            title: 'Order Complete!',
            text: 'Great job! Tap here to welcome your next neighbor.',
            side: 'left',
            padding: 6,
        });
        return;
    }
    hideTutorialGuide();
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
    if (isDelivery) { order.serviceDay = _dayData.day; pausePatience(); }
    _renderer?.stop();
    _openKitchen?.({
        order,
        isDelivery,
        isRushHour: Boolean(_currentRushPeriod()),
        isDailyChallenge: Boolean(_challengeRun),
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
    if (!delivery || _elapsed >= SHIFT_MS || ['cutscene', 'arriving', 'serving', 'closed'].includes(_phase) || _busyTransition) return;
    CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
    _launchKitchenForOrder(delivery, true);
}

async function _handleKitchenResult(result) {
    if (result.action === 'restart_day') {
        stopPatience();
        _challengeRun = null;
        _navigateTo('morning');
        return;
    }
    if (result.action === 'exit_menu') {
        stopPatience();
        _challengeRun = null;
        _navigateTo('main-menu');
        return;
    }

    const { order, isDelivery, isDailyChallenge, ingredientSpend, tossedCount, localResolution, orderPromise } = result;
    const wasFever = Boolean(getState().isComboFever);

    if (!isDelivery) {
        stopPatience();
    }

    if (isDailyChallenge && _challengeRun && localResolution?.grade) {
        const grade = localResolution.grade;
        _challengeRun.pizzasServed += (order?.pizzas || []).length;
        _challengeRun.tossedPizzas += Number(tossedCount || 0);
        if (grade.outcome === 'perfect') _challengeRun.perfectOrders += 1;
        const earned = Number(grade.coinsEarned || 0) + Number(grade.tipEarned || 0);
        _challengeRun.coinsEarned += earned;
        const pts = Math.round(Number(grade.totalScore || 0) * 280) + (grade.outcome === 'perfect' ? 120 : 0);
        _challengeRun.score += pts;

        if (grade.outcome === 'perfect') CozyAudio.playSfx(AUDIO_PATHS.sfxCoinChime);
        else if (grade.outcome === 'acceptable') CozyAudio.playSfx(AUDIO_PATHS.sfxCoinChime, 0.72);
        else CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);

        _lastPayoutHtml = `<span class="text-[#2D5940] font-black">+${pts} pts</span>`;
        _playCounterHandoff(grade.outcome);
        _lastGrade = grade;
        _phase = 'reaction';
        _busyTransition = false;
        _renderFloorDialogue(true);
        _refreshHud();
        return;
    }

    _busyTransition = true;
    const settled = orderPromise ? await orderPromise : null;
    if (settled && !settled.ok) {
        try { applyServerPayload(await CozyApi.bootstrap()); } catch {}
        CozyNotice.show('Ticket could not be settled', settled.error?.message || 'Reopen service to resume this shift.', 'warning');
        _navigateTo('morning');
        return;
    }
    const response = settled?.data;
    if (response && !response._offlineQueued) applyServerPayload(response);
    const resolution = response?.grade ? response : localResolution;
    if (resolution) {
        await _presentOrderOutcome({ resolution, order, isDelivery, ingredientSpend, tossedCount, wasFever });
    }
}

async function _presentOrderOutcome({ resolution, order, isDelivery, ingredientSpend, tossedCount, wasFever }) {
    const grade = resolution.grade;
    const stateAfter = getState();
    const nowFever = Boolean(stateAfter.isComboFever);
    const boostedCoins = Number(resolution.boostedCoins ?? grade.coinsEarned);
    if (!isDelivery) { _served.add(order.characterId); _admittedId = null; }
    const xpGain = Number(resolution.xpGain ?? grade.xpEarned);

    if (_ledger) {
        _ledger.ordersServed += 1;
        _ledger.tossedPizzas += Number(tossedCount || 0);
        if (grade.outcome === 'perfect') _ledger.perfectOrders += 1;
        _ledger.salesCoins += boostedCoins;
        _ledger.tipCoins += Number(grade.tipEarned || 0);
        _ledger.ingredientCost = getState().restockSpend || 0;
        _ledger.xpGained += xpGain;
        _ledger.reviews.push(_composeReview(order, grade));
        if (_ledger.reviews.length > 3) {
            const sorted = [..._ledger.reviews].sort((a, b) => b.scorePct - a.scorePct);
            _ledger.reviews = [sorted[0], sorted[1], sorted[sorted.length - 1]].filter(Boolean);
        }
    }

    _updateQuestsProgress({ isDelivery, outcome: grade.outcome, tipEarned: Number(grade.tipEarned || 0) });

    _saveShift();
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
    const gemBonus = Number(resolution.deliveryGemBonus || 0) + Number(resolution.vipGemBonus || 0);
    const payoutParts = [
        `<span class="inline-flex items-center gap-0.5 text-[#2D5940]">+${boostedCoins}${coinIconHtml('w-3.5 h-3.5')}</span>`,
    ];
    if (tipEarned > 0) {
        payoutParts.push(`<span class="inline-flex items-center gap-0.5 text-[#A76A36]">+${tipEarned}${coinIconHtml('w-3.5 h-3.5')} tip</span>`);
    }
    if (gemBonus > 0) {
        payoutParts.push(`<span class="inline-flex items-center gap-0.5 text-[#3B7FA8]">+${gemBonus}${gemIconHtml('w-3.5 h-3.5')}</span>`);
    }
    if (Number(grade.rushBonusCoins || 0) > 0) {
        payoutParts.push('<span class="px-1.5 py-0.5 rounded bg-[#E07A5F] text-white text-[10px] font-black">Rush Bonus</span>');
    }
    if (Number(grade.sideBonusCoins || 0) > 0) {
        payoutParts.push('<span class="px-1.5 py-0.5 rounded bg-[#EAF4EE] text-[#2D5940] text-[10px] font-black">Side Bonus</span>');
    }
    _lastPayoutHtml = payoutParts.join('<span class="opacity-40 mx-0.5">&bull;</span>');

    if (resolution.viralBuzzGranted) {
        CozyNotice.show(
            'VIP Critic Rave Review!',
            'Earned +2 Gems and unlocked Viral Buzz (+25% Tips all day tomorrow)!',
            'success',
            '/assets/images/ui/icon_star.webp'
        );
    }

    _playCounterHandoff(grade.outcome);

    if (isDelivery) {
        _dayData.pendingDeliveryOrder = null;
        _saveShift();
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
        _seatedDiners = _seatedDiners.filter(
            (d) => d.seatIndex !== _nextSeatSlot && d.characterId !== servedOrder.characterId
        );
        _seatedDiners.push({
            seatIndex: _nextSeatSlot,
            characterId: servedOrder.characterId,
            startedAt: performance.now(),
        });
        _nextSeatSlot = (_nextSeatSlot + 1) % 4;
        CozyAudio.setAmbientScene?.('floor', 0.25 + _seatedDiners.length * 0.16);
    }

    _orderIndex++;
    _busyTransition = false;
    _prepareCurrentOrder();
}

async function _finishDailyChallenge() {
    if (_busyTransition || !_challengeRun) return;
    _busyTransition = true;
    _phase = 'closed';
    stopPatience();
    _hidePatienceBar();

    const run = _challengeRun;
    _challengeRun = null;
    const elapsedSeconds = Math.max(1, Math.round((performance.now() - run.startedAtMs) / 1000));
    const zeroWaste = run.tossedPizzas === 0;
    const speedBonus = Math.max(0, 300 - elapsedSeconds);
    const finalScore = Math.max(0, run.score + (zeroWaste ? 200 : 0) + speedBonus);

    try {
        const res = await CozyApi.submitDailyChallenge({
            score: finalScore,
            pizzasServed: run.pizzasServed,
            perfectOrders: run.perfectOrders,
            coinsEarned: run.coinsEarned,
            zeroWaste,
            elapsedSeconds,
        });
        applyServerPayload(res);
        CozyAudio.playSfx(AUDIO_PATHS.sfxUnlockFanfare);
        const rewardMsg = res.rewardGranted
            ? `Score ${finalScore} · Rank #${res.rank || 1} (+${res.rewardCoins} Coins & +${res.rewardGems} Gems!)`
            : `Score ${finalScore} · Rank #${res.rank || 1} on today's leaderboard!`;
        CozyNotice.show('Daily Rush Complete!', rewardMsg, 'success', '/assets/images/ui/icon_star.webp');
        _navigateTo('morning');
        window.dispatchEvent(new CustomEvent('cozy:open-daily-challenge', { detail: { submitted: res } }));
    } catch (err) {
        CozyNotice.show('Could not submit rush score', err.message, 'warning');
        _navigateTo('morning');
    } finally {
        _busyTransition = false;
    }
}

async function _finishDayAndOpenEod() {
    if (_busyTransition) return;
    _busyTransition = true;
    _phase = 'closed';
    _progressKey = '';
    stopPatience();
    _hidePatienceBar();

    const state = getState();
    const constants = getCatalogs().constants || {};
    const baseRent = Number(constants.dailyRentBase || 30);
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
        ingredientCost: state.restockSpend || 0,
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
    state.restockSpend = 0;
    state.serviceGuests = [];
    const chapter = getCatalogs().chapters?.find(ch => ch.chapterNumber === state.currentChapter);
    const due = (chapter?.beats || []).filter(b => b.triggerDay <= state.storyDay);
    const unfinished = due.some(b => {
        const orderId = b.featuredOrderId || b.featuredOrder?.id || null;
        return !(state.completedStoryBeats || []).includes(b.id)
            || (orderId && !(state.attemptedStoryOrders || []).includes(orderId));
    });
    if (unfinished || (chapter && state.storyDay === chapter.endDay && !(state.completedChapters || []).includes(chapter.chapterNumber))) {
        state.storyDayOffset = Number(state.storyDayOffset || 0) + 1;
    }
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
    _displayedPatiencePct = null;
    _patienceElapsedMs = 0;
    _patiencePaused = false;
    _patienceLastTickMs = performance.now();

    const drainMult = Number(_dayData?.patienceDrainMultiplier || 1.0);
    const durationMs = Math.max(20000, Number(seconds || 95) * 1000);

    document.getElementById('floor-patience-wrap')?.classList.remove('hidden');
    _syncPatienceUi();

    _patienceInterval = setInterval(() => {
        const now = performance.now();
        if (!_patiencePaused && !document.hidden && !CozyModal.isOpen() && !isGameGateBlocking()) {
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
    if (pct === _displayedPatiencePct) return;
    _displayedPatiencePct = pct;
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
            _challengeRun = null;
            _navigateTo('morning');
        },
        onExitToMenu: () => {
            stopPatience();
            _challengeRun = null;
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
        equippedExteriorSkins: state.equippedExteriorSkins || {},
        decorPositions: state.decorPositions,
        diningCapacity: 4,
        tipJarTier: Number((state.upgradeTiers || {}).golden_tip_jar || 0),
        customer: nextCustomer,
        owner: owner !== undefined ? owner : null,
        seatedDiners: _seatedDiners,
        rushQueue: _upcomingQueueCharacterIds(),
    });
}

function _refreshHud() {
    const state = getState();
    const totalOrders = (_dayData?.orders || []).length;
    const curOrderNum = Math.min(totalOrders, _orderIndex + 1);

    const clockText = _challengeRun ? `Rush ${curOrderNum}/${totalOrders}` : _clockLabel();
    _lastClockStr = clockText;
    _setText('kitchen-clock', clockText);
    _setText('floor-day-pill', _challengeRun
        ? `Daily Rush · ${curOrderNum}/${totalOrders}`
        : _dayData?.orderOnlyRetry
            ? `Order Replay · ${curOrderNum}/${totalOrders}`
            : `Day ${_dayData?.day || 1} · ${clockText}${_elapsed >= SHIFT_MS ? ' (Last Order)' : ''}`);
    syncPantryButtons(state);
    document.getElementById('btn-floor-close')?.classList.toggle('hidden', Boolean(_challengeRun) || _elapsed < SHIFT_MS || !['greeting','ordering'].includes(_phase));
    _setText('floor-weather-pill', _dayData?.weatherEvent?.title || 'Sunny');
    _syncRushBadgeUi();
    _setText('floor-coins', state.coins ?? 55);
    _setText('floor-gems', state.gems ?? 3);

    const feverPill = document.getElementById('floor-fever-pill');
    if (feverPill) {
        const streak = Number(state.currentPerfectStreak || 0);
        feverPill.classList.toggle('hidden', Boolean(_challengeRun) || !state.isComboFever);
        _setText('floor-fever-text', `Hot Streak x${streak}!`);
    }

    const delivBtn = document.getElementById('btn-floor-delivery');
    if (delivBtn) {
        delivBtn.classList.toggle(
            'hidden',
            Boolean(_challengeRun) || !_dayData?.pendingDeliveryOrder || _elapsed >= SHIFT_MS || ['cutscene', 'arriving', 'serving', 'closed'].includes(_phase)
        );
    }

    const questsBtn = document.getElementById('btn-floor-quests');
    if (questsBtn) {
        questsBtn.classList.toggle('hidden', Boolean(_challengeRun));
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
    const text = String(val ?? '');
    if (el && el.textContent !== text) el.textContent = text;
}

export function isFloorActive() {
    const screen = document.getElementById('screen-floor');
    return Boolean(screen && !screen.classList.contains('hidden')) && !isCutsceneActive();
}

export function triggerFloorShortcut(action) {
    if (!isFloorActive()) return false;
    if (action === 'manual') {
        document.getElementById('btn-floor-manual')?.click();
        return true;
    }
    if (action === 'what') {
        const btn = document.getElementById('btn-floor-what') || document.getElementById('btn-floor-ticket');
        if (btn) {
            btn.click();
            return true;
        }
        return false;
    }
    if (action === 'advance') {
        const greetBtn = document.getElementById('btn-greet-arrival');
        if (_phase === 'arriving' && greetBtn && !greetBtn.classList.contains('hidden')) {
            greetBtn.click();
            return true;
        }
        if (_phase === 'greeting') {
            document.getElementById('floor-dialogue-card')?.click();
            return true;
        }
        if (_phase === 'ordering') {
            document.getElementById('btn-floor-bake')?.click();
            return true;
        }
        if (_phase === 'reaction') {
            document.getElementById('btn-floor-next-guest')?.click();
            return true;
        }
    }
    return false;
}
