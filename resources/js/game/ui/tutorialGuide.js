import { CozyApi } from '../api.js';
import { AUDIO_PATHS, CozyAudio } from '../audio.js';
import { getStageScale, isGameGateBlocking } from '../fullscreen.js';
import { CozyModal } from './modal.js';
import { getState, persistLocalProgress } from '../store.js';

const TUTORIAL_KEY = 'live_tutorial_v2';
const STAGE_W = 1280;
const STAGE_H = 720;

let _forceReplay = false;
let _activeTarget = null;
let _activeConfig = null;
let _rafId = null;
let _bound = false;

function _ensureBound() {
    if (_bound) return;
    _bound = true;
    document.getElementById('btn-tut-skip')?.addEventListener('click', (e) => {
        e.stopPropagation();
        CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
        dismissTutorialGuide();
    });
}

export function isTutorialGuideEnabled() {
    if (_forceReplay) return true;
    const state = getState();
    const seen = Array.isArray(state.seenTutorials) ? state.seenTutorials : [];
    if (seen.includes(TUTORIAL_KEY)) return false;
    return Number(state.currentDay || 1) === 1 && Number(state.totalOrdersServed || 0) === 0;
}

export function enableTutorialReplay() {
    _forceReplay = true;
    window.dispatchEvent(new CustomEvent('cozy:tutorial-refresh'));
}

export function completeTutorialGuide() {
    _forceReplay = false;
    const state = getState();
    const seen = Array.isArray(state.seenTutorials) ? state.seenTutorials : [];
    if (!seen.includes(TUTORIAL_KEY)) {
        state.seenTutorials = [...seen, TUTORIAL_KEY];
        persistLocalProgress();
        CozyApi.markTutorialSeen(TUTORIAL_KEY).catch(() => {});
    }
    hideTutorialGuide();
}

export function dismissTutorialGuide() {
    completeTutorialGuide();
}

export function hideTutorialGuide() {
    _activeTarget = null;
    _activeConfig = null;
    if (_rafId) {
        cancelAnimationFrame(_rafId);
        _rafId = null;
    }
    document.getElementById('cozy-tutorial-layer')?.classList.add('hidden');
}

export function pointTutorialAt({ selector = null, element = null, title = '', text = '', side = 'auto', padding = 6, scrollContainer = null } = {}) {
    _ensureBound();
    if (!isTutorialGuideEnabled() || CozyModal.isOpen() || isGameGateBlocking()) {
        hideTutorialGuide();
        return;
    }

    const target = element || (selector ? document.querySelector(selector) : null);
    if (!target || !target.isConnected) {
        hideTutorialGuide();
        return;
    }

    const style = window.getComputedStyle(target);
    if (style.display === 'none' || style.visibility === 'hidden') {
        hideTutorialGuide();
        return;
    }

    if (scrollContainer && target.scrollIntoView) {
        const cRect = scrollContainer.getBoundingClientRect();
        const tRect = target.getBoundingClientRect();
        if (tRect.left < cRect.left + 8 || tRect.right > cRect.right - 8) {
            target.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
        }
    }

    _activeTarget = target;
    _activeConfig = { title, text, side, padding };

    const titleEl = document.getElementById('cozy-tut-title');
    const textEl = document.getElementById('cozy-tut-text');
    if (titleEl) {
        titleEl.textContent = title || 'Guide';
        titleEl.classList.toggle('hidden', !title);
    }
    if (textEl) textEl.textContent = text || '';

    document.getElementById('cozy-tutorial-layer')?.classList.remove('hidden');
    _syncPosition();
    if (!_rafId) {
        const loop = () => {
            if (!_activeTarget) {
                _rafId = null;
                return;
            }
            if (!isTutorialGuideEnabled() || CozyModal.isOpen() || isGameGateBlocking() || !_activeTarget.isConnected) {
                hideTutorialGuide();
                return;
            }
            _syncPosition();
            _rafId = requestAnimationFrame(loop);
        };
        _rafId = requestAnimationFrame(loop);
    }
}

function _syncPosition() {
    const root = document.getElementById('cozy-root');
    const layer = document.getElementById('cozy-tutorial-layer');
    const ring = document.getElementById('cozy-tut-ring');
    const pointer = document.getElementById('cozy-tut-pointer');
    const card = document.getElementById('cozy-tut-card');
    if (!root || !layer || !ring || !pointer || !card || !_activeTarget) return;

    const rootRect = root.getBoundingClientRect();
    const targetRect = _activeTarget.getBoundingClientRect();
    if (targetRect.width <= 1 || targetRect.height <= 1) {
        layer.classList.add('hidden');
        return;
    }
    layer.classList.remove('hidden');

    const scale = Math.max(0.15, getStageScale());
    const pad = Number(_activeConfig?.padding ?? 6);
    const x = (targetRect.left - rootRect.left) / scale;
    const y = (targetRect.top - rootRect.top) / scale;
    const w = targetRect.width / scale;
    const h = targetRect.height / scale;
    const cx = x + w * 0.5;
    const cy = y + h * 0.5;

    const rx = Math.max(4, x - pad);
    const ry = Math.max(4, y - pad);
    const rw = Math.min(STAGE_W - rx - 4, w + pad * 2);
    const rh = Math.min(STAGE_H - ry - 4, h + pad * 2);

    ring.style.left = `${rx}px`;
    ring.style.top = `${ry}px`;
    ring.style.width = `${rw}px`;
    ring.style.height = `${rh}px`;

    let side = _activeConfig?.side || 'auto';
    if (side === 'auto') {
        if (w > 260 && h > 260) {
            side = 'left';
        } else if (x > STAGE_W * 0.68) {
            side = 'left';
        } else if (y < STAGE_H * 0.36) {
            side = 'bottom';
        } else if (y + h > STAGE_H * 0.72) {
            side = 'top';
        } else {
            side = 'bottom';
        }
    }

    pointer.dataset.dir = side;
    const cardW = 248;
    const cardH = 84;
    let px = cx;
    let py = cy;
    let cardX = cx - cardW / 2;
    let cardY = ry + rh + 48;

    if (side === 'bottom') {
        px = cx;
        py = ry + rh + 6;
        cardX = cx - cardW / 2;
        cardY = py + 44;
    } else if (side === 'top') {
        px = cx;
        py = ry - 44;
        cardX = cx - cardW / 2;
        cardY = py - cardH - 10;
    } else if (side === 'left') {
        px = rx - 44;
        py = cy - 18;
        cardX = px - cardW - 12;
        cardY = cy - cardH / 2;
    } else {
        px = rx + rw + 6;
        py = cy - 18;
        cardX = px + 44;
        cardY = cy - cardH / 2;
    }

    px = Math.max(12, Math.min(STAGE_W - 48, px));
    py = Math.max(12, Math.min(STAGE_H - 48, py));
    cardX = Math.max(12, Math.min(STAGE_W - cardW - 12, cardX));
    cardY = Math.max(12, Math.min(STAGE_H - cardH - 12, cardY));

    pointer.style.left = `${px}px`;
    pointer.style.top = `${py}px`;
    card.style.left = `${cardX}px`;
    card.style.top = `${cardY}px`;
}
