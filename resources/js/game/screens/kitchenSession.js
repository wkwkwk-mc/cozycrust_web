import { openPantry, pantryUse, syncPantryButtons } from '../pantry.js';
import { CozyApi } from '../api.js';
import { AUDIO_PATHS, CozyAudio } from '../audio.js';
import { escapeHtml, formatZoneLabel, personalizeText, Sprites } from '../assets.js';
import { getStageScale, isGameGateBlocking } from '../fullscreen.js';
import { applyOrderLocally, estimateCoverage, gradeOrderLocally, isPointInZone, resolveDoneness } from '../localGrader.js';
import { CoverageSampler, drawOvenHeatGauge, drawPizzaBoard, drawPizzaSurface } from '../pizzaCanvas.js';
import { renderRecipeBook } from '../ui/recipeBook.js';
import { CozyModal } from '../ui/modal.js';
import { CozyNotice } from '../ui/toast.js';
import { showPauseModal } from '../ui/gameModals.js';
import { openUserManual } from '../ui/userManual.js';
import { hideTutorialGuide, isTutorialGuideEnabled, pointTutorialAt } from '../ui/tutorialGuide.js';
import { catalogCharacter, catalogIngredient, catalogKitchenSkin, catalogSideItem, getCatalogs, getState, persistLocalProgress } from '../store.js';

const BASE_BAKE_SPEED = 0.095;
const MAX_TOPPINGS = 44;
const BOX_ANIM_MS = 240;
const TOPPING_STEP_SEC = 0.1;
const TOPPING_POP_MS = 160;
const STAFF_SPREAD_SEC = 0.28;
const AUTO_COAT_LAYER_SEC = 0.22;

let _navigateTo = null;

let _order = null;
let _isDelivery = false;
let _isRushHour = false;
let _isDailyChallenge = false;
let _packedSideId = null;
let _hearthTemp = 470;
let _cooledForCurrentPizza = false;
let _showHintDetails = false;
let _patienceRatioFn = null;
let _pausePatienceFn = null;
let _resumePatienceFn = null;
let _stopPatienceFn = null;

let _activePizzaIndex = 0;
let _completedByIndex = {};
let _parkedPizza = null;
let _baseSpend = 0;
let _toppingSpendUnits = 0;
let _tossedCount = 0;

let _stage = 'prep';
let _dough = 'classic';
let _sauce = 'tomato';
let _baseTool = 'sauce';
let _sauceStrokes = [];
let _cheeseStrokes = [];
let _sauceSampler = new CoverageSampler();
let _cheeseSampler = new CoverageSampler();
let _toppings = [];
let _selectedToppingId = 'pepperoni';
let _showZoneGuides = true;

let _bakeProgress = 0;
let _isBaking = false;
let _bakedAtLeastOnce = false;
let _burnGuardTriggered = false;
let _ovenSlideT = 0;
let _sweetSpotBurstPlayed = false;
let _lastOvenParticleMs = 0;
let _peelTapMoved = false;
let _secondaryBakeProgress = 0;
let _secondaryBaking = false;
let _secondaryBurnGuardTriggered = false;

let _sliceAngles = [];
let _activeCutStart = null;
let _activeCutEnd = null;
let _boxingAnim = false;
let _boxAnimStart = 0;
let _servingSubmitted = false;

let _canvas = null;
let _ctx = null;
let _bgCanvas = null;
let _bgCtx = null;
let _bgCssW = 800;
let _bgCssH = 450;
let _lastBgImg = null;
let _lastBgKey = '';
let _boardDirty = true;
let _pizzaDirty = true;
let _pizzaSurface = null;
let _lastBakeTint = -1;
let _kitchenActive = false;
let _logicalSize = 300;
let _pointerDown = false;
let _activePointerId = null;
let _peelDragStartY = 0;
let _peelDragOffsetY = 0;
let _lastSpreadSfxMs = 0;
let _lastSizzleMs = 0;

let _rafId = null;
let _idleOvenTimer = null;
let _lastFrameTs = 0;
let _paused = false;
let _particles = [];
let _ticketOpen = false;
let _topStripKey = '';
let _suppressStripClickUntil = 0;
let _autoToppingQueue = [];
let _autoToppingCooldown = 0;
let _baseSpreadQueue = [];
let _staffSweepHead = null;
let _lastPantryPromptMs = 0;
let _lastSaucePct = -1;
let _lastCheesePct = -1;
let _lastToolText = '';

export function initKitchen({ navigateTo }) {
    _navigateTo = navigateTo;

    document.querySelectorAll('.kitchen-stage-tab').forEach((btn) => {
        btn.addEventListener('click', () => {
            if (_boxingAnim || _servingSubmitted) return;
            CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
            const target = btn.dataset.kitchenStage;
            if (target === 'prep' && (_stage === 'prep' || _stage === 'toppings')) return;
            _setStage(target);
        });
    });

    document.getElementById('btn-kitchen-ticket')?.addEventListener('click', () => {
        CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
        _ticketOpen = !_ticketOpen;
        document.getElementById('kitchen-ticket-drawer')?.classList.toggle('hidden', !_ticketOpen);
    });
    document.getElementById('btn-kitchen-ticket-close')?.addEventListener('click', () => {
        _ticketOpen = false;
        document.getElementById('kitchen-ticket-drawer')?.classList.add('hidden');
    });

    document.getElementById('btn-kitchen-recipes')?.addEventListener('click', _openRecipeReferenceModal);
    document.getElementById('btn-kitchen-toss')?.addEventListener('click', _onTossPie);
    document.getElementById('btn-kitchen-manual')?.addEventListener('click', _openKitchenManual);
    document.getElementById('btn-kitchen-pause')?.addEventListener('click', _onPauseKitchen);
    document.getElementById('btn-kitchen-stoke')?.addEventListener('click', _stokeOven);

    window.addEventListener('cozy:tutorial-refresh', () => {
        if (_kitchenActive) _syncGuidedHint();
    });

    _initIngredientStripSwipe();

    const boardSpace = document.getElementById('kitchen-board-stage');
    if (boardSpace) new ResizeObserver(_resizeCanvas).observe(boardSpace);

    const screenRoot = document.getElementById('screen-kitchen');
    if (screenRoot) new ResizeObserver(_resizeBgCanvas).observe(screenRoot);

    window.addEventListener('cozy:stage-resize', () => {
        if (!_kitchenActive) return;
        _resizeBgCanvas();
        _resizeCanvas();
    });

    window.addEventListener('cozy:gate-change', ({ detail }) => {
        if (!_kitchenActive) return;
        if (!detail?.blocked) {
            _lastFrameTs = performance.now();
            _markDirty(false);
        }
    });
}

function _initIngredientStripSwipe() {
    const strip = document.getElementById('kitchen-top-strip');
    const leftBtn = document.getElementById('btn-kitchen-strip-left');
    const rightBtn = document.getElementById('btn-kitchen-strip-right');
    if (!strip) return;

    const scrollByStep = (dir) => {
        CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
        const step = Math.max(180, Math.round(strip.clientWidth * 0.65));
        strip.scrollBy({ left: dir * step, behavior: 'smooth' });
    };

    leftBtn?.addEventListener('click', () => scrollByStep(-1));
    rightBtn?.addEventListener('click', () => scrollByStep(1));
    strip.addEventListener('scroll', _syncStripArrows, { passive: true });
    new ResizeObserver(_syncStripArrows).observe(strip);

    // Mouse drag-to-swipe (touch swipe works natively via touch-action: pan-x)
    let dragging = false;
    let dragMoved = false;
    let dragStartX = 0;
    let dragStartScroll = 0;

    strip.addEventListener('pointerdown', (e) => {
        if (e.pointerType !== 'mouse' || e.button !== 0) return;
        dragging = true;
        dragMoved = false;
        dragStartX = e.clientX;
        dragStartScroll = strip.scrollLeft;
    });

    window.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        const dx = (e.clientX - dragStartX) / Math.max(0.25, getStageScale());
        if (!dragMoved && Math.abs(dx) > 6) {
            dragMoved = true;
            strip.classList.add('is-dragging');
        }
        if (dragMoved) {
            strip.scrollLeft = dragStartScroll - dx;
            _syncStripArrows();
        }
    });

    const stopDrag = () => {
        if (!dragging) return;
        if (dragMoved) {
            _suppressStripClickUntil = performance.now() + 90;
        }
        dragging = false;
        dragMoved = false;
        strip.classList.remove('is-dragging');
    };
    window.addEventListener('pointerup', stopDrag);
    window.addEventListener('pointercancel', stopDrag);

    strip.addEventListener('click', (e) => {
        if (performance.now() < _suppressStripClickUntil) {
            e.preventDefault();
            e.stopPropagation();
        }
    }, true);

    strip.addEventListener('wheel', (e) => {
        if (strip.scrollWidth <= strip.clientWidth + 1) return;
        if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
            e.preventDefault();
            strip.scrollLeft += e.deltaY;
            _syncStripArrows();
        }
    }, { passive: false });
}

function _syncStripArrows() {
    const strip = document.getElementById('kitchen-top-strip');
    const leftBtn = document.getElementById('btn-kitchen-strip-left');
    const rightBtn = document.getElementById('btn-kitchen-strip-right');
    if (!strip || !leftBtn || !rightBtn) return;

    const maxScroll = Math.max(0, strip.scrollWidth - strip.clientWidth);
    leftBtn.disabled = strip.scrollLeft <= 2;
    rightBtn.disabled = maxScroll <= 2 || strip.scrollLeft >= maxScroll - 2;
}

export function enterKitchen(ctx) {
    _order = ctx?.order || null;
    _isDelivery = Boolean(ctx?.isDelivery);
    _isRushHour = Boolean(ctx?.isRushHour);
    _isDailyChallenge = Boolean(ctx?.isDailyChallenge || _order?.isDailyChallenge);
    _packedSideId = null;
    _showHintDetails = Boolean(ctx?.showHintDetails);
    _patienceRatioFn = ctx?.patienceRatioFn || (() => 1.0);
    _pausePatienceFn = ctx?.pausePatienceFn || null;
    _resumePatienceFn = ctx?.resumePatienceFn || null;
    _stopPatienceFn = ctx?.stopPatienceFn || null;

    if (!_order) {
        _navigateTo('floor');
        return;
    }

    const state = getState();
    const unlocked = state.unlockedIngredients || ['pepperoni'];
    _selectedToppingId = unlocked[0] || 'pepperoni';

    _activePizzaIndex = 0;
    _completedByIndex = {};
    _parkedPizza = null;
    _baseSpend = 0;
    _toppingSpendUnits = 0;
    _tossedCount = 0;
    _secondaryBakeProgress = 0;
    _secondaryBaking = false;
    _secondaryBurnGuardTriggered = false;
    _boxingAnim = false;
    _servingSubmitted = false;
    _paused = false;
    _particles = [];
    _ticketOpen = false;
    _lastBgKey = '';
    _lastSaucePct = -1;
    _lastCheesePct = -1;
    _lastToolText = '';
    _boardDirty = true;
    document.getElementById('kitchen-ticket-drawer')?.classList.add('hidden');
    syncPantryButtons(state);

    _warmKitchenAssets();
    _resetActiveBoardFields();
    _stage = 'prep';

    _canvas = document.getElementById('kitchen-board-canvas');
    _ctx = _canvas?.getContext('2d') || null;
    _bgCanvas = document.getElementById('kitchen-bg-canvas');
    _bgCtx = _bgCanvas?.getContext('2d', { alpha: false }) || null;

    _resizeBgCanvas();
    _resizeCanvas();
    _bindCanvasPointerEvents();

    CozyAudio.playBgm(AUDIO_PATHS.bgmKitchen);
    CozyAudio.setAmbientScene?.('none', 0);
    _renderTicketDrawer();
    _renderDock();
    const strip = document.getElementById('kitchen-top-strip');
    if (strip) strip.scrollLeft = 0;
    _kitchenActive = true;
    _syncTopHud();
    _syncStageMeters();
    _syncGuidedHint();
    requestAnimationFrame(() => {
        _resizeCanvas();
        const s = document.getElementById('kitchen-top-strip');
        if (s) s.scrollLeft = 0;
        _syncStripArrows();
        _syncGuidedHint();
    });
    _startRaf();
}

export function exitKitchen() {
    hideTutorialGuide();
    CozyAudio.setAmbientScene?.('none', 0);
    _kitchenActive = false;
    _pizzaSurface = null;
    _autoToppingQueue = [];
    _autoToppingCooldown = 0;
    _baseSpreadQueue = [];
    _staffSweepHead = null;
    _stopRaf();
    _unbindCanvasPointerEvents();
}

function _markDirty(pizzaChanged = true) {
    _boardDirty = true;
    if (pizzaChanged) _pizzaDirty = true;
    if (_kitchenActive) _startRaf();
}

function _equippedKitchenSkinPath(slot, fallbackPath) {
    const equipped = getState().equippedKitchenSkins || {};
    const skinId = equipped[slot];
    const skin = skinId ? catalogKitchenSkin(skinId) : null;
    if (skin?.sceneAsset) {
        return skin.sceneAsset.startsWith('/') ? skin.sceneAsset : `/${skin.sceneAsset}`;
    }
    return fallbackPath;
}

function _warmKitchenAssets() {
    const state = getState();
    const skin = (state.equippedDecor || {}).ovenSkin || 'oven_brick';
    const prepBg = _equippedKitchenSkinPath('prepSkin', '/assets/images/kitchen/kitchen_bg_prep.webp');
    const sliceBg = _equippedKitchenSkinPath('sliceSkin', '/assets/images/kitchen/kitchen_bg_slice.webp');
    const batch = [
        prepBg,
        sliceBg,
        '/assets/images/kitchen/kitchen_bg_prep.webp',
        '/assets/images/kitchen/kitchen_bg_slice.webp',
        '/assets/images/kitchen/bins/bin_sauce_tomato.webp',
        '/assets/images/kitchen/bins/bin_sauce_pesto.webp',
        '/assets/images/kitchen/bins/bin_sauce_garlic.webp',
        '/assets/images/kitchen/bins/bin_dough_classic.webp',
        '/assets/images/kitchen/bins/bin_dough_wheat.webp',
        '/assets/images/kitchen/bins/bin_cheese.webp',
        `/assets/images/kitchen/kitchen_bg_oven_${skin}_f0.webp`,
        `/assets/images/kitchen/kitchen_bg_oven_${skin}_f1.webp`,
        `/assets/images/kitchen/kitchen_bg_oven_${skin}_f2.webp`,
        `/assets/images/kitchen/kitchen_bg_oven_${skin}_f3.webp`,
    ];
    for (const ingId of state.unlockedIngredients || []) {
        batch.push(`/assets/images/ingredients/${ingId}.webp`);
        batch.push(`/assets/images/kitchen/bins/bin_${ingId}.webp`);
    }
    for (const side of getCatalogs().sideItems || []) {
        if (side.iconAsset) {
            batch.push(side.iconAsset.startsWith('/') ? side.iconAsset : `/${side.iconAsset}`);
        }
    }
    const pending = batch.filter((p) => !Sprites.isReady(p));
    if (pending.length > 0) {
        Sprites.preloadBatch(pending, () => {
            _lastBgKey = '';
            _markDirty();
        }, 8).catch(() => {});
    }
}

