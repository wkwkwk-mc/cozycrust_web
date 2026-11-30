import { CozyApi } from '../api.js';
import { AUDIO_PATHS, CozyAudio } from '../audio.js';
import { escapeHtml, formatZoneLabel, personalizeText, Sprites } from '../assets.js';
import { applyOrderLocally, isPointInZone, resolveDoneness } from '../localGrader.js';
import { CoverageSampler, drawOvenHeatGauge, drawPizzaBoard } from '../pizzaCanvas.js';
import { renderRecipeBook } from '../ui/recipeBook.js';
import { CozyModal } from '../ui/modal.js';
import { CozyNotice } from '../ui/toast.js';
import { showPauseModal } from '../ui/gameModals.js';
import { catalogCharacter, catalogIngredient, getCatalogs, getState, persistLocalProgress } from '../store.js';

const BASE_BAKE_SPEED = 0.095;
const MAX_TOPPINGS = 44;
const BOX_ANIM_MS = 240;

let _navigateTo = null;

let _order = null;
let _isDelivery = false;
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
let _logicalSize = 300;
let _pointerDown = false;
let _activePointerId = null;
let _peelDragStartY = 0;
let _peelDragOffsetY = 0;
let _lastSpreadSfxMs = 0;
let _lastSizzleMs = 0;

let _rafId = null;
let _lastFrameTs = 0;
let _paused = false;
let _particles = [];
let _ticketOpen = false;

