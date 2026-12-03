import { AUDIO_PATHS, CozyAudio } from './audio.js';

const EXPAND_ICON = `<svg viewBox="0 0 24 24" class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/></svg>`;
const EXIT_ICON = `<svg viewBox="0 0 24 24" class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 14h6v6"/><path d="M20 10h-6V4"/><path d="M14 10l7-7"/><path d="M3 21l7-7"/></svg>`;

export const STAGE_WIDTH = 1280;
export const STAGE_HEIGHT = 720;

let _initialized = false;
let _stageInitialized = false;
let _stageScale = 1;
let _fullscreenEnforced = false;
let _enteringFullscreen = false;
let _gateBlocked = false;

export function getStageScale() {
    return _stageScale;
}

export function isGameGateBlocking() {
    return _gateBlocked;
}

export function isFullscreen() {
    return Boolean(
        document.fullscreenElement
        || document.webkitFullscreenElement
        || document.mozFullScreenElement
        || document.msFullscreenElement
    );
}

export function isFullscreenSupported() {
    const el = document.documentElement;
    return Boolean(
        el?.requestFullscreen
        || el?.webkitRequestFullscreen
        || el?.mozRequestFullScreen
        || el?.msRequestFullscreen
    );
}

function _isPortraitMobileOrSmall() {
    const vw = window.visualViewport?.width || window.innerWidth || STAGE_WIDTH;
    const vh = window.visualViewport?.height || window.innerHeight || STAGE_HEIGHT;
    if (vh <= vw) return false;
    const isCoarse = Boolean(window.matchMedia?.('(pointer: coarse)').matches);
    return isCoarse || vw < 900;
}

export function updateStageScale() {
    const shell = document.getElementById('app-shell');
    const vw = shell?.clientWidth || window.visualViewport?.width || window.innerWidth || STAGE_WIDTH;
    const vh = shell?.clientHeight || window.visualViewport?.height || window.innerHeight || STAGE_HEIGHT;
    const cs = shell ? getComputedStyle(shell) : null;
    const padX = cs ? (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0) : 0;
    const padY = cs ? (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0) : 0;
    const availW = Math.max(1, vw - padX);
    const availH = Math.max(1, vh - padY);

    const scale = Math.min(availW / STAGE_WIDTH, availH / STAGE_HEIGHT);
    _stageScale = Number.isFinite(scale) && scale > 0 ? scale : 1;
    document.documentElement.style.setProperty('--cozy-stage-scale', _stageScale.toFixed(5));
    window.dispatchEvent(new CustomEvent('cozy:stage-resize', { detail: { scale: _stageScale } }));
}

export function syncViewportGates() {
    const appShell = document.getElementById('app-shell');
    const fsGate = document.getElementById('fullscreen-gate');
    const rotateGate = document.getElementById('rotate-gate');

    const needFullscreen = _fullscreenEnforced && !_enteringFullscreen && isFullscreenSupported() && !isFullscreen();
    const needRotate = !needFullscreen && _isPortraitMobileOrSmall();
    const blocked = needFullscreen || needRotate;

    fsGate?.classList.toggle('hidden', !needFullscreen);
    rotateGate?.classList.toggle('hidden', !needRotate);
    appShell?.classList.toggle('cozy-gate-hidden', blocked);
    if (appShell) {
        appShell.setAttribute('aria-hidden', blocked ? 'true' : 'false');
    }

    if (blocked) {
        // Ensure no top-layer <dialog> peeks above the fullscreen/rotate gate.
        document.querySelectorAll('dialog[open]').forEach((dlg) => {
            try {
                dlg.close();
            } catch (_) {}
        });
    }

    if (blocked !== _gateBlocked) {
        _gateBlocked = blocked;
        window.dispatchEvent(new CustomEvent('cozy:gate-change', {
            detail: { blocked, needFullscreen, needRotate },
        }));
    }

    if (!blocked) {
        updateStageScale();
    }
}

export function initFixedStageScaling() {
    if (_stageInitialized) {
        updateStageScale();
        syncViewportGates();
        return;
    }
    _stageInitialized = true;

    const onViewportChange = () => {
        updateStageScale();
        syncViewportGates();
    };

    window.addEventListener('resize', onViewportChange);
    window.addEventListener('orientationchange', () => {
        setTimeout(onViewportChange, 80);
        setTimeout(onViewportChange, 260);
    });
    window.visualViewport?.addEventListener('resize', onViewportChange);
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden) {
            setTimeout(onViewportChange, 60);
        } else {
            syncViewportGates();
        }
    });

    onViewportChange();
}