function _perks() {
    return getState().perks || {};
}

function _activeSpec() {
    const pizzas = _order?.pizzas || [];
    return pizzas[Math.min(_activePizzaIndex, Math.max(0, pizzas.length - 1))] || {
        dough: 'classic',
        sauce: 'tomato',
        wantCheese: true,
        toppings: [],
        bakePreference: 'regular',
        targetSlices: 6,
        recipeName: 'House Pizza',
    };
}

function _brushRadius() {
    return Number(_perks().ladleBrushRadius || 0.23);
}

function _sauceCovRadius() {
    return _brushRadius() * 0.86;
}

function _cheeseCovRadius() {
    return _brushRadius() * 0.74;
}

function _hearthSpeedMultiplier() {
    if (_hearthTemp >= 485) return 1.22;
    if (_hearthTemp >= 420) return 1.08;
    return 0.96;
}

function _hearthSweetSpotBonus() {
    return _hearthTemp >= 485 ? 0.04 : 0;
}

function _effectiveSweetSpotBonus() {
    return Number(_perks().ovenSweetSpotBonus || 0) + _hearthSweetSpotBonus();
}

function _specHasSplitSauce(spec = _activeSpec()) {
    return Boolean(spec.sauceLeft && spec.sauceRight && spec.sauceLeft !== spec.sauceRight);
}

function _specCheeseZone(spec = _activeSpec()) {
    if (spec.cheeseZone) return spec.cheeseZone;
    return spec.wantCheese === false ? 'none' : 'full';
}

function _sauceCoverage() {
    const spec = _activeSpec();
    if (_specHasSplitSauce(spec)) {
        const leftCov = spec.sauceLeft === 'none'
            ? 1
            : estimateCoverage(_sauceStrokes, _sauceCovRadius(), 'leftHalf', spec.sauceLeft);
        const rightCov = spec.sauceRight === 'none'
            ? 1
            : estimateCoverage(_sauceStrokes, _sauceCovRadius(), 'rightHalf', spec.sauceRight);
        return (leftCov + rightCov) * 0.5;
    }
    return _sauce === 'none' ? 0 : _sauceSampler.fraction;
}

function _cheeseCoverage() {
    const cz = _specCheeseZone();
    if (cz === 'leftHalf' || cz === 'rightHalf') {
        return estimateCoverage(_cheeseStrokes, _cheeseCovRadius(), cz);
    }
    return _cheeseSampler.fraction;
}

function _currentSliceCount() {
    return _sliceAngles.length === 0 ? 1 : _sliceAngles.length * 2;
}

function _ingredientSpend() {
    const side = _packedSideId ? catalogSideItem(_packedSideId) : null;
    const sideCost = Number(side?.pantryCost || 0);
    return _baseSpend + Math.ceil(_toppingSpendUnits / 6) + sideCost;
}

function _inTargetSweetSpot(progress = _bakeProgress, spec = _activeSpec()) {
    const doneness = resolveDoneness(progress, _effectiveSweetSpotBonus());
    return spec.bakePreference === 'wellDone' ? doneness === 'wellDone' : doneness === 'golden';
}

function _buildSpecSauceLayers(duration) {
    const spec = _activeSpec();
    if (_specHasSplitSauce(spec)) {
        const layers = [];
        if (spec.sauceLeft && spec.sauceLeft !== 'none') {
            layers.push({ tool: 'sauce', zone: 'leftHalf', sauce: spec.sauceLeft, duration: duration * 0.65 });
        }
        if (spec.sauceRight && spec.sauceRight !== 'none') {
            layers.push({
                tool: 'sauce',
                zone: 'rightHalf',
                sauce: spec.sauceRight,
                duration: duration * 0.65,
                append: layers.length > 0,
            });
        }
        return layers;
    }
    if (_sauce === 'none') return [];
    return [{ tool: 'sauce', zone: 'full', sauce: _sauce, duration }];
}

function _buildSpecCheeseLayers(duration) {
    const cz = _specCheeseZone();
    const targetZone = (cz === 'leftHalf' || cz === 'rightHalf') ? cz : 'full';
    return [{ tool: 'cheese', zone: targetZone, duration }];
}

function _resetActiveBoardFields() {
    _dough = 'classic';
    _sauce = 'tomato';
    _baseTool = 'sauce';
    _sauceStrokes = [];
    _cheeseStrokes = [];
    _sauceSampler.clear();
    _cheeseSampler.clear();
    _toppings = [];
    _autoToppingQueue = [];
    _autoToppingCooldown = 0;
    _baseSpreadQueue = [];
    _staffSweepHead = null;
    _bakedAtLeastOnce = false;
    _cooledForCurrentPizza = false;
    _bakeProgress = 0;
    _isBaking = false;
    _burnGuardTriggered = false;
    _ovenSlideT = 0;
    _sweetSpotBurstPlayed = false;
    _lastOvenParticleMs = 0;
    _sliceAngles = [];
    _activeCutStart = null;
    _activeCutEnd = null;
    _peelDragOffsetY = 0;
    _markDirty();

    if (_perks().autoCoatBaseOnStart) {
        const spec = _activeSpec();
        _dough = spec.dough || 'classic';
        _sauce = spec.sauceLeft || spec.sauce || 'tomato';
        const layers = [];
        if (_specHasSplitSauce(spec)) {
            layers.push(..._buildSpecSauceLayers(AUTO_COAT_LAYER_SEC));
        } else if (_sauce !== 'none') {
            layers.push({ tool: 'sauce', zone: 'full', sauce: _sauce, duration: AUTO_COAT_LAYER_SEC });
        }
        const cz = _specCheeseZone(spec);
        if (cz !== 'none') {
            layers.push({ tool: 'cheese', zone: cz, duration: AUTO_COAT_LAYER_SEC });
        }
        if (layers.length > 0) {
            _startBaseSpreadAnimation(layers, { silent: true });
        }
    }
}

function _ensurePantryForAction({ addingBase = false, extraToppingUnits = 0, silent = false } = {}) {
    if (_isDailyChallenge) return true;
    const state = getState();
    const available = Math.max(0, Number(state.pantryUnits ?? 100));
    const hasBase = addingBase || _sauceStrokes.length > 0 || _cheeseStrokes.length > 0 || _toppings.length > 0;
    const projectedSpend = _baseSpend + (hasBase ? 4 : 0) + Math.ceil((_toppingSpendUnits + extraToppingUnits) / 6);
    const needed = projectedSpend > 0 ? pantryUse(projectedSpend, _perks().ingredientCostMultiplier) : 0;

    if (available > 0 && needed <= available) {
        return true;
    }

    _cancelBaseSpreadAnimation();
    _autoToppingQueue = [];
    _autoToppingCooldown = 0;
    syncPantryButtons(state);

    if (silent) return false;

    const now = performance.now();
    if (now - _lastPantryPromptMs > 900 && !CozyModal.isOpen()) {
        _lastPantryPromptMs = now;
        CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
        CozyNotice.show(
            'Pantry Out of Stock!',
            'Restock your pantry shelves before adding sauce, cheese, or toppings.',
            'warning'
        );
        const wasPaused = _paused;
        _paused = true;
        _pausePatienceFn?.();
        openPantry(Math.max(4, needed), {
            onClose: () => {
                _paused = wasPaused;
                _resumePatienceFn?.();
                syncPantryButtons(getState());
                _markDirty(false);
            },
        });
    }
    return false;
}

function _startBaseSpreadAnimation(layers, { silent = false } = {}) {
    if (!Array.isArray(layers) || layers.length === 0) return;
    if (!_ensurePantryForAction({ addingBase: true, silent })) return;
    const tools = new Set(layers.map((l) => l.tool));
    _baseSpreadQueue = _baseSpreadQueue.filter((item) => !tools.has(item.tool));

    let clearedSauce = false;
    let clearedCheese = false;

    for (const layer of layers) {
        const zone = layer.zone || 'full';
        if (layer.tool === 'sauce') {
            const sauceId = layer.sauce || _sauce;
            if (sauceId === 'none') continue;
            if (!layer.append && !clearedSauce) {
                _sauceStrokes = [];
                _sauceSampler.clear();
                clearedSauce = true;
            }
            _baseSpreadQueue.push({
                tool: 'sauce',
                sauce: sauceId,
                points: _generateEvenCoatPoints(zone, sauceId),
                index: 0,
                elapsed: 0,
                duration: Math.max(0.12, Number(layer.duration || STAFF_SPREAD_SEC)),
                sfxPlayed: false,
            });
        } else {
            if (!layer.append && !clearedCheese) {
                _cheeseStrokes = [];
                _cheeseSampler.clear();
                clearedCheese = true;
            }
            _baseSpreadQueue.push({
                tool: 'cheese',
                points: _generateEvenCoatPoints(zone),
                index: 0,
                elapsed: 0,
                duration: Math.max(0.12, Number(layer.duration || STAFF_SPREAD_SEC)),
                sfxPlayed: false,
            });
        }
    }

    _markDirty(true);
    _syncStageMeters();
    _syncGuidedHint();
    _startRaf();
}

function _cancelBaseSpreadAnimation(tool = null) {
    if (tool) {
        _baseSpreadQueue = _baseSpreadQueue.filter((item) => item.tool !== tool);
        if (_staffSweepHead?.tool === tool) _staffSweepHead = null;
    } else {
        _baseSpreadQueue = [];
        _staffSweepHead = null;
    }
}

function _flushBaseSpreadQueue() {
    if (_baseSpreadQueue.length === 0) return;
    while (_baseSpreadQueue.length > 0) {
        const job = _baseSpreadQueue.shift();
        for (let i = job.index; i < job.points.length; i++) {
            const pt = job.points[i];
            if (job.tool === 'sauce') {
                _sauceStrokes.push(pt);
                _sauceSampler.add(pt, _sauceCovRadius());
            } else {
                _cheeseStrokes.push(pt);
                _cheeseSampler.add(pt, _cheeseCovRadius());
            }
        }
    }
    _staffSweepHead = null;
    _markDirty(true);
    _syncStageMeters();
    _syncGuidedHint();
}

function _flushAutoToppingQueue() {
    if (_autoToppingQueue.length === 0) return;
    const now = performance.now();
    while (_autoToppingQueue.length > 0) {
        const next = _autoToppingQueue.shift();
        _commitPlacedTopping(next, now, false);
    }
    _autoToppingCooldown = 0;
    _markDirty(true);
    _renderToppingsChecklist();
    _syncGuidedHint();
}

function _hasAnimatingToppings(now) {
    for (let i = _toppings.length - 1; i >= 0; i--) {
        const spawnAt = _toppings[i].spawnAt;
        if (spawnAt && now - spawnAt < TOPPING_POP_MS) return true;
    }
    return false;
}

function _generateEvenCoatPoints(zone = 'full', sauceId = null) {
    const raw = [];
    if (zone === 'leftHalf' || zone === 'rightHalf') {
        const sign = zone === 'leftHalf' ? -1 : 1;
        const xSteps = [0.08, 0.24, 0.42, 0.60, 0.74];
        const ySteps = [-0.66, -0.44, -0.22, 0, 0.22, 0.44, 0.66];
        for (const x of xSteps) {
            for (const y of ySteps) {
                const dx = sign * x;
                if (Math.hypot(dx, y) <= 0.78) {
                    raw.push({ dx, dy: y });
                }
            }
        }
    } else {
        raw.push({ dx: 0, dy: 0 });
        const rings = [
            [0.27, 7, 0.0],
            [0.53, 13, 0.24],
            [0.73, 18, 0.11],
        ];
        for (const [r, count, phase] of rings) {
            for (let i = 0; i < count; i++) {
                const a = i * ((2 * Math.PI) / count) + phase;
                raw.push({ dx: Math.cos(a) * r, dy: Math.sin(a) * r });
            }
        }
    }
    return raw
        .filter((pt) => zone === 'full' || isPointInZone(pt.dx, pt.dy, zone))
        .map((pt) => (sauceId ? { ...pt, sauce: sauceId } : pt));
}

function _nextUnstartedPizzaIndex() {
    const count = (_order?.pizzas || []).length;
    for (let i = 0; i < count; i++) {
        if (i === _activePizzaIndex) continue;
        if (_completedByIndex[i]) continue;
        if (_parkedPizza?.pizzaIndex === i) continue;
        return i;
    }
    return null;
}

function _canUseDoubleOven() {
    return Boolean(_perks().hasDoubleOven)
        && (_order?.pizzas || []).length >= 2
        && (_parkedPizza !== null || _nextUnstartedPizzaIndex() !== null);
}