export function initKitchen({ navigateTo }) {
    _navigateTo = navigateTo;

    document.querySelectorAll('.kitchen-stage-tab').forEach((btn) => {
        btn.addEventListener('click', () => {
            if (_boxingAnim || _servingSubmitted) return;
            CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
            _setStage(btn.dataset.kitchenStage);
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
    document.getElementById('btn-kitchen-pause')?.addEventListener('click', _onPauseKitchen);

    const boardSpace = document.getElementById('kitchen-board-stage');
    if (boardSpace) new ResizeObserver(_resizeCanvas).observe(boardSpace);

    const workspace = document.getElementById('kitchen-workspace');
    if (workspace) new ResizeObserver(_resizeBgCanvas).observe(workspace);
}

export function enterKitchen(ctx) {
    _order = ctx?.order || null;
    _isDelivery = Boolean(ctx?.isDelivery);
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
    _boardDirty = true;
    document.getElementById('kitchen-ticket-drawer')?.classList.add('hidden');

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
    _renderTicketDrawer();
    _renderDock();
    _syncTopHud();
    _syncStageMeters();
    _syncGuidedHint();
    _startRaf();
}

export function exitKitchen() {
    _stopRaf();
    _unbindCanvasPointerEvents();
}

function _markDirty() {
    _boardDirty = true;
}

function _warmKitchenAssets() {
    const state = getState();
    const skin = (state.equippedDecor || {}).ovenSkin || 'oven_brick';
    const batch = [
        '/assets/images/kitchen/kitchen_bg_prep.webp',
        '/assets/images/kitchen/kitchen_bg_toppings.webp',
        '/assets/images/kitchen/kitchen_bg_slice.webp',
        `/assets/images/kitchen/kitchen_bg_oven_${skin}_f0.webp`,
        `/assets/images/kitchen/kitchen_bg_oven_${skin}_f1.webp`,
        `/assets/images/kitchen/kitchen_bg_oven_${skin}_f2.webp`,
        `/assets/images/kitchen/kitchen_bg_oven_${skin}_f3.webp`,
    ];
    for (const ingId of state.unlockedIngredients || []) {
        batch.push(`/assets/images/ingredients/${ingId}.webp`);
    }
    const pending = batch.filter((p) => !Sprites.isReady(p));
    if (pending.length > 0) {
        Sprites.preloadBatch(pending, () => {
            _lastBgKey = '';
            _boardDirty = true;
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

function _sauceCoverage() {
    return _sauce === 'none' ? 0 : _sauceSampler.fraction;
}

function _cheeseCoverage() {
    return _cheeseSampler.fraction;
}

function _currentSliceCount() {
    return _sliceAngles.length === 0 ? 1 : _sliceAngles.length * 2;
}

function _ingredientSpend() {
    return _baseSpend + Math.ceil(_toppingSpendUnits / 6);
}

function _inTargetSweetSpot(progress = _bakeProgress, spec = _activeSpec()) {
    const doneness = resolveDoneness(progress, _perks().ovenSweetSpotBonus);
    return spec.bakePreference === 'wellDone' ? doneness === 'wellDone' : doneness === 'golden';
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
    _bakedAtLeastOnce = false;
    _bakeProgress = 0;
    _isBaking = false;
    _burnGuardTriggered = false;
    _sliceAngles = [];
    _activeCutStart = null;
    _activeCutEnd = null;
    _peelDragOffsetY = 0;
    _markDirty();

    if (_perks().autoCoatBaseOnStart) {
        const spec = _activeSpec();
        _dough = spec.dough || 'classic';
        _sauce = spec.sauce || 'tomato';
        const pts = _generateEvenCoatPoints();
        if (_sauce !== 'none') {
            _sauceStrokes = pts.map((p) => ({ ...p }));
            pts.forEach((p) => _sauceSampler.add(p, _sauceCovRadius()));
        }
        if (spec.wantCheese !== false) {
            _cheeseStrokes = pts.map((p) => ({ ...p }));
            pts.forEach((p) => _cheeseSampler.add(p, _cheeseCovRadius()));
        }
    }
}

function _generateEvenCoatPoints() {
    const pts = [{ dx: 0, dy: 0 }];
    const rings = [
        [0.27, 7, 0.0],
        [0.53, 13, 0.24],
        [0.73, 18, 0.11],
    ];
    for (const [r, count, phase] of rings) {
        for (let i = 0; i < count; i++) {
            const a = i * ((2 * Math.PI) / count) + phase;
            pts.push({ dx: Math.cos(a) * r, dy: Math.sin(a) * r });
        }
    }
    return pts;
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

function _setStage(next) {
    if (_stage === next) return;
    if (_isBaking && next !== 'oven') {
        _stopBake();
    }
    _stage = next;
    _peelDragOffsetY = 0;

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
}

function _startBake() {
    _bakedAtLeastOnce = true;
    _isBaking = true;
    _markDirty();
    CozyAudio.playSfx(AUDIO_PATHS.sfxOvenDoor);
    _renderDock();
    _syncStageMeters();
    _syncGuidedHint();
}

function _stopBake() {
    if (!_isBaking) return;
    _isBaking = false;
    _markDirty();
    CozyAudio.playSfx(AUDIO_PATHS.sfxOvenDoor);
    _renderDock();
    _syncStageMeters();
    _syncGuidedHint();
}

function _startRaf() {
    if (_rafId) return;
    _lastFrameTs = performance.now();
    const tick = (now) => {
        if (!_rafId) return;
        try {
            const dt = Math.min(0.05, Math.max(0.001, (now - _lastFrameTs) / 1000));
            _lastFrameTs = now;
            if (!_paused) _update(dt, now);
            _drawBackground(now);
            if (_boardDirty || _isBaking || _boxingAnim || _particles.length > 0 || _activeCutStart !== null) {
                _draw(now);
                _boardDirty = false;
            }
        } catch (err) {
            console.error('[CozyCrust kitchen frame error]', err);
        }
        _rafId = requestAnimationFrame(tick);
    };
    _rafId = requestAnimationFrame(tick);
}

function _stopRaf() {
    if (_rafId) {
        cancelAnimationFrame(_rafId);
        _rafId = null;
    }
}

function _update(dt, now) {
    const perks = _perks();
    const speed = BASE_BAKE_SPEED * Number(perks.ovenSpeedMultiplier || 1.0);

    if (_isBaking && !_boxingAnim) {
        _bakeProgress = Math.min(1.06, _bakeProgress + speed * dt);
        _boardDirty = true;

        if (perks.ovenBurnGuard && !_burnGuardTriggered && _inTargetSweetSpot(_bakeProgress, _activeSpec())) {
            _burnGuardTriggered = true;
            _isBaking = false;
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
            deckEl.textContent = `Rack 2: Pizza ${_parkedPizza.pizzaIndex + 1} (${Math.round(_secondaryBakeProgress * 100)}%) - Swap`;
        }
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

    if (_stage === 'prep') {
        path = '/assets/images/kitchen/kitchen_bg_prep.webp';
        fallback = path;
        frameKey = `prep|${_bgCssW}|${_bgCssH}`;
    } else if (_stage === 'toppings') {
        path = '/assets/images/kitchen/kitchen_bg_toppings.webp';
        fallback = path;
        frameKey = `top|${_bgCssW}|${_bgCssH}`;
    } else if (_stage === 'sliceAndBox') {
        path = '/assets/images/kitchen/kitchen_bg_slice.webp';
        fallback = path;
        frameKey = `slice|${_bgCssW}|${_bgCssH}`;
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
        const ovenScale = _isBaking ? 0.68 : 0.78;
        scaleX = ovenScale;
        scaleY = ovenScale;
        offsetY = (_isBaking ? size * 0.05 : size * 0.09) + _peelDragOffsetY;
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

    drawPizzaBoard(_ctx, size, {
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
        showBoardMat: _stage !== 'oven' && !_boxingAnim,
        showZoneGuides: _stage === 'toppings' && _showZoneGuides,
        particles: _particles,
        scaleX,
        scaleY,
        offsetY,
    });

    if (_stage === 'oven') {
        const heatCanvas = document.getElementById('kitchen-heat-gauge-canvas');
        if (heatCanvas) {
            drawOvenHeatGauge(
                heatCanvas,
                _bakeProgress,
                _activeSpec().bakePreference || 'regular',
                Boolean(perks.ovenBurnGuard),
                Number(perks.ovenSweetSpotBonus || 0)
            );
        }
    }
}

function _resizeBgCanvas() {
    if (!_bgCanvas || !_bgCtx) return;
    const parent = _bgCanvas.parentElement;
    if (!parent?.clientWidth || !parent.clientHeight) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    _bgCssW = parent.clientWidth;
    _bgCssH = parent.clientHeight;
    _bgCanvas.width = Math.round(_bgCssW * dpr);
    _bgCanvas.height = Math.round(_bgCssH * dpr);
    _bgCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    _lastBgKey = '';
    _drawBackground(performance.now());
}

function _resizeCanvas() {
    if (!_canvas || !_ctx) return;
    const parent = _canvas.parentElement;
    if (!parent?.clientWidth || !parent.clientHeight) return;
    const size = Math.max(1, Math.min(parent.clientWidth, parent.clientHeight) - 8);
    const dpr = Math.min(2, window.devicePixelRatio || 1);

    _logicalSize = size;
    _canvas.style.width = `${size}px`;
    _canvas.style.height = `${size}px`;
    _canvas.width = Math.round(size * dpr);
    _canvas.height = Math.round(size * dpr);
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
        _addSpreadPoint(pos);
    } else if (_stage === 'toppings') {
        _placeSingleTopping(pos);
    } else if (_stage === 'oven') {
        _peelDragStartY = pos.y;
        _peelDragOffsetY = 0;
    } else if (_stage === 'sliceAndBox') {
        if (!_perks().automaticCutting) {
            _activeCutStart = pos;
            _activeCutEnd = pos;
            _markDirty();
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
        _markDirty();
    } else if (_stage === 'sliceAndBox') {
        if (_activeCutStart) {
            _activeCutEnd = pos;
            _markDirty();
        }
    }
}

function _onPointerUp(e) {
    if (!_pointerDown || e.pointerId !== _activePointerId) return;
    _pointerDown = false;
    try { _canvas.releasePointerCapture(e.pointerId); } catch (_) {}

    if (_stage === 'oven') {
        const drag = _peelDragOffsetY;
        _peelDragOffsetY = 0;
        _markDirty();
        if (!_isBaking && drag <= -22) _startBake();
        else if (_isBaking && drag >= 22) _stopBake();
    } else if (_stage === 'sliceAndBox') {
        _finishSliceCut();
        _markDirty();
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

    const cx = _logicalSize / 2;
    const cy = _logicalSize / 2;
    const radius = _logicalSize * 0.43;
    const rawX = (pos.x - cx) / radius;
    const rawY = (pos.y - cy) / radius;
    const dist = Math.hypot(rawX, rawY);
    if (dist > 0.88) return;

    const scale = dist > 0.81 ? 0.81 / dist : 1;
    const norm = { dx: rawX * scale, dy: rawY * scale };

    const list = _baseTool === 'sauce' ? _sauceStrokes : _cheeseStrokes;
    const last = list[list.length - 1];
    if (last && Math.hypot(last.dx - norm.dx, last.dy - norm.dy) < 0.068) return;
    if (list.length >= 180) return;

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
    const rotation = (((_toppings.length * 53) % 360) * Math.PI) / 180;
    _toppings.push({ toppingId: _selectedToppingId, nx, ny, rotation });
    _toppingSpendUnits += Number(ing?.costPerPortion ?? 4);
    _markDirty();

    const spritePath = `assets/images/ingredients/${_selectedToppingId}.webp`;
    if (!Sprites.isReady(spritePath)) {
        Sprites.load(spritePath).then(() => _markDirty()).catch(() => {});
    }

    _emitBurst(pos.x, pos.y, '#FFF8DC', 5);
    CozyAudio.playSfx(AUDIO_PATHS.sfxToppingPop);
    CozyAudio.haptic(false);

    const undoBtn = document.getElementById('btn-kitchen-undo-top');
    if (undoBtn) undoBtn.disabled = false;

    _renderToppingsChecklist();
    _syncGuidedHint();
}

function _applyToppingBuddy(toppingId, zone) {
    const state = getState();
    if (!(state.unlockedToppingBuddies || []).includes(toppingId)) return;

    const existingCount = _toppings.filter(
        (t) => t.toppingId === toppingId && isPointInZone(t.nx, t.ny, zone)
    ).length;
    const targetCount = 6;
    if (existingCount >= targetCount) return;

    const isLeft = zone === 'leftHalf';
    const isRight = zone === 'rightHalf';
    const centerX = isLeft ? -0.32 : (isRight ? 0.32 : 0);
    const radiusX = isLeft || isRight ? 0.20 : 0.49;
    const radiusY = 0.49;
    const ing = catalogIngredient(toppingId);

    for (let i = existingCount; i < targetCount; i++) {
        if (_toppings.length >= MAX_TOPPINGS) break;
        const a = (i * 2 * Math.PI) / targetCount;
        const ox = Math.min(0.72, Math.max(-0.72, centerX + radiusX * Math.cos(a)));
        const oy = Math.min(0.72, Math.max(-0.72, radiusY * Math.sin(a)));
        const rot = (((i * 57 + toppingId.length * 19) % 360) * Math.PI) / 180;
        _toppings.push({ toppingId, nx: ox, ny: oy, rotation: rot });
        _toppingSpendUnits += Number(ing?.costPerPortion ?? 4);
        _emitBurst(_logicalSize / 2 + ox * _logicalSize * 0.45, _logicalSize / 2 + oy * _logicalSize * 0.45, '#F3CC8B', 3);
    }

    _markDirty();
    const undoBtn = document.getElementById('btn-kitchen-undo-top');
    if (undoBtn) undoBtn.disabled = _toppings.length === 0;

    CozyAudio.playSfx(AUDIO_PATHS.sfxToppingPop);
    CozyAudio.haptic(true);
    _renderToppingsChecklist();
    _syncGuidedHint();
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
            _markDirty();
            _playCutSfx();
            CozyAudio.haptic(true);
            _emitBurst(cx, cy, '#E7BD8A', 8);
            _renderDock();
            _syncGuidedHint();
        }
    }
}

function _playCutSfx() {
    const d = resolveDoneness(_bakeProgress, _perks().ovenSweetSpotBonus);
    const crispy = d === 'golden' || d === 'wellDone';
    CozyAudio.playSfx(crispy ? AUDIO_PATHS.sfxSliceCrunch : AUDIO_PATHS.sfxSliceCut, 0.9);
}

function _renderDock() {
    const body = document.getElementById('kitchen-dock-body');
    const footer = document.getElementById('kitchen-dock-footer');
    if (!body || !footer) return;
    body.innerHTML = '';
    footer.innerHTML = '';

    if (_stage === 'prep') _renderPrepDock(body, footer);
    else if (_stage === 'toppings') _renderToppingsDock(body, footer);
    else if (_stage === 'oven') _renderOvenDock(body, footer);
    else if (_stage === 'sliceAndBox') _renderSliceDock(body, footer);
}

function _renderPrepDock(body, footer) {
    const perks = _perks();
    body.innerHTML = `
        <div class="text-xs font-black text-[#3A2E34]">Dough</div>
        <div class="kitchen-topping-grid">
            <button type="button" data-dough="classic" class="cozy-btn ${_dough === 'classic' ? 'cozy-btn-terracotta' : 'cozy-btn-cream'} py-2 flex-col text-xs">
                <img src="/assets/images/ingredients/dough_classic.webp" alt="" class="w-8 h-8 object-contain">
                <span>Classic</span>
            </button>
            <button type="button" data-dough="wheat" class="cozy-btn ${_dough === 'wheat' ? 'cozy-btn-terracotta' : 'cozy-btn-cream'} py-2 flex-col text-xs">
                <img src="/assets/images/ingredients/dough_wheat.webp" alt="" class="w-8 h-8 object-contain">
                <span>Wheat</span>
            </button>
        </div>

        <div class="text-xs font-black text-[#3A2E34] pt-1">Sauce &amp; Cheese</div>
        <div class="kitchen-topping-grid">
            <button type="button" data-sauce="tomato" class="cozy-btn ${_baseTool === 'sauce' && _sauce === 'tomato' ? 'cozy-btn-terracotta' : 'cozy-btn-cream'} py-2 flex-col text-xs">
                <img src="/assets/images/ingredients/bowl_tomato.webp" alt="" class="w-8 h-8 object-contain">
                <span>Tomato</span>
            </button>
            <button type="button" data-sauce="pesto" class="cozy-btn ${_baseTool === 'sauce' && _sauce === 'pesto' ? 'cozy-btn-terracotta' : 'cozy-btn-cream'} py-2 flex-col text-xs">
                <img src="/assets/images/ingredients/bowl_pesto.webp" alt="" class="w-8 h-8 object-contain">
                <span>Pesto</span>
            </button>
            <button type="button" data-sauce="whiteGarlic" class="cozy-btn ${_baseTool === 'sauce' && _sauce === 'whiteGarlic' ? 'cozy-btn-terracotta' : 'cozy-btn-cream'} py-2 flex-col text-xs">
                <img src="/assets/images/ingredients/bowl_garlic.webp" alt="" class="w-8 h-8 object-contain">
                <span>Garlic</span>
            </button>
            <button type="button" id="btn-kitchen-cheese-tool" class="cozy-btn ${_baseTool === 'cheese' ? 'cozy-btn-butter' : 'cozy-btn-cream'} py-2 flex-col text-xs">
                <img src="/assets/images/ingredients/bowl_cheese.webp" alt="" class="w-8 h-8 object-contain">
                <span>Cheese</span>
            </button>
        </div>
    `;

    body.querySelectorAll('[data-dough]').forEach((btn) => {
        btn.addEventListener('click', () => {
            _dough = btn.dataset.dough;
            _markDirty();
            _emitBurst(_logicalSize / 2, _logicalSize / 2, '#FAF4EA', 8);
            CozyAudio.playSfx(AUDIO_PATHS.sfxDoughPat);
            CozyAudio.haptic(false);
            _renderDock();
        });
    });

    body.querySelectorAll('[data-sauce]').forEach((btn) => {
        btn.addEventListener('click', () => {
            _baseTool = 'sauce';
            _sauce = btn.dataset.sauce;
            _markDirty();
            CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
            _renderDock();
            _syncStageMeters();
            _syncGuidedHint();
        });
    });

    document.getElementById('btn-kitchen-cheese-tool')?.addEventListener('click', () => {
        _baseTool = 'cheese';
        CozyAudio.playSfx(AUDIO_PATHS.sfxCheeseSprinkle, 0.65);
        _renderDock();
        _syncGuidedHint();
    });

    footer.innerHTML = `
        <div class="flex gap-1.5">
            ${perks.canQuickCoatBase ? '<button type="button" id="btn-kitchen-milo-coat" class="cozy-btn cozy-btn-sage px-3 py-2 text-xs">Spread</button>' : ''}
            <button type="button" id="btn-kitchen-clear-base" class="cozy-btn cozy-btn-cream px-3 py-2 text-xs">Clear</button>
            <button type="button" id="btn-kitchen-to-toppings" class="cozy-btn cozy-btn-terracotta flex-1 py-2 text-xs sm:text-sm">Toppings &rarr;</button>
        </div>
    `;

    document.getElementById('btn-kitchen-milo-coat')?.addEventListener('click', () => {
        const pts = _generateEvenCoatPoints();
        if (_baseTool === 'sauce') {
            _sauceStrokes = pts;
            _sauceSampler.clear();
            pts.forEach((p) => _sauceSampler.add(p, _sauceCovRadius()));
            CozyAudio.playSfx(AUDIO_PATHS.sfxSauceSpread);
        } else {
            _cheeseStrokes = pts;
            _cheeseSampler.clear();
            pts.forEach((p) => _cheeseSampler.add(p, _cheeseCovRadius()));
            CozyAudio.playSfx(AUDIO_PATHS.sfxCheeseSprinkle);
        }
        _markDirty();
        _syncStageMeters();
        _syncGuidedHint();
    });

    document.getElementById('btn-kitchen-clear-base')?.addEventListener('click', () => {
        CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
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

    document.getElementById('btn-kitchen-to-toppings')?.addEventListener('click', () => {
        CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
        _setStage('toppings');
    });
}

function _renderToppingsDock(body, footer) {
    const state = getState();
    const unlockedSet = new Set(state.unlockedIngredients || ['pepperoni', 'mushroom', 'basil']);
    const buddiesSet = new Set(state.unlockedToppingBuddies || []);
    const ingredients = (getCatalogs().ingredients || []).filter((i) => unlockedSet.has(i.id));
    const selectedIng = catalogIngredient(_selectedToppingId);
    const hasSelectedBuddy = buddiesSet.has(_selectedToppingId);

    body.innerHTML = `
        <div id="kitchen-topping-checklist" class="hidden cozy-card-flat bg-[#EAF4EE] p-2 text-[11px] font-black"></div>
        <div class="kitchen-topping-grid">
            ${ingredients.map((ing) => {
                const selected = ing.id === _selectedToppingId;
                const hasBuddy = buddiesSet.has(ing.id);
                return `
                    <button type="button" data-topping-id="${escapeHtml(ing.id)}"
                        class="relative cozy-btn ${selected ? 'cozy-btn-terracotta' : 'cozy-btn-cream'} py-2 px-1.5 flex-col text-[11px] leading-tight">
                        ${hasBuddy ? '<span class="absolute top-0.5 right-1 text-[10px]">★</span>' : ''}
                        <img src="/${escapeHtml(ing.assetPath)}" alt="" class="w-8 h-8 object-contain">
                        <span class="truncate max-w-full">${escapeHtml(ing.shortName || ing.name)}</span>
                    </button>`;
            }).join('')}
        </div>
    `;

    body.querySelectorAll('[data-topping-id]').forEach((btn) => {
        btn.addEventListener('click', () => {
            _selectedToppingId = btn.dataset.toppingId;
            CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
            _renderDock();
        });
    });

    _renderToppingsChecklist();

    // Helper bar is pinned right above the Guide / Undo / To Oven row so the player never has to scroll for it
    footer.innerHTML = `
        ${hasSelectedBuddy ? `
            <div id="kitchen-buddy-pinned" class="cozy-card-flat bg-[#FFF6DC] p-2 space-y-1.5">
                <div class="text-[10px] font-black text-[#7A3920] truncate">★ ${escapeHtml(selectedIng?.shortName || selectedIng?.name || 'Topping')} Quick-Place</div>
                <div class="grid grid-cols-3 gap-1.5">
                    <button type="button" data-buddy-zone="full" class="cozy-btn cozy-btn-sage py-1.5 text-[11px]">Whole</button>
                    <button type="button" data-buddy-zone="leftHalf" class="cozy-btn cozy-btn-butter py-1.5 text-[11px]">Left Half</button>
                    <button type="button" data-buddy-zone="rightHalf" class="cozy-btn cozy-btn-butter py-1.5 text-[11px]">Right Half</button>
                </div>
            </div>` : ''}
        <div class="flex gap-1.5">
            <button type="button" id="btn-kitchen-grid" class="cozy-btn ${_showZoneGuides ? 'cozy-btn-butter' : 'cozy-btn-cream'} px-2.5 py-2 text-xs">Guide</button>
            <button type="button" id="btn-kitchen-undo-top" class="cozy-btn cozy-btn-cream px-2.5 py-2 text-xs" ${_toppings.length === 0 ? 'disabled' : ''}>Undo</button>
            <button type="button" id="btn-kitchen-to-oven" class="cozy-btn cozy-btn-terracotta flex-1 py-2 text-xs sm:text-sm">To Oven &rarr;</button>
        </div>
    `;

    footer.querySelectorAll('[data-buddy-zone]').forEach((btn) => {
        btn.addEventListener('click', () => {
            _applyToppingBuddy(_selectedToppingId, btn.dataset.buddyZone);
        });
    });

    document.getElementById('btn-kitchen-grid')?.addEventListener('click', () => {
        _showZoneGuides = !_showZoneGuides;
        _markDirty();
        _renderDock();
    });
    document.getElementById('btn-kitchen-undo-top')?.addEventListener('click', () => {
        if (_toppings.length === 0) return;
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
}

function _renderToppingsChecklist() {
    const el = document.getElementById('kitchen-topping-checklist');
    if (!el) return;

    const rules = _activeSpec().toppings || [];
    if (!_perks().showLiveToppingCounts || rules.length === 0) {
        el.classList.add('hidden');
        return;
    }

    el.classList.remove('hidden');
    el.innerHTML = rules.map((r) => {
        const count = _toppings.filter(
            (t) => t.toppingId === r.toppingId && isPointInZone(t.nx, t.ny, r.zone || 'full')
        ).length;
        const ing = catalogIngredient(r.toppingId);
        const side = r.zone && r.zone !== 'full' ? ` (${formatZoneLabel(r.zone)})` : '';
        const satisfied = count === r.targetCount;
        return `<span class="inline-block mr-2 ${satisfied ? 'text-[#2D5940]' : 'text-[#3A2E34]'}">${escapeHtml((ing?.shortName || r.toppingId) + side)} ${count}/${r.targetCount}</span>`;
    }).join('');
}

function _renderOvenDock(body, footer) {
    const perks = _perks();
    const pref = _activeSpec().bakePreference || 'regular';
    const sweet = _inTargetSweetSpot();

    body.innerHTML = `
        <div class="flex items-center justify-between">
            <span class="text-sm font-black text-[#3A2E34]">Brick Oven</span>
            <span id="kitchen-pull-badge" class="${sweet ? '' : 'hidden'} px-2.5 py-0.5 rounded-lg bg-[#81B29A] text-white border border-[#3A2E34] text-[10px] font-black">READY!</span>
        </div>
        <p class="text-xs font-bold text-[#4B4756]">
            ${pref === 'wellDone' ? 'Goal: Well-Done (Upper Green Zone)' : 'Goal: Golden Crust (Green Zone)'}
        </p>
        <p class="text-[11px] font-bold text-[#A76A36]">
            Swipe up on the pizza to bake, or swipe down to take it out.
        </p>
        ${perks.ovenBurnGuard ? `
            <div class="cozy-card-flat ${_burnGuardTriggered ? 'bg-[#F3CC8B]' : 'bg-[#EAF4EE]'} px-2.5 py-2 text-[11px] font-black text-[#2D5940]">
                ${_burnGuardTriggered ? 'Gino paused the oven right on target!' : 'Gino Oven Guard is active.'}
            </div>` : ''}
        ${_canUseDoubleOven() ? `
            <button type="button" id="btn-kitchen-deck2" class="cozy-btn cozy-btn-butter w-full px-2.5 py-2 text-xs">
                <img src="/assets/images/ui/upgrade_double_oven.webp" alt="" class="w-4 h-4">
                <span id="kitchen-deck2-label" class="truncate">
                    ${_parkedPizza ? `Rack 2: Pizza ${_parkedPizza.pizzaIndex + 1} (${Math.round(_secondaryBakeProgress * 100)}%) - Swap` : 'Move to Rack 2 & Make Next'}
                </span>
            </button>` : ''}
    `;

    document.getElementById('btn-kitchen-deck2')?.addEventListener('click', _toggleDoubleOvenDeck);

    footer.innerHTML = `
        <button type="button" id="btn-kitchen-oven-toggle" class="cozy-btn ${_isBaking ? 'cozy-btn-butter' : 'cozy-btn-terracotta'} w-full py-2.5 text-xs sm:text-sm">
            <img src="/assets/images/ui/icon_flame.webp" alt="" class="w-4 h-4">
            <span>${_isBaking ? 'Take Out of Oven' : (_bakedAtLeastOnce ? 'Bake Longer' : 'Put In Oven')}</span>
        </button>
        <button type="button" id="btn-kitchen-to-slice" class="cozy-btn cozy-btn-sage w-full py-2 text-xs sm:text-sm" ${_isBaking ? 'disabled' : ''}>
            Go to Cutting Board &rarr;
        </button>
    `;

    document.getElementById('btn-kitchen-oven-toggle')?.addEventListener('click', () => {
        if (_isBaking) _stopBake();
        else _startBake();
    });
    document.getElementById('btn-kitchen-to-slice')?.addEventListener('click', () => {
        CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
        _setStage('sliceAndBox');
    });
}

function _renderSliceDock(body, footer) {
    const perks = _perks();
    const spec = _activeSpec();
    const hasMore = _completedByIndex && (Object.keys(_completedByIndex).length + 1 < (_order?.pizzas || []).length);
    const curSlices = _currentSliceCount();
    const targetSlices = Number(spec.targetSlices || 6);

    body.innerHTML = `
        <div class="flex items-center gap-1.5">
            <img src="/assets/images/ingredients/tool_cutter.webp" alt="" class="w-5 h-5">
            <span class="text-sm font-black text-[#3A2E34]">Cut &amp; Box</span>
        </div>
        <p class="text-xs font-bold text-[#4B4756] leading-snug">
            ${perks.automaticCutting
                ? `Ada cut this pizza into ${curSlices} neat slices.`
                : 'Swipe straight across the center to slice.'}
        </p>
        <div class="cozy-card-flat bg-[#FAF4EA] px-3 py-2.5 flex items-center justify-between text-sm font-black">
            <span>Slices</span>
            <span class="${curSlices === targetSlices ? 'text-[#568971]' : 'text-[#C0583D]'}">${curSlices} / ${targetSlices}</span>
        </div>
        ${!perks.automaticCutting && _sliceAngles.length > 0 ? `
            <button type="button" id="btn-kitchen-reset-cuts" class="cozy-btn cozy-btn-cream w-full py-2 text-xs" ${_boxingAnim || _servingSubmitted ? 'disabled' : ''}>Reset Slices</button>` : ''}
    `;

    document.getElementById('btn-kitchen-reset-cuts')?.addEventListener('click', () => {
        if (_boxingAnim || _servingSubmitted) return;
        _sliceAngles = [];
        _markDirty();
        CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
        _renderDock();
    });

    footer.innerHTML = `
        <button type="button" id="btn-kitchen-box-serve" class="cozy-btn cozy-btn-sage w-full py-3 text-xs sm:text-sm" ${_sliceAngles.length === 0 || _boxingAnim || _servingSubmitted ? 'disabled' : ''}>
            <img src="/assets/images/ui/icon_pizza.webp" alt="" class="w-4 h-4">
            <span>${_servingSubmitted ? 'Serving...' : (hasMore ? 'Box & Next Pizza' : 'Box & Serve!')}</span>
        </button>
    `;

    document.getElementById('btn-kitchen-box-serve')?.addEventListener('click', _onBoxAndServe);
}

async function _onBoxAndServe() {
    if (_boxingAnim || _servingSubmitted || _sliceAngles.length === 0) return;

    const totalPies = (_order?.pizzas || []).length;
    const isFinalPizza = Object.keys(_completedByIndex).length + 1 >= totalPies;

    _boxingAnim = true;
    _boxAnimStart = performance.now();
    _markDirty();

    const currentBuilt = {
        dough: _dough,
        sauce: _sauce,
        sauceStrokes: _sauceStrokes,
        cheeseStrokes: _cheeseStrokes,
        toppings: _toppings,
        bakeProgress: _bakeProgress,
        sliceCount: _currentSliceCount(),
    };

    let orderPromise = null;
    let localResolution = null;
    let builtPizzasFinal = null;
    let finalSpend = 0;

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

        // 0ms local grading & state progression so handoff is completely instant even offline
        localResolution = applyOrderLocally(getState(), {
            order: _order,
            builtPizzas: builtPizzasFinal,
            patienceRemainingRatio: patienceAtServe,
            ingredientSpend: finalSpend,
            isDelivery: _isDelivery,
        });
        persistLocalProgress();

        // Sync in the background (automatically queues if offline)
        orderPromise = CozyApi.completeOrder({
            submissionId,
            order: _order,
            builtPizzas: builtPizzasFinal,
            patienceRemainingRatio: patienceAtServe,
            ingredientSpend: finalSpend,
            isDelivery: _isDelivery,
        }).then(
            (data) => ({ ok: true, data }),
            (error) => ({ ok: false, error })
        );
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
            builtPizzas: builtPizzasFinal,
            ingredientSpend: finalSpend,
            tossedCount: _tossedCount,
            localResolution,
            orderPromise,
        },
    });
}

function _syncTopHud() {
    const totalPies = (_order?.pizzas || []).length;
    _setText('kitchen-pie-badge', `Pizza ${_activePizzaIndex + 1}/${totalPies}`);

    const feverPill = document.getElementById('kitchen-fever-pill');
    if (feverPill) feverPill.classList.toggle('hidden', !_perks().isComboFever);

    document.querySelectorAll('.kitchen-stage-tab').forEach((btn) => {
        const active = btn.dataset.kitchenStage === _stage;
        btn.className = `kitchen-stage-tab cozy-btn ${active ? 'cozy-btn-terracotta' : 'cozy-btn-cream'} py-1.5 text-xs`;
    });
}

function _syncStageMeters() {
    const ovenMeter = document.getElementById('kitchen-oven-meter');
    const baseMeters = document.getElementById('kitchen-base-meters');
    if (ovenMeter) ovenMeter.classList.toggle('hidden', _stage !== 'oven');
    if (baseMeters) baseMeters.classList.toggle('hidden', _stage === 'oven');

    const saucePct = Math.round(_sauceCoverage() * 100);
    const cheesePct = Math.round(_cheeseCoverage() * 100);
    _setText('kitchen-sauce-pct', `${saucePct}%`);
    _setText('kitchen-cheese-pct', `${cheesePct}%`);

    const sBar = document.getElementById('kitchen-sauce-bar');
    if (sBar) sBar.style.width = `${saucePct}%`;
    const cBar = document.getElementById('kitchen-cheese-bar');
    if (cBar) cBar.style.width = `${cheesePct}%`;

    if (_stage === 'oven') _syncOvenPanelLive();
}

function _syncOvenPanelLive() {
    const doneness = resolveDoneness(_bakeProgress, _perks().ovenSweetSpotBonus);
    const labels = {
        raw: 'Raw Dough',
        underbaked: 'Warming Up',
        golden: 'Golden Crisp ✓',
        wellDone: 'Crispy Well-Done ✓',
        burnt: 'Burnt!',
    };
    _setText('kitchen-doneness-label', labels[doneness] || 'Baking');
    _setText('kitchen-bake-target-label', (_activeSpec().bakePreference === 'wellDone') ? 'Goal: Well-Done' : 'Goal: Golden');

    const badge = document.getElementById('kitchen-pull-badge');
    if (badge) badge.classList.toggle('hidden', !_inTargetSweetSpot());
}

function _syncGuidedHint() {
    const state = getState();
    const guide = document.getElementById('kitchen-hand-guide');
    const lbl = document.getElementById('kitchen-hand-label');
    if (!guide || !lbl) return;

    const showFirstOrderGuide = Number(state.currentDay || 1) === 1 && Number(state.totalOrdersServed || 0) === 0 && !_boxingAnim;
    if (!showFirstOrderGuide) {
        guide.classList.add('hidden');
        return;
    }

    let hint = '';
    if (_stage === 'prep') {
        if (_sauceCoverage() < 0.88) hint = 'Drag to spread sauce!';
        else if (_cheeseCoverage() < 0.88) hint = _baseTool === 'cheese' ? 'Drag to spread cheese!' : 'Tap Cheese on the right!';
    } else if (_stage === 'toppings' && (_activeSpec().toppings || []).length > 0 && _toppings.length < 3) {
        hint = 'Tap the pizza to add toppings!';
    } else if (_stage === 'oven' && _isBaking && _inTargetSweetSpot()) {
        hint = 'Take it out of the oven now!';
    } else if (_stage === 'sliceAndBox' && _currentSliceCount() !== Number(_activeSpec().targetSlices || 6)) {
        hint = 'Swipe across the center to slice!';
    }

    if (hint) {
        lbl.textContent = hint;
        guide.classList.remove('hidden');
    } else {
        guide.classList.add('hidden');
    }
}

function _renderTicketDrawer() {
    if (!_order) return;
    const state = getState();
    const char = catalogCharacter(_order.characterId);
    const spec = _activeSpec();
    _setText('kitchen-ticket-customer', `${char.name} — Pizza ${_activePizzaIndex + 1}/${(_order.pizzas || []).length}`);
    _setText('kitchen-ticket-text', personalizeText(_showHintDetails ? (_order.clarifyLine || _order.orderLine) : _order.orderLine, state));

    const sauceLbl = spec.sauce === 'pesto' ? 'Pesto' : spec.sauce === 'whiteGarlic' ? 'Garlic Cream' : spec.sauce === 'none' ? 'No Sauce' : 'Tomato';
    const topStr = (spec.toppings || []).length
        ? spec.toppings.map((t) => `${catalogIngredient(t.toppingId)?.shortName || t.toppingId} x${t.targetCount}${t.zone && t.zone !== 'full' ? ` (${formatZoneLabel(t.zone)})` : ''}`).join(', ')
        : 'Cheese Only';

    _setText(
        'kitchen-ticket-specs',
        `${spec.dough === 'wheat' ? 'Wheat' : 'Classic'} · ${sauceLbl} · ${spec.wantCheese === false ? 'No Cheese' : 'Cheese'} · ${topStr} · ${spec.bakePreference === 'wellDone' ? 'Well-Done' : 'Golden'} · ${spec.targetSlices || 6} slices`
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
            _resumePatienceFn?.();
        },
    });
    renderRecipeBook(document.getElementById('kitchen-recipe-book'), _activeSpec());
}

async function _onTossPie() {
    if (_boxingAnim || _servingSubmitted) return;
    CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
    const ok = await CozyModal.confirm({
        title: 'Start Over?',
        message: 'Throw this pizza in the trash and grab fresh dough? (Costs 4 coins.)',
        icon: '/assets/images/ui/icon_trash.webp',
        confirmLabel: 'Trash Pizza',
    });
    if (!ok) return;

    _tossedCount++;
    _baseSpend += 4;
    _resetActiveBoardFields();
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
    _markDirty();
}

function _easeInOut(t) {
    return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

function _setText(id, val) {
    const el = document.getElementById(id);
    if (el) el.textContent = String(val ?? '');
}