export async function enterFullscreen() {
    if (isFullscreen() || !isFullscreenSupported()) {
        syncFullscreenButtons();
        syncViewportGates();
        return isFullscreen();
    }

    const el = document.documentElement;
    _enteringFullscreen = true;
    try {
        if (el.requestFullscreen) {
            await el.requestFullscreen({ navigationUI: 'hide' }).catch(() => el.requestFullscreen());
        } else if (el.webkitRequestFullscreen) {
            el.webkitRequestFullscreen();
            await new Promise((resolve) => setTimeout(resolve, 160));
        } else if (el.mozRequestFullScreen) {
            el.mozRequestFullScreen();
            await new Promise((resolve) => setTimeout(resolve, 160));
        } else if (el.msRequestFullscreen) {
            el.msRequestFullscreen();
            await new Promise((resolve) => setTimeout(resolve, 160));
        }

        if (window.matchMedia?.('(pointer: coarse)').matches && screen.orientation?.lock) {
            screen.orientation.lock('landscape').catch(() => {});
        }
    } catch (_) {
        // Browsers may reject fullscreen if called outside a direct user gesture or on iOS Safari.
    } finally {
        _enteringFullscreen = false;
    }

    syncFullscreenButtons();
    updateStageScale();
    syncViewportGates();
    return isFullscreen();
}

export async function activateFullscreenEnforcement() {
    if (!isFullscreenSupported()) {
        _fullscreenEnforced = false;
        syncViewportGates();
        return false;
    }

    const ok = await enterFullscreen();
    _fullscreenEnforced = ok || isFullscreen();
    syncFullscreenButtons();
    updateStageScale();
    syncViewportGates();
    return ok;
}

export function deactivateFullscreenEnforcement() {
    _fullscreenEnforced = false;
    syncViewportGates();
}

export async function exitFullscreen() {
    if (!isFullscreen()) {
        syncFullscreenButtons();
        syncViewportGates();
        return;
    }

    try {
        if (document.exitFullscreen) {
            await document.exitFullscreen();
        } else if (document.webkitExitFullscreen) {
            document.webkitExitFullscreen();
        } else if (document.mozCancelFullScreen) {
            document.mozCancelFullScreen();
        } else if (document.msExitFullscreen) {
            document.msExitFullscreen();
        }
    } catch (_) {}

    syncFullscreenButtons();
    syncViewportGates();
}

export async function toggleFullscreen() {
    if (isFullscreen()) {
        await exitFullscreen();
    } else {
        await enterFullscreen();
    }
}

export function syncFullscreenButtons() {
    const active = isFullscreen();
    const supported = isFullscreenSupported();
    document.documentElement.classList.toggle('cozy-fullscreen', active);

    document.querySelectorAll('[data-fullscreen-toggle]').forEach((btn) => {
        if (!supported) {
            btn.classList.add('hidden');
            return;
        }
        btn.classList.remove('hidden');
        const label = active ? 'Exit Fullscreen' : 'Fullscreen';
        btn.setAttribute('aria-label', label);
        btn.setAttribute('aria-pressed', String(active));
        btn.title = label;

        const showLabel = btn.dataset.fullscreenLabel === 'true';
        btn.innerHTML = showLabel
            ? `${active ? EXIT_ICON : EXPAND_ICON}<span>${active ? 'Exit Fullscreen' : 'Fullscreen'}</span>`
            : (active ? EXIT_ICON : EXPAND_ICON);
    });
}

export function initFullscreenControls() {
    if (!_initialized) {
        _initialized = true;
        document.addEventListener('click', (e) => {
            const reenter = e.target.closest('#btn-reenter-fullscreen');
            if (reenter) {
                CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
                enterFullscreen();
                return;
            }

            const btn = e.target.closest('[data-fullscreen-toggle]');
            if (!btn) return;
            CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
            toggleFullscreen();
        });

        const onFsChange = () => {
            syncFullscreenButtons();
            updateStageScale();
            syncViewportGates();
        };

        document.addEventListener('fullscreenchange', onFsChange);
        document.addEventListener('webkitfullscreenchange', onFsChange);
        document.addEventListener('mozfullscreenchange', onFsChange);
        document.addEventListener('MSFullscreenChange', onFsChange);
    }

    initFixedStageScaling();
    syncFullscreenButtons();
    syncViewportGates();
}