function _toggleDoubleOvenDeck() {
    if (!_canUseDoubleOven() || _boxingAnim || _servingSubmitted) return;

    _flushBaseSpreadQueue();
    _flushAutoToppingQueue();

    const currentSnapshot = {
        pizzaIndex: _activePizzaIndex,
        dough: _dough,
        sauce: _sauce,
        sauceStrokes: _sauceStrokes.map((p) => ({ ...p })),
        cheeseStrokes: _cheeseStrokes.map((p) => ({ ...p })),
        toppings: _toppings.map((t) => ({ ...t })),
        sliceAngles: [..._sliceAngles],
        bakedAtLeastOnce: _bakedAtLeastOnce,
    };

    if (!_parkedPizza) {
        const nextIdx = _nextUnstartedPizzaIndex();
        if (nextIdx === null) return;
        _secondaryBakeProgress = _bakeProgress;
        _secondaryBaking = _isBaking;
        _secondaryBurnGuardTriggered = _burnGuardTriggered;
        _parkedPizza = currentSnapshot;
        _activePizzaIndex = nextIdx;
        _resetActiveBoardFields();
        _stage = 'prep';
    } else {
        const incoming = _parkedPizza;
        const incProg = _secondaryBakeProgress;
        const incBaking = _secondaryBaking;
        const incGuard = _secondaryBurnGuardTriggered;

        _secondaryBakeProgress = _bakeProgress;
        _secondaryBaking = _isBaking;
        _secondaryBurnGuardTriggered = _burnGuardTriggered;
        _parkedPizza = currentSnapshot;

        _activePizzaIndex = incoming.pizzaIndex;
        _dough = incoming.dough;
        _sauce = incoming.sauce;
        _baseTool = 'sauce';
        _sauceStrokes = incoming.sauceStrokes;
        _cheeseStrokes = incoming.cheeseStrokes;
        _sauceSampler.clear();
        _sauceStrokes.forEach((p) => _sauceSampler.add(p, _sauceCovRadius()));
        _cheeseSampler.clear();
        _cheeseStrokes.forEach((p) => _cheeseSampler.add(p, _cheeseCovRadius()));
        _toppings = incoming.toppings;
        _sliceAngles = incoming.sliceAngles;
        _bakedAtLeastOnce = incoming.bakedAtLeastOnce;
        _bakeProgress = incProg;
        _isBaking = incBaking;
        _burnGuardTriggered = incGuard;
        _ovenSlideT = incBaking ? 1 : 0;
        _sweetSpotBurstPlayed = _inTargetSweetSpot(incProg, _activeSpec());
        _stage = 'oven';
    }

    _lastBgKey = '';
    _markDirty();
    CozyAudio.playSfx(AUDIO_PATHS.sfxOvenDoor);
    _renderTicketDrawer();
    _renderDock();
    _syncTopHud();
    _syncStageMeters();
}

function _stokeOven() {
    if (_stage !== 'oven' || _paused || _boxingAnim || _servingSubmitted) return;
    _hearthTemp = 540;
    CozyAudio.playSfx(AUDIO_PATHS.sfxOvenDoor, 0.82);
    CozyAudio.pulseOvenCrackle?.();
    CozyAudio.haptic(true);
    const cx = _logicalSize / 2;
    const cy = _logicalSize * 0.42;
    _emitBurst(cx, cy, '#FF9E44', 14);
    _emitBurst(cx, cy - 12, '#FFE082', 8);
    _syncOvenPanelLive();
    _markDirty(false);
}

function _setStage(next) {
    if (_stage === next) return;
    if (next === 'oven' || next === 'sliceAndBox') {
        _flushBaseSpreadQueue();
        _flushAutoToppingQueue();
    }
    if (_isBaking && next !== 'oven') {
        _stopBake();
    }
    if (next === 'sliceAndBox' && _bakedAtLeastOnce && !_cooledForCurrentPizza) {
        _cooledForCurrentPizza = true;
        _hearthTemp = Math.max(360, _hearthTemp - 32);
    }
    _stage = next;
    _peelDragOffsetY = 0;
    if (next === 'oven') {
        _ovenSlideT = _isBaking ? 1 : 0;
        CozyAudio.setAmbientScene?.('oven', _isBaking ? 1.0 : 0.45);
    } else {
        _ovenSlideT = 0;
        CozyAudio.setAmbientScene?.('none', 0);
    }

    if (next === 'sliceAndBox' && _perks().automaticCutting && _sliceAngles.length === 0) {
        const cuts = Math.max(1, Math.floor((_activeSpec().targetSlices || 6) / 2));
        for (let i = 0; i < cuts; i++) {
            _sliceAngles.push((i * Math.PI) / cuts);
        }
        _playCutSfx();
    }

    _lastBgKey = '';
    _markDirty();
    _renderDock();
    _syncTopHud();
    _syncStageMeters();
    _syncGuidedHint();
    requestAnimationFrame(() => {
        _resizeCanvas();
        _syncStripArrows();
    });
}

function _startBake() {
    _bakedAtLeastOnce = true;
    _isBaking = true;
    _markDirty();
    CozyAudio.playSfx(AUDIO_PATHS.sfxOvenDoor);
    CozyAudio.setAmbientScene?.('oven', 1.0);
    _renderDock();
    _syncStageMeters();
    _syncGuidedHint();
}

function _stopBake() {
    if (!_isBaking) return;
    _isBaking = false;
    _markDirty();
    CozyAudio.playSfx(AUDIO_PATHS.sfxOvenDoor);
    CozyAudio.setAmbientScene?.('oven', _stage === 'oven' ? 0.45 : 0);
    _renderDock();
    _syncStageMeters();
    _syncGuidedHint();
}

function _startRaf() {
    if (_rafId) return;
    clearTimeout(_idleOvenTimer);
    _lastFrameTs = performance.now();
    const tick = (now) => {
        if (!_rafId) return;
        try {
            const dt = Math.min(0.05, Math.max(0.001, (now - _lastFrameTs) / 1000));
            _lastFrameTs = now;
            if (!_paused && !CozyModal.isOpen() && !isGameGateBlocking()) _update(dt, now);
            _drawBackground(now);
            if (_boardDirty || _boxingAnim) {
                _draw(now);
                _boardDirty = false;
            }
        } catch (err) {
            console.error('[CozyCrust kitchen frame error]', err);
        }
        const animatingToppings = _hasAnimatingToppings(now);
        const targetSlide = _stage === 'oven' && _isBaking ? 1 : 0;
        const ovenSliding = _stage === 'oven' && Math.abs(_ovenSlideT - targetSlide) > 0.004;
        const moving = _isBaking
            || ovenSliding
            || _secondaryBaking
            || _boxingAnim
            || _particles.length > 0
            || _baseSpreadQueue.length > 0
            || _autoToppingQueue.length > 0
            || animatingToppings;
        _rafId = moving && !_paused ? requestAnimationFrame(tick) : null;
        if (!_rafId && !_paused && _stage === 'oven') {
            _idleOvenTimer = setTimeout(_startRaf, 270 - (now % 270));
        }
    };
    _rafId = requestAnimationFrame(tick);
}

function _stopRaf() {
    clearTimeout(_idleOvenTimer);
    if (_rafId) {
        cancelAnimationFrame(_rafId);
        _rafId = null;
    }
}

function _update(dt, now) {
    const perks = _perks();
    const speed = BASE_BAKE_SPEED * Number(perks.ovenSpeedMultiplier || 1.0) * _hearthSpeedMultiplier();

    const targetSlide = _stage === 'oven' && _isBaking ? 1 : 0;
    if (Math.abs(_ovenSlideT - targetSlide) > 0.002) {
        const step = dt * 4.4;
        _ovenSlideT = _ovenSlideT < targetSlide
            ? Math.min(targetSlide, _ovenSlideT + step)
            : Math.max(targetSlide, _ovenSlideT - step);
        _boardDirty = true;
    }

    if (_isBaking && !_boxingAnim) {
        _bakeProgress = Math.min(1.06, _bakeProgress + speed * dt);
        _boardDirty = true;

        const inSweet = _inTargetSweetSpot(_bakeProgress, _activeSpec());
        if (inSweet && !_sweetSpotBurstPlayed) {
            _sweetSpotBurstPlayed = true;
            CozyAudio.playSfx(AUDIO_PATHS.sfxOvenDing, 0.72);
            _emitBurst(_logicalSize / 2, _logicalSize * 0.44, '#FFE58F', 12);
            _syncGuidedHint();
        }

        if (_stage === 'oven' && now - _lastOvenParticleMs > 130) {
            _lastOvenParticleMs = now;
            const cx = _logicalSize / 2;
            const cy = _logicalSize * 0.46;
            const spread = _logicalSize * 0.24;
            _particles.push({
                x: cx + (Math.random() - 0.5) * spread * 1.5,
                y: cy - _logicalSize * 0.14 + (Math.random() - 0.5) * 18,
                vx: (Math.random() - 0.5) * 26,
                vy: -(42 + Math.random() * 44),
                radius: 2 + Math.random() * 2.2,
                color: Math.random() < 0.5 ? '#FFCA57' : '#FF7B3B',
                life: 0.65,
                maxLife: 0.65,
            });
            if (_bakeProgress > 0.34) {
                const isSmoking = _bakeProgress > 0.90;
                _particles.push({
                    x: cx + (Math.random() - 0.5) * spread,
                    y: cy + (Math.random() - 0.5) * 22,
                    vx: (Math.random() - 0.5) * 14,
                    vy: -(24 + Math.random() * 26),
                    radius: isSmoking ? 6.5 + Math.random() * 4.5 : 4.5 + Math.random() * 3.5,
                    color: isSmoking ? '#524441' : '#FFF8EC',
                    life: isSmoking ? 0.85 : 0.75,
                    maxLife: isSmoking ? 0.85 : 0.75,
                });
            }
        }

        if (perks.ovenBurnGuard && !_burnGuardTriggered && inSweet) {
            _burnGuardTriggered = true;
            _isBaking = false;
            _markDirty(false);
            CozyAudio.playSfx(AUDIO_PATHS.sfxOvenDing);
            CozyNotice.show('Oven Guard!', 'Gino paused the oven right on target.', 'success');
            _renderDock();
        } else if (now - _lastSizzleMs > 950) {
            _lastSizzleMs = now;
            CozyAudio.playSfx(AUDIO_PATHS.sfxOvenSizzle, 0.35);
        }

        if (_stage === 'oven') {
            _syncOvenPanelLive();
        }
    }

    if (_parkedPizza && _secondaryBaking) {
        _secondaryBakeProgress = Math.min(1.06, _secondaryBakeProgress + speed * dt);
        const parkedSpec = (_order?.pizzas || [])[_parkedPizza.pizzaIndex] || _activeSpec();
        if (perks.ovenBurnGuard && !_secondaryBurnGuardTriggered && _inTargetSweetSpot(_secondaryBakeProgress, parkedSpec)) {
            _secondaryBurnGuardTriggered = true;
            _secondaryBaking = false;
            CozyAudio.playSfx(AUDIO_PATHS.sfxOvenDing);
        }
        const deckEl = document.getElementById('kitchen-deck2-label');
        if (deckEl) {
            deckEl.textContent = `Rack 2: P${_parkedPizza.pizzaIndex + 1} (${Math.round(_secondaryBakeProgress * 100)}%)`;
        }
    }

    if (_baseSpreadQueue.length > 0 && !_boxingAnim) {
        const job = _baseSpreadQueue[0];
        if (!job.sfxPlayed) {
            job.sfxPlayed = true;
            CozyAudio.playSfx(
                job.tool === 'sauce' ? AUDIO_PATHS.sfxSauceSpread : AUDIO_PATHS.sfxCheeseSprinkle,
                0.82
            );
        }
        job.elapsed += dt;
        const targetIdx = Math.min(
            job.points.length,
            Math.max(job.index + 1, Math.ceil((job.elapsed / job.duration) * job.points.length))
        );
        let lastPt = null;
        while (job.index < targetIdx) {
            const pt = job.points[job.index++];
            lastPt = pt;
            if (job.tool === 'sauce') {
                _sauceStrokes.push(pt);
                _sauceSampler.add(pt, _sauceCovRadius());
            } else {
                _cheeseStrokes.push(pt);
                _cheeseSampler.add(pt, _cheeseCovRadius());
            }
            if (job.index % 5 === 0) {
                const cx = _logicalSize / 2;
                const cy = _logicalSize / 2;
                const radius = _logicalSize * 0.43;
                _emitBurst(
                    cx + pt.dx * radius,
                    cy + pt.dy * radius,
                    job.tool === 'cheese' ? '#FFF6C9' : '#FFD8C9',
                    2
                );
            }
        }
        if (lastPt) {
            _staffSweepHead = { tool: job.tool, dx: lastPt.dx, dy: lastPt.dy };
        }
        _boardDirty = true;
        _pizzaDirty = true;
        _syncStageMeters();
        _syncGuidedHint();
        if (job.index >= job.points.length) {
            _baseSpreadQueue.shift();
            if (_baseSpreadQueue.length === 0) {
                _staffSweepHead = null;
            }
        }
    }

    if (_autoToppingQueue.length > 0 && !_boxingAnim) {
        _autoToppingCooldown -= dt;
        while (_autoToppingQueue.length > 0 && _autoToppingCooldown <= 0) {
            const next = _autoToppingQueue.shift();
            _commitPlacedTopping(next, now, true);
            _autoToppingCooldown += TOPPING_STEP_SEC;
        }
    }

    if (_hasAnimatingToppings(now)) {
        _boardDirty = true;
        _pizzaDirty = true;
    }

    if (_particles.length > 0) {
        _boardDirty = true;
        for (let i = _particles.length - 1; i >= 0; i--) {
            const p = _particles[i];
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.life -= dt;
            if (p.life <= 0) _particles.splice(i, 1);
        }
    }
}

function _drawBackground(now) {
    if (!_bgCanvas || !_bgCtx) return;

    let path;
    let fallback;
    let frameKey;

    if (_stage === 'prep' || _stage === 'toppings') {
        fallback = '/assets/images/kitchen/kitchen_bg_prep.webp';
        path = _equippedKitchenSkinPath('prepSkin', fallback);
        frameKey = `prep|${path}|${_bgCssW}|${_bgCssH}`;
    } else if (_stage === 'sliceAndBox') {
        fallback = '/assets/images/kitchen/kitchen_bg_slice.webp';
        path = _equippedKitchenSkinPath('sliceSkin', fallback);
        frameKey = `slice|${path}|${_bgCssW}|${_bgCssH}`;
    } else {
        const skin = (getState().equippedDecor || {}).ovenSkin || 'oven_brick';
        const stepMs = _isBaking ? 145 : 270;
        const frameIdx = Math.floor(now / stepMs) % 4;
        const f0 = `/assets/images/kitchen/kitchen_bg_oven_${skin}_f0.webp`;
        const desired = `/assets/images/kitchen/kitchen_bg_oven_${skin}_f${frameIdx}.webp`;
        fallback = f0;
        path = Sprites.isReady(desired) ? desired : f0;
        frameKey = `oven|${skin}|${path}|${_bgCssW}|${_bgCssH}`;
    }

    if (frameKey === _lastBgKey && _lastBgImg) return;

    let img = Sprites.getWithFallback(path, fallback);
    if (img) {
        _lastBgImg = img;
        _lastBgKey = frameKey;
    } else {
        img = _lastBgImg;
    }
    if (!img) return;

    const cw = _bgCssW;
    const ch = _bgCssH;
    const iw = img.naturalWidth || 1280;
    const ih = img.naturalHeight || 720;
    const scale = Math.max(cw / iw, ch / ih);
    const dw = iw * scale;
    const dh = ih * scale;
    const dx = (cw - dw) * 0.5;
    const dy = _stage === 'oven' ? (ch - dh) * 0.58 : (ch - dh) * 0.5;

    _bgCtx.drawImage(img, dx, dy, dw, dh);
}

function _draw(now) {
    if (!_canvas || !_ctx) return;

    const perks = _perks();
    const state = getState();
    const size = _logicalSize;
    _ctx.clearRect(0, 0, size, size);

    let scaleX = 1;
    let scaleY = 1;
    let offsetY = 0;
    let lidCloseProgress = 0;
    let stampPop = 0;

    if (_stage === 'oven') {
        const slideEase = _easeInOut(_ovenSlideT);
        scaleX = 0.84 - 0.14 * slideEase;
        scaleY = 0.80 - 0.20 * slideEase;
        offsetY = size * (0.12 - 0.15 * slideEase) + _peelDragOffsetY;
    }

    if (_boxingAnim) {
        const packT = Math.min(1, Math.max(0, (now - _boxAnimStart) / BOX_ANIM_MS));
        const pizzaDropT = _easeInOut(Math.min(1, Math.max(0, packT / 0.28)));
        lidCloseProgress = _easeInOut(Math.min(1, Math.max(0, (packT - 0.18) / 0.48)));
        stampPop = Math.min(1, Math.max(0, (packT - 0.55) / 0.30));
        const slideOutT = Math.min(1, Math.max(0, (packT - 0.78) / 0.22));

        const s = 0.88 - 0.12 * pizzaDropT;
        scaleX = s;
        scaleY = s;
        offsetY = -size * 0.42 * slideOutT * slideOutT;
    }

    const boxId = (state.equippedDecor || {}).pizzaBox || 'box_kraft';

    const board = {
        dough: _dough,
        sauce: _sauce,
        sauceStrokes: _sauceStrokes,
        cheeseStrokes: _cheeseStrokes,
        brushRadiusNorm: _brushRadius(),
        toppings: _toppings,
        bakeProgress: _bakeProgress,
        drawSlices: _stage === 'sliceAndBox',
        showSliceGuides: Boolean(perks.showSliceGuides) && !_boxingAnim,
        targetSliceGuideCount: Number(_activeSpec().targetSlices || 6),
        sliceAngles: _sliceAngles,
        activeCutStart: _activeCutStart,
        activeCutEnd: _activeCutEnd,
        boxMode: _stage === 'sliceAndBox' && _boxingAnim,
        boxId,
        lidCloseProgress,
        stampPop,
        ovenMode: _stage === 'oven',
        ovenSlideT: _ovenSlideT,
        isBaking: _isBaking,
        showBoardMat: false,
        showZoneGuides: (_stage === 'toppings' && _showZoneGuides)
            || (_stage === 'prep' && (_specHasSplitSauce() || _specCheeseZone() === 'leftHalf' || _specCheeseZone() === 'rightHalf')),
        particles: _particles,
        staffSweepHead: _staffSweepHead,
        now,
        scaleX,
        scaleY,
        offsetY,
    };
    const bakeTint = Math.round(_bakeProgress * 100);
    _pizzaSurface ??= document.createElement('canvas');
    if (_pizzaDirty || _lastBakeTint !== bakeTint || _pizzaSurface.width !== _canvas.width) {
        if (_pizzaSurface.width !== _canvas.width || _pizzaSurface.height !== _canvas.height) {
            _pizzaSurface.width = _canvas.width;
            _pizzaSurface.height = _canvas.height;
        }
        const surface = _pizzaSurface.getContext('2d');
        const scale = _pizzaSurface.width / size;
        surface.setTransform(scale, 0, 0, scale, 0, 0);
        surface.clearRect(0, 0, size, size);
        drawPizzaSurface(surface, size, board);
        _lastBakeTint = bakeTint;
        _pizzaDirty = false;
    }
    board.pizzaSurface = _pizzaSurface;
    drawPizzaBoard(_ctx, size, board);

    if (_stage === 'oven') {
        const heatCanvas = document.getElementById('kitchen-heat-gauge-canvas');
        if (heatCanvas) {
            drawOvenHeatGauge(
                heatCanvas,
                _bakeProgress,
                _activeSpec().bakePreference || 'regular',
                Boolean(perks.ovenBurnGuard),
                _effectiveSweetSpotBonus()
            );
        }
    }
}

function _resizeBgCanvas() {
    if (!_bgCanvas || !_bgCtx) return;
    const parent = _bgCanvas.parentElement;
    if (!parent?.clientWidth || !parent.clientHeight) return;
    _bgCssW = parent.clientWidth;
    _bgCssH = parent.clientHeight;
    const stageScale = getStageScale();
    const dpr = Math.min(2.5, Math.max(1, (window.devicePixelRatio || 1) * stageScale), Math.sqrt(3686400 / (_bgCssW * _bgCssH)));
    const width = Math.round(_bgCssW * dpr);
    const height = Math.round(_bgCssH * dpr);
    if (_bgCanvas.width !== width || _bgCanvas.height !== height) {
        _bgCanvas.width = width;
        _bgCanvas.height = height;
    }
    _bgCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    _lastBgKey = '';
    _drawBackground(performance.now());
}

function _resizeCanvas() {
    if (!_canvas || !_ctx) return;
    const parent = _canvas.parentElement;
    if (!parent?.clientWidth || !parent.clientHeight || parent.clientHeight < 60) {
        if (_kitchenActive) {
            requestAnimationFrame(_resizeCanvas);
        }
        return;
    }
    const size = Math.max(120, Math.min(parent.clientWidth, parent.clientHeight) - 8);
    const stageScale = getStageScale();
    const dpr = Math.min(2.5, Math.max(1, (window.devicePixelRatio || 1) * stageScale));

    _logicalSize = size;
    _canvas.style.width = `${size}px`;
    _canvas.style.height = `${size}px`;
    const pixels = Math.round(size * dpr);
    if (_canvas.width !== pixels || _canvas.height !== pixels) {
        _canvas.width = pixels;
        _canvas.height = pixels;
        _pizzaDirty = true;
    }
    _ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    _boardDirty = true;
    _draw(performance.now());
}

function _localCanvasPos(e) {
    const rect = _canvas.getBoundingClientRect();
    return {
        x: ((e.clientX - rect.left) / Math.max(1, rect.width)) * _logicalSize,
        y: ((e.clientY - rect.top) / Math.max(1, rect.height)) * _logicalSize,
    };
}

function _onPointerDown(e) {
    if (_paused || _boxingAnim || _servingSubmitted) return;
    e.preventDefault();
    _pointerDown = true;
    _activePointerId = e.pointerId;
    try { _canvas.setPointerCapture(e.pointerId); } catch (_) {}

    const pos = _localCanvasPos(e);

    if (_stage === 'prep') {
        _cancelBaseSpreadAnimation(_baseTool);
        _addSpreadPoint(pos);
    } else if (_stage === 'toppings') {
        const hasBuddy = (getState().unlockedToppingBuddies || []).includes(_selectedToppingId);
        if (hasBuddy) {
            const cx = _logicalSize / 2;
            const cy = _logicalSize / 2;
            const radius = _logicalSize * 0.45;
            if (Math.hypot((pos.x - cx) / radius, (pos.y - cy) / radius) <= 0.84) {
                const isAlreadyAnimating = _autoToppingQueue.some((q) => q.toppingId === _selectedToppingId);
                if (isAlreadyAnimating) return;
                if (_startAutoTopping(_selectedToppingId)) return;
            }
        }
        _placeSingleTopping(pos);
    } else if (_stage === 'oven') {
        _peelDragStartY = pos.y;
        _peelDragOffsetY = 0;
        _peelTapMoved = false;
    } else if (_stage === 'sliceAndBox') {
        if (!_perks().automaticCutting) {
            _activeCutStart = pos;
            _activeCutEnd = pos;
            _markDirty(false);
        }
    }
}

function _onPointerMove(e) {
    if (!_pointerDown || e.pointerId !== _activePointerId || _paused || _boxingAnim || _servingSubmitted) return;
    e.preventDefault();
    const pos = _localCanvasPos(e);

    if (_stage === 'prep') {
        _addSpreadPoint(pos);
    } else if (_stage === 'oven') {
        _peelDragOffsetY = Math.min(48, Math.max(-48, pos.y - _peelDragStartY));
        if (Math.abs(_peelDragOffsetY) > 10) _peelTapMoved = true;
        _markDirty(false);
    } else if (_stage === 'sliceAndBox') {
        if (_activeCutStart) {
            _activeCutEnd = pos;
            _markDirty(false);
        }
    }
}

function _onPointerUp(e) {
    if (!_pointerDown || e.pointerId !== _activePointerId) return;
    _pointerDown = false;
    try { _canvas.releasePointerCapture(e.pointerId); } catch (_) {}

    if (_stage === 'oven') {
        const drag = _peelDragOffsetY;
        const wasTap = !_peelTapMoved && Math.abs(drag) <= 10;
        _peelDragOffsetY = 0;
        _peelTapMoved = false;
        _markDirty(false);
        if (wasTap) {
            if (_isBaking) _stopBake();
            else _startBake();
        } else if (!_isBaking && drag <= -20) {
            _startBake();
        } else if (_isBaking && drag >= 20) {
            _stopBake();
        }
    } else if (_stage === 'sliceAndBox') {
        _finishSliceCut();
        _markDirty(false);
    }
}

function _bindCanvasPointerEvents() {
    if (!_canvas) return;
    _canvas.addEventListener('pointerdown', _onPointerDown, { passive: false });
    _canvas.addEventListener('pointermove', _onPointerMove, { passive: false });
    _canvas.addEventListener('pointerup', _onPointerUp);
    _canvas.addEventListener('pointercancel', _onPointerUp);
}

function _unbindCanvasPointerEvents() {
    if (!_canvas) return;
    _canvas.removeEventListener('pointerdown', _onPointerDown);
    _canvas.removeEventListener('pointermove', _onPointerMove);
    _canvas.removeEventListener('pointerup', _onPointerUp);
    _canvas.removeEventListener('pointercancel', _onPointerUp);
}

function _addSpreadPoint(pos) {
    if (_baseTool === 'sauce' && _sauce === 'none') return;
    if (!_ensurePantryForAction({ addingBase: true })) return;

    const cx = _logicalSize / 2;
    const cy = _logicalSize / 2;
    const radius = _logicalSize * 0.43;
    const rawX = (pos.x - cx) / radius;
    const rawY = (pos.y - cy) / radius;
    const dist = Math.hypot(rawX, rawY);
    if (dist > 0.88) return;

    const scale = dist > 0.81 ? 0.81 / dist : 1;
    const norm = _baseTool === 'sauce'
        ? { dx: rawX * scale, dy: rawY * scale, sauce: _sauce }
        : { dx: rawX * scale, dy: rawY * scale };

    const list = _baseTool === 'sauce' ? _sauceStrokes : _cheeseStrokes;
    const last = list[list.length - 1];
    const sameSauce = _baseTool !== 'sauce' || !last || (last.sauce || _sauce) === _sauce;
    if (last && sameSauce && Math.hypot(last.dx - norm.dx, last.dy - norm.dy) < 0.068) return;
    if (list.length >= 220) return;

    list.push(norm);
    if (_baseTool === 'sauce') _sauceSampler.add(norm, _sauceCovRadius());
    else _cheeseSampler.add(norm, _cheeseCovRadius());
    _markDirty();

    const now = performance.now();
    if (now - _lastSpreadSfxMs > 240) {
        _lastSpreadSfxMs = now;
        CozyAudio.playSfx(
            _baseTool === 'sauce' ? AUDIO_PATHS.sfxSauceSpread : AUDIO_PATHS.sfxCheeseSprinkle,
            0.78
        );
    }

    _syncStageMeters();
    _syncGuidedHint();
}

function _placeSingleTopping(pos) {
    const cx = _logicalSize / 2;
    const cy = _logicalSize / 2;
    const radius = _logicalSize * 0.45;
    const nx = (pos.x - cx) / radius;
    const ny = (pos.y - cy) / radius;
    if (Math.hypot(nx, ny) > 0.78 || _toppings.length >= MAX_TOPPINGS) return;

    const ing = catalogIngredient(_selectedToppingId);
    const extraUnits = Number(ing?.costPerPortion ?? 4);
    if (!_ensurePantryForAction({ addingBase: true, extraToppingUnits: extraUnits })) return;

    const rotation = (((_toppings.length * 53) % 360) * Math.PI) / 180;
    _commitPlacedTopping(
        { toppingId: _selectedToppingId, nx, ny, rotation },
        performance.now(),
        true
    );
}

function _commitPlacedTopping(entry, now, withFeedback = true) {
    if (!entry || _toppings.length >= MAX_TOPPINGS) return;
    const ing = catalogIngredient(entry.toppingId);
    const extraUnits = Number(ing?.costPerPortion ?? 4);
    if (!_ensurePantryForAction({ addingBase: true, extraToppingUnits: extraUnits, silent: !withFeedback })) {
        return;
    }
    _toppings.push({
        toppingId: entry.toppingId,
        nx: entry.nx,
        ny: entry.ny,
        rotation: entry.rotation || 0,
        spawnAt: now,
    });
    _toppingSpendUnits += extraUnits;
    _markDirty(true);

    const spritePath = `assets/images/ingredients/${entry.toppingId}.webp`;
    if (!Sprites.isReady(spritePath)) {
        Sprites.load(spritePath).then(() => _markDirty(true)).catch(() => {});
    }

    if (withFeedback) {
        const px = _logicalSize / 2 + entry.nx * _logicalSize * 0.45;
        const py = _logicalSize / 2 + entry.ny * _logicalSize * 0.45;
        _emitBurst(px, py, '#FFF8DC', 4);
        CozyAudio.playSfx(AUDIO_PATHS.sfxToppingPop, 0.88);
        CozyAudio.haptic(false);
    }

    const undoBtn = document.getElementById('btn-kitchen-undo-top');
    if (undoBtn) undoBtn.disabled = _toppings.length === 0 && _autoToppingQueue.length === 0;

    _renderToppingsChecklist();
    _syncGuidedHint();
}

// Automatically resolve the exact Whole / Left Half / Right Half zone(s) demanded by the customer.
function _resolveAutoToppingPlacements(toppingId) {
    const demanded = (_activeSpec().toppings || []).filter((r) => r.toppingId === toppingId);
    const rules = demanded.length > 0
        ? demanded.map((r) => ({ zone: r.zone || 'full', targetCount: Math.max(1, Number(r.targetCount || 6)) }))
        : [{ zone: 'full', targetCount: 6 }];

    const spots = [];
    let plannedTotal = _toppings.length + _autoToppingQueue.length;

    for (const rule of rules) {
        const zone = rule.zone;
        const targetCount = rule.targetCount;
        const existingPlaced = _toppings.filter(
            (t) => t.toppingId === toppingId && isPointInZone(t.nx, t.ny, zone)
        ).length;
        const existingQueued = _autoToppingQueue.filter(
            (t) => t.toppingId === toppingId && isPointInZone(t.nx, t.ny, zone)
        ).length;
        const existing = existingPlaced + existingQueued;
        if (existing >= targetCount) continue;

        const isLeft = zone === 'leftHalf';
        const isRight = zone === 'rightHalf';
        const centerX = isLeft ? -0.32 : (isRight ? 0.32 : 0);
        const radiusX = isLeft || isRight ? 0.20 : 0.49;
        const radiusY = 0.49;

        for (let i = existing; i < targetCount; i++) {
            if (plannedTotal >= MAX_TOPPINGS) break;
            const a = (i * 2 * Math.PI) / targetCount;
            const ox = Math.min(0.72, Math.max(-0.72, centerX + radiusX * Math.cos(a)));
            const oy = Math.min(0.72, Math.max(-0.72, radiusY * Math.sin(a)));
            const rot = (((i * 57 + toppingId.length * 19) % 360) * Math.PI) / 180;
            spots.push({ toppingId, nx: ox, ny: oy, rotation: rot });
            plannedTotal++;
        }
    }

    return spots;
}

function _startAutoTopping(toppingId) {
    const state = getState();
    if (!(state.unlockedToppingBuddies || []).includes(toppingId)) return false;

    const ing = catalogIngredient(toppingId);
    const extraUnits = Number(ing?.costPerPortion ?? 4);
    if (!_ensurePantryForAction({ addingBase: true, extraToppingUnits: extraUnits })) return false;

    const spots = _resolveAutoToppingPlacements(toppingId);
    if (spots.length === 0) return false;

    const wasEmpty = _autoToppingQueue.length === 0;
    const first = spots.shift();
    if (wasEmpty && first) {
        _commitPlacedTopping(first, performance.now(), true);
        CozyAudio.haptic(true);
        _autoToppingCooldown = TOPPING_STEP_SEC;
    } else if (first) {
        _autoToppingQueue.push(first);
    }

    for (const s of spots) {
        _autoToppingQueue.push(s);
    }

    if (_autoToppingQueue.length > 0) {
        _startRaf();
    }
    return true;
}

function _finishSliceCut() {
    const start = _activeCutStart;
    const end = _activeCutEnd;
    _activeCutStart = null;
    _activeCutEnd = null;
    if (!start || !end || _sliceAngles.length >= 4) return;

    const cx = _logicalSize / 2;
    const cy = _logicalSize / 2;
    const radius = _logicalSize * 0.43;
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const len = Math.hypot(dx, dy);
    if (len < radius * 0.5) return;

    const ux = dx / len;
    const uy = dy / len;
    const ax = start.x - cx;
    const ay = start.y - cy;
    const bx = end.x - cx;
    const by = end.y - cy;
    const acrossStart = ax * ux + ay * uy;
    const acrossEnd = bx * ux + by * uy;
    const distFromCenter = Math.abs(ax * uy - ay * ux);
    const tier = Number(_perks().cuttingBoardTier || 0);
    const tolerance = tier >= 2 ? 0.36 : 0.28;

    if (acrossStart < -radius * 0.55 && acrossEnd > radius * 0.55 && distFromCenter <= radius * tolerance) {
        let angle = ((Math.atan2(dy, dx) % Math.PI) + Math.PI) % Math.PI;
        if (tier >= 3) {
            const cuts = Math.max(1, Math.floor((_activeSpec().targetSlices || 6) / 2));
            const step = Math.PI / cuts;
            const snapped = Math.round(angle / step) * step;
            if (Math.abs(snapped - angle) < Math.PI / 15) {
                angle = ((snapped % Math.PI) + Math.PI) % Math.PI;
            }
        }
        const dup = _sliceAngles.some((ex) => Math.abs(Math.sin(ex - angle)) <= 0.13);
        if (!dup) {
            _sliceAngles.push(angle);
            _markDirty(false);
            _playCutSfx();
            CozyAudio.haptic(true);
            _emitBurst(cx, cy, '#E7BD8A', 8);
            _syncSliceControls();
            _syncGuidedHint();
        }
    }
}

function _playCutSfx() {
    const d = resolveDoneness(_bakeProgress, _effectiveSweetSpotBonus());
    const crispy = d === 'golden' || d === 'wellDone';
    CozyAudio.playSfx(crispy ? AUDIO_PATHS.sfxSliceCrunch : AUDIO_PATHS.sfxSliceCut, 0.9);
}

function _renderSideTray() {
    const tray = document.getElementById('kitchen-side-tray');
    if (!tray) return;

    const state = getState();
    const day = Number(state.currentDay || 1);
    const reqSideId = _order?.sideItemId || null;
    const sides = (getCatalogs().sideItems || []).filter(
        (s) => Number(s.unlockDay || 1) <= day || s.id === reqSideId
    );

    if (_stage !== 'sliceAndBox' || sides.length === 0) {
        tray.classList.add('hidden');
        return;
    }

    tray.classList.remove('hidden');
    tray.innerHTML = `
        <span class="text-[11px] font-black text-[#4B4756] uppercase tracking-wide shrink-0">Side Add-On:</span>
        ${sides.map((side) => {
            const active = _packedSideId === side.id;
            const requested = reqSideId === side.id;
            const icon = side.iconAsset?.startsWith('/') ? side.iconAsset : `/${side.iconAsset || ''}`;
            return `
                <button type="button" data-side-id="${escapeHtml(side.id)}"
                        class="cozy-btn cozy-btn-compact ${active ? 'cozy-btn-sage' : (requested ? 'cozy-btn-butter' : 'cozy-btn-cream')} px-2.5 py-1 text-xs shrink-0 flex items-center gap-1.5">
                    <img src="${escapeHtml(icon)}" alt="" class="w-5 h-5 object-contain shrink-0">
                    <span>${escapeHtml(side.name)}</span>
                    ${requested ? '<span class="px-1.5 py-0.5 rounded bg-[#E07A5F] text-white text-[10px] font-black">Wanted</span>' : ''}
                    ${active ? '<span class="text-[10px] font-black">✓</span>' : ''}
                </button>`;
        }).join('')}
    `;

    tray.querySelectorAll('[data-side-id]').forEach((btn) => {
        btn.addEventListener('click', () => {
            if (_boxingAnim || _servingSubmitted) return;
            const sid = btn.dataset.sideId;
            _packedSideId = _packedSideId === sid ? null : sid;
            CozyAudio.playSfx(AUDIO_PATHS.sfxToppingPop, 0.85);
            _renderSideTray();
            _syncGuidedHint();
        });
    });
}

function _renderDock() {
    const layout = document.getElementById('kitchen-prep-layout');
    const topBar = document.getElementById('kitchen-top-bins-bar');
    const sliceBanner = document.getElementById('kitchen-slice-banner');
    const checklist = document.getElementById('kitchen-topping-checklist');

    const isPrepMode = _stage === 'prep' || _stage === 'toppings';
    const wasFullStage = layout?.classList.contains('kitchen-full-stage');

    layout?.classList.toggle('kitchen-full-stage', !isPrepMode);
    topBar?.classList.toggle('hidden', !isPrepMode);
    sliceBanner?.classList.toggle('hidden', _stage !== 'sliceAndBox');
    _renderSideTray();

    if (isPrepMode) {
        _renderTopBins();
        _renderToppingsChecklist();
    } else {
        checklist?.classList.add('hidden');
    }

    if (_stage === 'oven') {
        const guardPill = document.getElementById('kitchen-oven-guard-pill');
        if (guardPill) {
            const hasGuard = Boolean(_perks().ovenBurnGuard);
            guardPill.classList.toggle('hidden', !hasGuard);
            if (hasGuard) {
                guardPill.textContent = _burnGuardTriggered
                    ? 'Gino paused the oven right on target!'
                    : 'Gino Oven Guard Active';
                guardPill.className = `px-2 py-0.5 rounded-lg border border-[#3A2E34] text-[11px] font-black text-[#2D5940] ${_burnGuardTriggered ? 'bg-[#F3CC8B]' : 'bg-[#EAF4EE]'}`;
            }
        }
    }

    if (_stage === 'sliceAndBox') {
        const perks = _perks();
        const curSlices = _currentSliceCount();
        _setText(
            'kitchen-slice-hint',
            perks.automaticCutting
                ? `Ada cut this pizza into ${curSlices} neat slices.`
                : 'Swipe straight across the center to slice.'
        );
    }

    _renderActionBar();

    if (_stage === 'sliceAndBox') {
        _syncSliceControls();
    }

    if (wasFullStage !== !isPrepMode) {
        requestAnimationFrame(() => {
            _resizeCanvas();
            if (isPrepMode) _syncStripArrows();
        });
    } else if (isPrepMode) {
        requestAnimationFrame(_syncStripArrows);
    }
}

function _renderTopBins() {
    const strip = document.getElementById('kitchen-top-strip');
    if (!strip) return;

    const state = getState();
    const unlockedIds = state.unlockedIngredients || ['pepperoni', 'mushroom', 'basil'];
    const unlockedSet = new Set(unlockedIds);
    const buddiesIds = state.unlockedToppingBuddies || [];
    const buddiesSet = new Set(buddiesIds);
    const ingredients = (getCatalogs().ingredients || []).filter((i) => unlockedSet.has(i.id));
    const key = `${ingredients.map((i) => i.id).join(',')}|${buddiesIds.join(',')}`;

    if (_topStripKey !== key) {
        const priorScroll = strip.scrollLeft;
        strip.innerHTML = `
            <button type="button" data-dough="classic" class="kitchen-bin kitchen-bin-top" aria-label="Classic Dough" title="Classic Dough">
                <img src="/assets/images/kitchen/bins/bin_dough_classic.webp" alt="Classic Dough" class="kitchen-bin-sprite">
                <span class="kitchen-bin-label">Classic</span>
            </button>
            <button type="button" data-dough="wheat" class="kitchen-bin kitchen-bin-top" aria-label="Wheat Dough" title="Wheat Dough">
                <img src="/assets/images/kitchen/bins/bin_dough_wheat.webp" alt="Wheat Dough" class="kitchen-bin-sprite">
                <span class="kitchen-bin-label">Wheat</span>
            </button>
            <button type="button" data-sauce="tomato" class="kitchen-bin kitchen-bin-top" aria-label="Tomato Sauce" title="Tomato Sauce">
                <img src="/assets/images/kitchen/bins/bin_sauce_tomato.webp" alt="Tomato Sauce" class="kitchen-bin-sprite">
                <span class="kitchen-bin-label">Tomato</span>
            </button>
            <button type="button" data-sauce="pesto" class="kitchen-bin kitchen-bin-top" aria-label="Pesto Sauce" title="Pesto Sauce">
                <img src="/assets/images/kitchen/bins/bin_sauce_pesto.webp" alt="Pesto Sauce" class="kitchen-bin-sprite">
                <span class="kitchen-bin-label">Pesto</span>
            </button>
            <button type="button" data-sauce="whiteGarlic" class="kitchen-bin kitchen-bin-top" aria-label="Garlic Sauce" title="Garlic Sauce">
                <img src="/assets/images/kitchen/bins/bin_sauce_garlic.webp" alt="Garlic Sauce" class="kitchen-bin-sprite">
                <span class="kitchen-bin-label">Garlic</span>
            </button>
            <button type="button" id="btn-kitchen-cheese-tool" data-top-tool="cheese" class="kitchen-bin kitchen-bin-top" aria-label="Cheese" title="Shredded Mozzarella Cheese">
                <img src="/assets/images/kitchen/bins/bin_cheese.webp" alt="Cheese" class="kitchen-bin-sprite">
                <span class="kitchen-bin-label">Cheese</span>
            </button>
            ${ingredients.map((ing) => {
                const hasBuddy = buddiesSet.has(ing.id);
                const label = escapeHtml(ing.shortName || ing.name);
                const binSrc = `/assets/images/kitchen/bins/bin_${escapeHtml(ing.id)}.webp`;
                return `
                    <button type="button" data-topping-id="${escapeHtml(ing.id)}" class="kitchen-bin kitchen-bin-top" aria-label="${label}" title="${label}">
                        <img src="${binSrc}" alt="${label}" class="kitchen-bin-sprite">
                        <span class="kitchen-bin-count hidden" data-count-for="${escapeHtml(ing.id)}"></span>
                        ${hasBuddy ? '<span class="kitchen-bin-badge" title="Auto Topping Helper">★</span>' : ''}
                        <span class="kitchen-bin-label">${label}</span>
                    </button>`;
            }).join('')}
        `;

        strip.querySelectorAll('[data-dough]').forEach((btn) => {
            btn.addEventListener('click', () => {
                if (_boxingAnim || _servingSubmitted) return;
                _dough = btn.dataset.dough;
                _markDirty(true);
                _emitBurst(_logicalSize / 2, _logicalSize / 2, '#FAF4EA', 8);
                CozyAudio.playSfx(AUDIO_PATHS.sfxDoughPat);
                CozyAudio.haptic(false);
                _renderDock();
                _syncGuidedHint();
            });
        });

        strip.querySelectorAll('[data-sauce]').forEach((btn) => {
            btn.addEventListener('click', () => {
                if (_boxingAnim || _servingSubmitted) return;
                _stage = 'prep';
                _baseTool = 'sauce';
                _sauce = btn.dataset.sauce;
                _markDirty(true);
                CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
                _renderDock();
                _syncTopHud();
                _syncStageMeters();
                _syncGuidedHint();
            });
        });

        strip.querySelector('#btn-kitchen-cheese-tool')?.addEventListener('click', () => {
            if (_boxingAnim || _servingSubmitted) return;
            _stage = 'prep';
            _baseTool = 'cheese';
            _markDirty(false);
            CozyAudio.playSfx(AUDIO_PATHS.sfxCheeseSprinkle, 0.65);
            _renderDock();
            _syncTopHud();
            _syncStageMeters();
            _syncGuidedHint();
        });

        strip.querySelectorAll('[data-topping-id]').forEach((btn) => {
            btn.addEventListener('click', () => {
                if (_boxingAnim || _servingSubmitted) return;
                _selectedToppingId = btn.dataset.toppingId;
                _stage = 'toppings';
                _markDirty(false);
                CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
                _renderDock();
                _syncTopHud();
                _syncStageMeters();
                _syncGuidedHint();
            });
        });

        strip.scrollLeft = priorScroll;
        _topStripKey = key;
    }

    strip.querySelectorAll('[data-dough]').forEach((btn) => {
        const active = _dough === btn.dataset.dough;
        btn.classList.toggle('is-dough-active', active);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });

    strip.querySelectorAll('[data-sauce]').forEach((btn) => {
        const active = _stage === 'prep' && _baseTool === 'sauce' && _sauce === btn.dataset.sauce;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });

    const cheeseBtn = strip.querySelector('#btn-kitchen-cheese-tool');
    if (cheeseBtn) {
        const cheeseActive = _stage === 'prep' && _baseTool === 'cheese';
        cheeseBtn.classList.toggle('is-active', cheeseActive);
        cheeseBtn.setAttribute('aria-pressed', cheeseActive ? 'true' : 'false');
    }

    strip.querySelectorAll('[data-topping-id]').forEach((btn) => {
        const active = _stage === 'toppings' && btn.dataset.toppingId === _selectedToppingId;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
}

function _renderActionBar() {
    const stack = document.getElementById('kitchen-actions-stack');
    if (!stack) return;

    const perks = _perks();

    if (_stage === 'prep') {
        const toolLabel = _baseTool === 'cheese' ? 'Cheese' : 'Sauce';
        stack.innerHTML = `
            ${perks.canQuickCoatBase ? `<button type="button" id="btn-kitchen-milo-coat" class="cozy-btn cozy-btn-sage kitchen-action-btn">Spread ${toolLabel}</button>` : ''}
            <button type="button" id="btn-kitchen-clear-base" class="cozy-btn cozy-btn-cream kitchen-action-btn">Clear ${toolLabel}</button>
            <button type="button" id="btn-kitchen-to-oven" class="cozy-btn cozy-btn-terracotta kitchen-action-btn kitchen-action-btn-cta">
                <img src="/assets/images/ui/icon_flame.webp" alt="" class="w-5 h-5">
                <span>To Oven &rarr;</span>
            </button>
        `;

        document.getElementById('btn-kitchen-milo-coat')?.addEventListener('click', () => {
            if (_boxingAnim || _servingSubmitted) return;
            const layers = _baseTool === 'sauce'
                ? _buildSpecSauceLayers(STAFF_SPREAD_SEC)
                : _buildSpecCheeseLayers(STAFF_SPREAD_SEC);
            if (layers.length > 0) {
                _startBaseSpreadAnimation(layers);
            }
        });

        document.getElementById('btn-kitchen-clear-base')?.addEventListener('click', () => {
            CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
            _cancelBaseSpreadAnimation(_baseTool);
            if (_baseTool === 'sauce') {
                _sauceStrokes = [];
                _sauceSampler.clear();
            } else {
                _cheeseStrokes = [];
                _cheeseSampler.clear();
            }
            _markDirty();
            _syncStageMeters();
            _syncGuidedHint();
        });

        document.getElementById('btn-kitchen-to-oven')?.addEventListener('click', () => {
            CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
            _setStage('oven');
        });
        return;
    }

    if (_stage === 'toppings') {
        const hasSelectedBuddy = (getState().unlockedToppingBuddies || []).includes(_selectedToppingId);
        const selectedIng = catalogIngredient(_selectedToppingId);
        const selectedName = escapeHtml(selectedIng?.shortName || selectedIng?.name || 'Topping');

        stack.innerHTML = `
            ${hasSelectedBuddy ? `<button type="button" id="btn-kitchen-auto-top" class="cozy-btn cozy-btn-sage kitchen-action-btn">★ Auto ${selectedName}</button>` : ''}
            <button type="button" id="btn-kitchen-grid" class="cozy-btn ${_showZoneGuides ? 'cozy-btn-butter' : 'cozy-btn-cream'} kitchen-action-btn">Guide</button>
            <button type="button" id="btn-kitchen-undo-top" class="cozy-btn cozy-btn-cream kitchen-action-btn" ${_toppings.length === 0 && _autoToppingQueue.length === 0 ? 'disabled' : ''}>Undo</button>
            <button type="button" id="btn-kitchen-to-oven" class="cozy-btn cozy-btn-terracotta kitchen-action-btn kitchen-action-btn-cta">
                <img src="/assets/images/ui/icon_flame.webp" alt="" class="w-5 h-5">
                <span>To Oven &rarr;</span>
            </button>
        `;

        document.getElementById('btn-kitchen-auto-top')?.addEventListener('click', () => {
            if (_boxingAnim || _servingSubmitted) return;
            _startAutoTopping(_selectedToppingId);
        });

        document.getElementById('btn-kitchen-grid')?.addEventListener('click', () => {
            _showZoneGuides = !_showZoneGuides;
            _markDirty();
            _renderDock();
        });
        document.getElementById('btn-kitchen-undo-top')?.addEventListener('click', () => {
            _autoToppingQueue = [];
            _autoToppingCooldown = 0;
            if (_toppings.length === 0) {
                _renderDock();
                return;
            }
            const removed = _toppings.pop();
            if (removed) {
                const ing = catalogIngredient(removed.toppingId);
                _toppingSpendUnits = Math.max(0, _toppingSpendUnits - Number(ing?.costPerPortion ?? 4));
            }
            _markDirty();
            CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
            _renderDock();
        });
        document.getElementById('btn-kitchen-to-oven')?.addEventListener('click', () => {
            CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
            _setStage('oven');
        });
        return;
    }

    if (_stage === 'oven') {
        stack.innerHTML = `
            <button type="button" id="btn-kitchen-back-prep" class="cozy-btn cozy-btn-cream kitchen-action-btn" ${_isBaking ? 'disabled' : ''}>&larr; Prep</button>
            ${_canUseDoubleOven() ? `
                <button type="button" id="btn-kitchen-deck2" class="cozy-btn cozy-btn-butter kitchen-action-btn">
                    <img src="/assets/images/ui/upgrade_double_oven.webp" alt="" class="w-5 h-5 shrink-0">
                    <span id="kitchen-deck2-label">
                        ${_parkedPizza ? `Rack 2: P${_parkedPizza.pizzaIndex + 1} (${Math.round(_secondaryBakeProgress * 100)}%)` : 'Rack 2 & Next'}
                    </span>
                </button>` : ''}
            <button type="button" id="btn-kitchen-oven-toggle" class="cozy-btn ${_isBaking ? 'cozy-btn-butter' : 'cozy-btn-terracotta'} kitchen-action-btn kitchen-action-btn-cta">
                <img src="/assets/images/ui/icon_flame.webp" alt="" class="w-5 h-5">
                <span>${_isBaking ? 'Take Out' : (_bakedAtLeastOnce ? 'Bake Longer' : 'Put In Oven')}</span>
            </button>
            <button type="button" id="btn-kitchen-to-slice" class="cozy-btn cozy-btn-sage kitchen-action-btn" ${_isBaking ? 'disabled' : ''}>
                Cut &amp; Box &rarr;
            </button>
        `;

        document.getElementById('btn-kitchen-back-prep')?.addEventListener('click', () => {
            CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
            _setStage('prep');
        });
        document.getElementById('btn-kitchen-deck2')?.addEventListener('click', _toggleDoubleOvenDeck);
        document.getElementById('btn-kitchen-oven-toggle')?.addEventListener('click', () => {
            if (_isBaking) _stopBake();
            else _startBake();
        });
        document.getElementById('btn-kitchen-to-slice')?.addEventListener('click', () => {
            CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
            _setStage('sliceAndBox');
        });
        return;
    }

    const hasMore = _completedByIndex && (Object.keys(_completedByIndex).length + 1 < (_order?.pizzas || []).length);
    stack.innerHTML = `
        <button type="button" id="btn-kitchen-back-oven" class="cozy-btn cozy-btn-cream kitchen-action-btn" ${_boxingAnim || _servingSubmitted ? 'disabled' : ''}>&larr; Oven</button>
        ${!perks.automaticCutting ? `
            <button type="button" id="btn-kitchen-reset-cuts" class="${_sliceAngles.length ? '' : 'hidden'} cozy-btn cozy-btn-cream kitchen-action-btn" ${_boxingAnim || _servingSubmitted ? 'disabled' : ''}>Reset Slices</button>` : ''}
        <button type="button" id="btn-kitchen-box-serve" class="cozy-btn cozy-btn-sage kitchen-action-btn kitchen-action-btn-cta" ${_sliceAngles.length === 0 || _boxingAnim || _servingSubmitted ? 'disabled' : ''}>
            <img src="/assets/images/ui/icon_pizza.webp" alt="" class="w-5 h-5">
            <span>${_servingSubmitted ? 'Serving...' : (hasMore ? 'Box & Next' : 'Box & Serve!')}</span>
        </button>
    `;

    document.getElementById('btn-kitchen-back-oven')?.addEventListener('click', () => {
        if (_boxingAnim || _servingSubmitted) return;
        CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
        _setStage('oven');
    });
    document.getElementById('btn-kitchen-reset-cuts')?.addEventListener('click', () => {
        if (_boxingAnim || _servingSubmitted) return;
        _sliceAngles = [];
        _markDirty(false);
        CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
        _syncSliceControls();
    });
    document.getElementById('btn-kitchen-box-serve')?.addEventListener('click', _onBoxAndServe);
}

function _renderToppingsChecklist() {
    const el = document.getElementById('kitchen-topping-checklist');
    const strip = document.getElementById('kitchen-top-strip');
    const rules = _activeSpec().toppings || [];
    const showLive = Boolean(_perks().showLiveToppingCounts) && rules.length > 0;

    if (strip) {
        strip.querySelectorAll('[data-count-for]').forEach((badge) => {
            badge.classList.add('hidden');
            badge.classList.remove('is-done');
        });
    }

    if (!showLive) {
        el?.classList.add('hidden');
        return;
    }

    const byTopping = new Map();
    const parts = rules.map((r) => {
        const count = _toppings.filter(
            (t) => t.toppingId === r.toppingId && isPointInZone(t.nx, t.ny, r.zone || 'full')
        ).length;
        const agg = byTopping.get(r.toppingId) || { count: 0, target: 0 };
        agg.count += count;
        agg.target += Number(r.targetCount || 0);
        byTopping.set(r.toppingId, agg);

        const ing = catalogIngredient(r.toppingId);
        const side = r.zone && r.zone !== 'full' ? ` (${formatZoneLabel(r.zone)})` : '';
        const satisfied = count === r.targetCount;
        return `<span class="inline-block mx-1.5 ${satisfied ? 'text-[#2D5940]' : 'text-[#3A2E34]'}">${escapeHtml((ing?.shortName || r.toppingId) + side)} ${count}/${r.targetCount}</span>`;
    });

    if (el) {
        el.classList.remove('hidden');
        el.innerHTML = parts.join('');
    }

    if (strip) {
        byTopping.forEach((agg, toppingId) => {
            const badge = strip.querySelector(`[data-count-for="${CSS.escape(toppingId)}"]`);
            if (!badge) return;
            badge.textContent = `${agg.count}/${agg.target}`;
            badge.classList.remove('hidden');
            badge.classList.toggle('is-done', agg.count === agg.target);
        });
    }
}

function _syncSliceControls() {
    const slices = _currentSliceCount();
    const target = Number(_activeSpec().targetSlices || 6);
    const count = document.getElementById('kitchen-slice-count');
    if (count) {
        count.textContent = `${slices} / ${target}`;
        count.className = slices === target ? 'text-[#568971]' : 'text-[#C0583D]';
    }
    document.getElementById('btn-kitchen-reset-cuts')?.classList.toggle('hidden', !_sliceAngles.length);
    const boxServeBtn = document.getElementById('btn-kitchen-box-serve');
    if (boxServeBtn) boxServeBtn.disabled = !_sliceAngles.length || _boxingAnim || _servingSubmitted;
}

async function _onBoxAndServe() {
    if (_boxingAnim || _servingSubmitted || _sliceAngles.length === 0) return;

    const totalPies = (_order?.pizzas || []).length;
    const isFinalPizza = Object.keys(_completedByIndex).length + 1 >= totalPies;

    const needed = pantryUse(_ingredientSpend() + 4, _perks().ingredientCostMultiplier);
    if (!_isDailyChallenge && isFinalPizza && needed > (getState().pantryUnits ?? 100)) {
        const wasPaused = _paused;
        _paused = true;
        _pausePatienceFn?.();
        openPantry(needed, {
            onClose: () => {
                _paused = wasPaused;
                _resumePatienceFn?.();
                syncPantryButtons(getState());
                _markDirty(false);
            },
        });
        return;
    }

    _boxingAnim = true;
    _boxAnimStart = performance.now();
    _markDirty(false);

    const currentBuilt = {
        dough: _dough,
        sauce: _sauce,
        sauceStrokes: _sauceStrokes,
        cheeseStrokes: _cheeseStrokes,
        toppings: _toppings.map(({ toppingId, nx, ny, rotation }) => ({ toppingId, nx, ny, rotation })),
        bakeProgress: _bakeProgress,
        sliceCount: _currentSliceCount(),
    };

    let orderPromise = null;
    let localResolution = null;
    let builtPizzasFinal = null;
    let finalSpend = 0;
    const hearthStokeBonus = _hearthSweetSpotBonus();

    if (isFinalPizza) {
        _servingSubmitted = true;
        if (!_isDelivery) {
            _stopPatienceFn?.();
        }

        const merged = {
            ..._completedByIndex,
            [_activePizzaIndex]: currentBuilt,
        };
        const orderedKeys = Object.keys(merged).map(Number).sort((a, b) => a - b);
        builtPizzasFinal = orderedKeys.map((k) => merged[k]);
        finalSpend = _ingredientSpend() + 4;

        const patienceAtServe = _isDelivery ? 0.92 : Number(_patienceRatioFn ? _patienceRatioFn() : 1.0);
        const submissionId = `${_order.id}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

        if (_isDailyChallenge) {
            const perks = _perks();
            const grade = gradeOrderLocally({
                order: _order,
                builtPizzas: builtPizzasFinal,
                patienceRemainingRatio: patienceAtServe,
                tipMultiplier: Number(perks.tipMultiplier || 1),
                currentPerfectStreak: 0,
                ovenSweetSpotBonus: Number(perks.ovenSweetSpotBonus || 0) + hearthStokeBonus,
                brushRadius: Number(perks.ladleBrushRadius || 0.23),
                packedSideId: _packedSideId,
                isRushHour: true,
            });
            localResolution = { grade };
        } else {
            localResolution = applyOrderLocally(getState(), {
                order: _order,
                builtPizzas: builtPizzasFinal,
                patienceRemainingRatio: patienceAtServe,
                ingredientSpend: finalSpend,
                isDelivery: _isDelivery,
                packedSideId: _packedSideId,
                isRushHour: _isRushHour,
                hearthStokeBonus,
            });
            persistLocalProgress();

            orderPromise = CozyApi.completeOrder({
                submissionId,
                serviceDay: _order.serviceDay,
                order: _order,
                builtPizzas: builtPizzasFinal,
                patienceRemainingRatio: patienceAtServe,
                ingredientSpend: finalSpend,
                isDelivery: _isDelivery,
                packedSideId: _packedSideId,
                isRushHour: _isRushHour,
                hearthStokeBonus,
            }).then(
                (data) => ({ ok: true, data }),
                (error) => ({ ok: false, error })
            );
        }
    }

    _renderDock();

    CozyAudio.playSfx(AUDIO_PATHS.sfxBoxFold);
    CozyAudio.haptic(false);

    await new Promise((r) => setTimeout(r, BOX_ANIM_MS));
    _boxingAnim = false;

    _completedByIndex[_activePizzaIndex] = currentBuilt;
    _baseSpend += 4;

    if (!isFinalPizza && _parkedPizza) {
        const resume = _parkedPizza;
        const resProg = _secondaryBakeProgress;
        const resBaking = _secondaryBaking;
        const resGuard = _secondaryBurnGuardTriggered;
        _parkedPizza = null;
        _activePizzaIndex = resume.pizzaIndex;
        _dough = resume.dough;
        _sauce = resume.sauce;
        _baseTool = 'sauce';
        _sauceStrokes = resume.sauceStrokes;
        _cheeseStrokes = resume.cheeseStrokes;
        _sauceSampler.clear();
        _sauceStrokes.forEach((p) => _sauceSampler.add(p, _sauceCovRadius()));
        _cheeseSampler.clear();
        _cheeseStrokes.forEach((p) => _cheeseSampler.add(p, _cheeseCovRadius()));
        _toppings = resume.toppings;
        _sliceAngles = resume.sliceAngles;
        _bakedAtLeastOnce = resume.bakedAtLeastOnce;
        _bakeProgress = resProg;
        _isBaking = resBaking;
        _burnGuardTriggered = resGuard;
        _ovenSlideT = resBaking ? 1 : 0;
        _sweetSpotBurstPlayed = _inTargetSweetSpot(resProg, _activeSpec());
        _stage = 'oven';
        _lastBgKey = '';
        _markDirty();
        CozyAudio.playSfx(AUDIO_PATHS.sfxOvenDoor);
        _renderTicketDrawer();
        _renderDock();
        _syncTopHud();
        _syncStageMeters();
        return;
    }

    const nextIdx = _nextUnstartedPizzaIndex();
    if (!isFinalPizza && nextIdx !== null) {
        _activePizzaIndex = nextIdx;
        _resetActiveBoardFields();
        _stage = 'prep';
        _lastBgKey = '';
        _markDirty();
        CozyAudio.playSfx(AUDIO_PATHS.sfxDoughPat);
        _renderTicketDrawer();
        _renderDock();
        _syncTopHud();
        _syncStageMeters();
        return;
    }

    _navigateTo('floor', {
        fromKitchenResult: {
            action: 'complete',
            order: _order,
            isDelivery: _isDelivery,
            isDailyChallenge: _isDailyChallenge,
            isRushHour: _isRushHour,
            packedSideId: _packedSideId,
            builtPizzas: builtPizzasFinal,
            ingredientSpend: finalSpend,
            tossedCount: _tossedCount,
            localResolution,
            orderPromise,
        },
    });
}

function _formatDietaryLabel(tag) {
    switch (tag) {
        case 'vegan': return '🌿 Vegan';
        case 'vegetarian': return '🥗 Vegetarian';
        case 'dairy_free': return '🥛 Dairy-Free';
        case 'wheat_only': return '🌾 Wheat Only';
        default: return '';
    }
}

function _syncTopHud() {
    const totalPies = (_order?.pizzas || []).length;
    _setText('kitchen-pie-badge', `Pizza ${_activePizzaIndex + 1}/${totalPies}`);

    const specialPill = document.getElementById('kitchen-special-pill');
    if (specialPill) {
        const bits = [];
        if (_order?.isVipCritic) bits.push('★ VIP CRITIC 2×');
        if (_order?.dietaryTag) bits.push(_formatDietaryLabel(_order.dietaryTag));
        if (bits.length > 0) {
            specialPill.textContent = bits.join(' · ');
            specialPill.className = `cozy-pill text-xs font-black ${_order?.isVipCritic ? 'bg-[#F3CC8B] text-[#5C3110]' : 'bg-[#EAF4EE] text-[#2D5940]'}`;
        } else {
            specialPill.className = 'hidden cozy-pill bg-[#EAF4EE] text-xs font-black';
        }
    }

    const feverPill = document.getElementById('kitchen-fever-pill');
    if (feverPill) feverPill.classList.toggle('hidden', !_perks().isComboFever);

    document.querySelectorAll('.kitchen-stage-tab').forEach((btn) => {
        const stageKey = btn.dataset.kitchenStage;
        const active = stageKey === 'prep'
            ? (_stage === 'prep' || _stage === 'toppings')
            : stageKey === _stage;
        btn.className = `kitchen-stage-tab cozy-btn cozy-btn-compact ${active ? 'cozy-btn-terracotta' : 'cozy-btn-cream'} px-3 text-sm`;
    });
}

function _syncStageMeters() {
    const ovenMeter = document.getElementById('kitchen-oven-meter');
    const baseMeters = document.getElementById('kitchen-base-meters');
    const isPrepMode = _stage === 'prep' || _stage === 'toppings';
    if (ovenMeter) ovenMeter.classList.toggle('hidden', _stage !== 'oven');
    if (baseMeters) baseMeters.classList.toggle('hidden', !isPrepMode);

    const saucePct = Math.round(_sauceCoverage() * 100);
    const cheesePct = Math.round(_cheeseCoverage() * 100);
    if (saucePct !== _lastSaucePct) {
        _lastSaucePct = saucePct;
        _setText('kitchen-sauce-pct', `${saucePct}%`);
        const sBar = document.getElementById('kitchen-sauce-bar');
        if (sBar) sBar.style.width = `${saucePct}%`;
    }
    if (cheesePct !== _lastCheesePct) {
        _lastCheesePct = cheesePct;
        _setText('kitchen-cheese-pct', `${cheesePct}%`);
        const cBar = document.getElementById('kitchen-cheese-bar');
        if (cBar) cBar.style.width = `${cheesePct}%`;
    }

    if (isPrepMode) {
        let toolText = 'Tomato Sauce';
        if (_stage === 'toppings') {
            const ing = catalogIngredient(_selectedToppingId);
            const hasBuddy = (getState().unlockedToppingBuddies || []).includes(_selectedToppingId);
            toolText = hasBuddy
                ? `★ ${ing?.shortName || ing?.name || 'Topping'} · Tap Pizza (Auto)`
                : `${ing?.shortName || ing?.name || 'Topping'} · Tap Pizza`;
        } else if (_baseTool === 'cheese') {
            toolText = 'Cheese · Drag to Sprinkle';
        } else {
            const sauceName = _sauce === 'pesto' ? 'Pesto' : (_sauce === 'whiteGarlic' ? 'Garlic' : 'Tomato');
            toolText = `${sauceName} Sauce · Drag`;
        }
        if (toolText !== _lastToolText) {
            _lastToolText = toolText;
            _setText('kitchen-active-tool-pill', toolText);
        }
    }

    if (_stage === 'oven') _syncOvenPanelLive();
}

function _syncOvenPanelLive() {
    const doneness = resolveDoneness(_bakeProgress, _effectiveSweetSpotBonus());
    const labels = {
        raw: 'Raw Dough',
        underbaked: 'Warming Up',
        golden: 'Golden Crisp ✓',
        wellDone: 'Crispy Well-Done ✓',
        burnt: 'Burnt!',
    };
    _setText('kitchen-doneness-label', labels[doneness] || 'Baking');
    _setText('kitchen-bake-target-label', (_activeSpec().bakePreference === 'wellDone') ? 'Goal: Well-Done' : 'Goal: Golden');

    const tempEl = document.getElementById('kitchen-hearth-temp');
    if (tempEl) {
        const hot = _hearthTemp >= 485;
        const low = _hearthTemp < 420;
        tempEl.textContent = hot
            ? `Hearth ${_hearthTemp}°F · Hot +22%`
            : low
                ? `Hearth ${_hearthTemp}°F · Low`
                : `Hearth ${_hearthTemp}°F`;
        tempEl.className = `px-2 py-0.5 rounded-lg border border-[#3A2E34] text-[11px] font-black tabular-nums ${hot ? 'bg-[#F3CC8B] text-[#7A2B12]' : (low ? 'bg-[#FDECE6] text-[#9E3C24]' : 'bg-[#FFF6DE] text-[#7A3920]')}`;
    }

    const badge = document.getElementById('kitchen-pull-badge');
    if (badge) badge.classList.toggle('hidden', !_inTargetSweetSpot());
}

function _syncGuidedHint() {
    const legacyGuide = document.getElementById('kitchen-hand-guide');
    if (legacyGuide) legacyGuide.classList.add('hidden');

    if (!_kitchenActive || _boxingAnim || _servingSubmitted || !isTutorialGuideEnabled()) {
        hideTutorialGuide();
        return;
    }

    const spec = _activeSpec();
    const strip = document.getElementById('kitchen-top-strip');
    const wantDough = spec.dough || 'classic';
    const wantSauce = spec.sauce || 'tomato';
    const wantCheese = spec.wantCheese !== false;
    const reqToppings = spec.toppings || [];

    if (_stage === 'prep' || _stage === 'toppings') {
        if (_dough !== wantDough) {
            pointTutorialAt({
                selector: `#kitchen-top-strip [data-dough="${wantDough}"]`,
                scrollContainer: strip,
                title: 'Pick Dough',
                text: `Tap ${wantDough === 'wheat' ? 'Wheat' : 'Classic'} dough in the cold rail.`,
                side: 'bottom',
            });
            return;
        }
        if (_specHasSplitSauce(spec)) {
            const leftCov = spec.sauceLeft === 'none' ? 1 : estimateCoverage(_sauceStrokes, _sauceCovRadius(), 'leftHalf', spec.sauceLeft);
            const rightCov = spec.sauceRight === 'none' ? 1 : estimateCoverage(_sauceStrokes, _sauceCovRadius(), 'rightHalf', spec.sauceRight);
            const needLeft = leftCov < 0.82 && spec.sauceLeft !== 'none';
            const needRight = !needLeft && rightCov < 0.82 && spec.sauceRight !== 'none';
            if (needLeft || needRight) {
                const targetSauce = needLeft ? spec.sauceLeft : spec.sauceRight;
                const sideLbl = needLeft ? 'Left Half' : 'Right Half';
                const sLabel = targetSauce === 'pesto' ? 'Pesto' : (targetSauce === 'whiteGarlic' ? 'Garlic' : 'Tomato');
                if (_stage !== 'prep' || _baseTool !== 'sauce' || _sauce !== targetSauce) {
                    pointTutorialAt({
                        selector: `#kitchen-top-strip [data-sauce="${targetSauce}"]`,
                        scrollContainer: strip,
                        title: `Select ${sLabel}`,
                        text: `Tap ${sLabel} sauce for the ${sideLbl}.`,
                        side: 'bottom',
                    });
                } else {
                    pointTutorialAt({
                        selector: '#kitchen-board-canvas',
                        title: `Spread ${sLabel}`,
                        text: `Drag over the ${sideLbl} of the dough.`,
                        side: 'left',
                        padding: 4,
                    });
                }
                return;
            }
        } else if (wantSauce !== 'none' && _sauceCoverage() < 0.88) {
            if (_stage !== 'prep' || _baseTool !== 'sauce' || _sauce !== wantSauce) {
                const sLabel = wantSauce === 'pesto' ? 'Pesto' : (wantSauce === 'whiteGarlic' ? 'Garlic' : 'Tomato');
                pointTutorialAt({
                    selector: `#kitchen-top-strip [data-sauce="${wantSauce}"]`,
                    scrollContainer: strip,
                    title: 'Select Sauce',
                    text: `Tap ${sLabel} sauce in the top cold rail.`,
                    side: 'bottom',
                });
            } else {
                pointTutorialAt({
                    selector: '#kitchen-board-canvas',
                    title: 'Spread Sauce',
                    text: 'Drag smoothly over the dough until Sauce reaches 88%+.',
                    side: 'left',
                    padding: 4,
                });
            }
            return;
        }
        const cheeseZone = _specCheeseZone(spec);
        const cheeseThreshold = (cheeseZone === 'leftHalf' || cheeseZone === 'rightHalf') ? 0.82 : 0.88;
        if (cheeseZone !== 'none' && _cheeseCoverage() < cheeseThreshold) {
            if (_stage !== 'prep' || _baseTool !== 'cheese') {
                pointTutorialAt({
                    selector: '#btn-kitchen-cheese-tool',
                    scrollContainer: strip,
                    title: 'Pick Cheese',
                    text: 'Tap Cheese in the top cold rail.',
                    side: 'bottom',
                });
            } else {
                const zoneText = cheeseZone !== 'full' ? ` on the ${formatZoneLabel(cheeseZone)}` : ' evenly across the sauce';
                pointTutorialAt({
                    selector: '#kitchen-board-canvas',
                    title: 'Sprinkle Cheese',
                    text: `Drag${zoneText} to cover with mozzarella.`,
                    side: 'left',
                    padding: 4,
                });
            }
            return;
        }
        for (const r of reqToppings) {
            const count = _toppings.filter(
                (t) => t.toppingId === r.toppingId && isPointInZone(t.nx, t.ny, r.zone || 'full')
            ).length;
            const target = Math.max(1, Number(r.targetCount || 6));
            if (count < target) {
                const ing = catalogIngredient(r.toppingId);
                const name = ing?.shortName || ing?.name || r.toppingId;
                if (_stage !== 'toppings' || _selectedToppingId !== r.toppingId) {
                    pointTutorialAt({
                        selector: `#kitchen-top-strip [data-topping-id="${r.toppingId}"]`,
                        scrollContainer: strip,
                        title: `Select ${name}`,
                        text: `Tap ${name} in the cold rail.`,
                        side: 'bottom',
                    });
                } else {
                    const zoneText = r.zone && r.zone !== 'full' ? ` on the ${formatZoneLabel(r.zone)}` : '';
                    pointTutorialAt({
                        selector: '#kitchen-board-canvas',
                        title: `Add ${name}`,
                        text: `Tap the pizza${zoneText} to place ${name} (${count}/${target}).`,
                        side: 'left',
                        padding: 4,
                    });
                }
                return;
            }
        }
        pointTutorialAt({
            selector: '#btn-kitchen-to-oven',
            title: 'Ready to Bake',
            text: 'All toppings placed! Tap To Oven → to fire this pizza.',
            side: 'left',
            padding: 6,
        });
        return;
    }

    if (_stage === 'oven') {
        if (!_isBaking && !_inTargetSweetSpot() && _bakeProgress < 0.6) {
            pointTutorialAt({
                selector: '#btn-kitchen-oven-toggle',
                title: 'Launch Into Hearth',
                text: 'Tap Put In Oven (or swipe the pizza upward) to start baking.',
                side: 'left',
                padding: 6,
            });
            return;
        }
        if (_isBaking && _inTargetSweetSpot()) {
            pointTutorialAt({
                selector: '#btn-kitchen-oven-toggle',
                title: 'Pull Out Now!',
                text: 'It reached the green sweet spot! Tap Take Out before it burns.',
                side: 'left',
                padding: 6,
            });
            return;
        }
        if (!_isBaking && _bakedAtLeastOnce) {
            pointTutorialAt({
                selector: '#btn-kitchen-to-slice',
                title: 'Move to Slice Deck',
                text: 'Nicely baked! Tap Cut & Box → to slice your pizza.',
                side: 'left',
                padding: 6,
            });
            return;
        }
        hideTutorialGuide();
        return;
    }

    if (_stage === 'sliceAndBox') {
        const targetSlices = Number(spec.targetSlices || 6);
        if (_currentSliceCount() !== targetSlices) {
            pointTutorialAt({
                selector: '#kitchen-board-canvas',
                title: `Slice Into ${targetSlices}`,
                text: `Swipe straight across the center (${Math.floor(targetSlices / 2)} cuts) to make ${targetSlices} slices.`,
                side: 'left',
                padding: 4,
            });
            return;
        }
        if (_order?.sideItemId && _packedSideId !== _order.sideItemId) {
            const wantedSide = catalogSideItem(_order.sideItemId);
            pointTutorialAt({
                selector: `#kitchen-side-tray [data-side-id="${_order.sideItemId}"]`,
                title: 'Pack Requested Side',
                text: `Tap ${wantedSide?.name || 'the requested side'} to add it to the box for bonus tips.`,
                side: 'bottom',
                padding: 4,
            });
            return;
        }
        pointTutorialAt({
            selector: '#btn-kitchen-box-serve',
            title: 'Serve Hot!',
            text: 'Perfect slices! Tap Box & Serve! to hand it to your customer.',
            side: 'left',
            padding: 6,
        });
        return;
    }

    hideTutorialGuide();
}

function _openKitchenManual() {
    CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
    const wasPaused = _paused;
    _paused = true;
    _pausePatienceFn?.();
    hideTutorialGuide();
    const tab = _stage === 'oven' ? 'oven' : (_stage === 'sliceAndBox' ? 'slice' : 'prep');
    openUserManual(tab, {
        onClose: () => {
            _paused = wasPaused;
            _markDirty(false);
            _resumePatienceFn?.();
            _syncGuidedHint();
        },
    });
}

function _renderTicketDrawer() {
    if (!_order) return;
    const state = getState();
    const char = catalogCharacter(_order.characterId);
    const spec = _activeSpec();
    const vipTag = _order.isVipCritic ? ' ★ VIP CRITIC' : '';
    _setText('kitchen-ticket-customer', `${char.name}${vipTag} — Pizza ${_activePizzaIndex + 1}/${(_order.pizzas || []).length}`);
    _setText('kitchen-ticket-text', personalizeText(_showHintDetails ? (_order.clarifyLine || _order.orderLine) : _order.orderLine, state));

    const fmtSauce = (s) => (s === 'pesto' ? 'Pesto' : s === 'whiteGarlic' ? 'Garlic Cream' : s === 'none' ? 'No Sauce' : 'Tomato');
    const sauceLbl = _specHasSplitSauce(spec)
        ? `${fmtSauce(spec.sauceLeft)} (Left) / ${fmtSauce(spec.sauceRight)} (Right)`
        : fmtSauce(spec.sauce || 'tomato');
    const cz = _specCheeseZone(spec);
    const cheeseLbl = cz === 'none' ? 'No Cheese' : (cz === 'leftHalf' ? 'Cheese (Left Half)' : (cz === 'rightHalf' ? 'Cheese (Right Half)' : 'Cheese'));
    const topStr = (spec.toppings || []).length
        ? spec.toppings.map((t) => `${catalogIngredient(t.toppingId)?.shortName || t.toppingId} x${t.targetCount}${t.zone && t.zone !== 'full' ? ` (${formatZoneLabel(t.zone)})` : ''}`).join(', ')
        : 'Cheese Only';
    const sideItem = _order.sideItemId ? catalogSideItem(_order.sideItemId) : null;
    const extras = [];
    if (sideItem) extras.push(`Side: ${sideItem.name}`);
    if (_order.dietaryTag) extras.push(_formatDietaryLabel(_order.dietaryTag));

    _setText(
        'kitchen-ticket-specs',
        `${spec.dough === 'wheat' ? 'Wheat' : 'Classic'} · ${sauceLbl} · ${cheeseLbl} · ${topStr} · ${spec.bakePreference === 'wellDone' ? 'Well-Done' : 'Golden'} · ${spec.targetSlices || 6} slices${extras.length ? ` · ${extras.join(' · ')}` : ''}`
    );
}

function _openRecipeReferenceModal() {
    CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
    _paused = true;
    _pausePatienceFn?.();
    CozyModal.show({
        title: 'Recipe Book',
        icon: '/assets/images/ui/icon_book.webp',
        body: '<div id="kitchen-recipe-book" class="h-72"></div>',
        onClose: () => {
            _paused = false;
            _markDirty(false);
            _resumePatienceFn?.();
        },
    });
    renderRecipeBook(document.getElementById('kitchen-recipe-book'), _activeSpec());
}

async function _onTossPie() {
    if (_boxingAnim || _servingSubmitted) return;
    CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
    const wasPaused = _paused;
    _paused = true;
    _pausePatienceFn?.();
    let ok = false;
    try {
        ok = await CozyModal.confirm({
            title: 'Start Over?',
            message: 'Throw this pizza in the trash and grab fresh dough? (Uses 4 pantry units.)',
            icon: '/assets/images/ui/icon_trash.webp',
            confirmLabel: 'Trash Pizza',
        });
    } finally {
        _paused = wasPaused;
        _resumePatienceFn?.();
        _markDirty(false);
    }
    if (!ok) return;

    _tossedCount++;
    _baseSpend += 4;
    _cancelBaseSpreadAnimation();
    _resetActiveBoardFields();
    syncPantryButtons(getState());
    _stage = 'prep';
    _lastBgKey = '';
    _markDirty();
    CozyAudio.playSfx(AUDIO_PATHS.sfxBoxFold, 0.85);
    CozyNotice.show('Fresh Dough Ready', 'Start fresh on the prep board.', 'info');
    _renderDock();
    _syncTopHud();
    _syncStageMeters();
    _syncGuidedHint();
}

function _onPauseKitchen() {
    if (_servingSubmitted) return;
    CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
    _paused = true;
    _pausePatienceFn?.();

    showPauseModal({
        currentDay: Number(getState().currentDay || 1),
        showDayActions: true,
        onResume: () => {
            _paused = false;
            _markDirty(false);
            _resumePatienceFn?.();
        },
        onRestartDay: () => {
            _paused = false;
            _navigateTo('floor', { fromKitchenResult: { action: 'restart_day' } });
        },
        onExitToMenu: () => {
            _paused = false;
            _navigateTo('floor', { fromKitchenResult: { action: 'exit_menu' } });
        },
    });
}

function _emitBurst(x, y, color, count = 6) {
    for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = 28 + Math.random() * 64;
        _particles.push({
            x,
            y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            radius: 2.5 + Math.random() * 2.5,
            color,
            life: 0.45,
            maxLife: 0.45,
        });
    }
    _markDirty(false);
}

function _easeInOut(t) {
    return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

function _setText(id, val) {
    const el = document.getElementById(id);
    const text = String(val ?? '');
    if (el && el.textContent !== text) el.textContent = text;
}

export function isKitchenActive() {
    return _kitchenActive && !_paused && !_boxingAnim && !_servingSubmitted;
}

export function getKitchenStage() {
    return _stage;
}

export function triggerKitchenShortcut(action, arg = null) {
    if (!_kitchenActive || _paused || _boxingAnim || _servingSubmitted) return false;

    if (action === 'manual') {
        _openKitchenManual();
        return true;
    }
    if (action === 'ticket') {
        document.getElementById('btn-kitchen-ticket')?.click();
        return true;
    }
    if (action === 'recipes') {
        _openRecipeReferenceModal();
        return true;
    }
    if (action === 'cycleStage') {
        const order = ['prep', 'oven', 'sliceAndBox'];
        const cur = _stage === 'toppings' ? 'prep' : _stage;
        const idx = order.indexOf(cur);
        const dir = arg === -1 ? -1 : 1;
        const next = order[(idx + dir + order.length) % order.length];
        _setStage(next);
        CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
        return true;
    }
    if (action === 'binIndex') {
        if (_stage !== 'prep' && _stage !== 'toppings') return false;
        const bins = document.querySelectorAll('#kitchen-top-strip .kitchen-bin');
        const target = bins[Number(arg)];
        if (target) {
            target.click();
            return true;
        }
        return false;
    }
    if (action === 'cheese') {
        document.getElementById('btn-kitchen-cheese-tool')?.click();
        return true;
    }
    if (action === 'spread') {
        if (_stage === 'prep') {
            const btn = document.getElementById('btn-kitchen-milo-coat');
            if (btn) {
                btn.click();
                return true;
            }
        } else if (_stage === 'toppings') {
            const btn = document.getElementById('btn-kitchen-auto-top');
            if (btn) {
                btn.click();
                return true;
            }
        }
        return false;
    }
    if (action === 'clear') {
        if (_stage === 'prep') {
            document.getElementById('btn-kitchen-clear-base')?.click();
            return true;
        }
        if (_stage === 'toppings') {
            document.getElementById('btn-kitchen-undo-top')?.click();
            return true;
        }
        if (_stage === 'sliceAndBox') {
            document.getElementById('btn-kitchen-reset-cuts')?.click();
            return true;
        }
        return false;
    }
    if (action === 'guide') {
        if (_stage === 'toppings') {
            document.getElementById('btn-kitchen-grid')?.click();
            return true;
        }
        return false;
    }
    if (action === 'stoke') {
        if (_stage === 'oven') {
            _stokeOven();
            return true;
        }
        return false;
    }
    if (action === 'deck2') {
        if (_stage === 'oven' && _canUseDoubleOven()) {
            _toggleDoubleOvenDeck();
            return true;
        }
        return false;
    }
    if (action === 'space') {
        if (_stage === 'oven') {
            if (_isBaking) _stopBake();
            else _startBake();
            return true;
        }
        if (_stage === 'sliceAndBox') {
            if (!_perks().automaticCutting && _sliceAngles.length < 4) {
                const cuts = Math.max(1, Math.floor((_activeSpec().targetSlices || 6) / 2));
                const nextIdx = _sliceAngles.length;
                const angle = ((nextIdx * Math.PI) / cuts) % Math.PI;
                if (!_sliceAngles.some((ex) => Math.abs(Math.sin(ex - angle)) <= 0.13)) {
                    _sliceAngles.push(angle);
                    _markDirty(false);
                    _playCutSfx();
                    CozyAudio.haptic(true);
                    _emitBurst(_logicalSize / 2, _logicalSize / 2, '#E7BD8A', 8);
                    _syncSliceControls();
                    _syncGuidedHint();
                    return true;
                }
            }
            return false;
        }
        return false;
    }
    if (action === 'enter') {
        if (_stage === 'prep' || _stage === 'toppings') {
            _setStage('oven');
            return true;
        }
        if (_stage === 'oven' && !_isBaking) {
            _setStage('sliceAndBox');
            return true;
        }
        if (_stage === 'sliceAndBox' && _sliceAngles.length > 0) {
            _onBoxAndServe();
            return true;
        }
        return false;
    }
    return false;
}
