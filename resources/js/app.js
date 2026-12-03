import './game/ui/modal.js';
import { bootstrapOfflineSync } from './game/api.js';
import { AUDIO_PATHS, CozyAudio } from './game/audio.js';
import { deactivateFullscreenEnforcement, initFullscreenControls } from './game/fullscreen.js';
import { initKeyboardShortcuts } from './game/keyboard.js';
import { initStore } from './game/store.js';
import { CozyModal } from './game/ui/modal.js';
import { CozyNotice } from './game/ui/toast.js';
import { hideTutorialGuide } from './game/ui/tutorialGuide.js';

import { initAuthGate, enterAuthGate } from './game/screens/authGate.js';
import { initSplash, runSplashProgress } from './game/screens/splash.js';
import { initMainMenu, enterMainMenu, exitMainMenu, refreshMainMenu } from './game/screens/mainMenu.js';
import { initMorningBriefing, enterMorningBriefing, exitMorningBriefing } from './game/screens/morningBriefing.js';
import { initRestaurantFloor, enterFloor, exitFloor, stopPatience } from './game/screens/restaurantFloor.js';
import { initKitchen, enterKitchen, exitKitchen } from './game/screens/kitchenSession.js';
import { initEndOfDay, enterEndOfDay, refreshEndOfDay } from './game/screens/endOfDay.js';
import { exitSubScreen, initSubScreens, renderSubScreen } from './game/screens/subScreens.js';

const SCREEN_IDS = {
    auth: 'screen-auth',
    splash: 'screen-splash',
    'main-menu': 'screen-main-menu',
    morning: 'screen-morning',
    floor: 'screen-floor',
    kitchen: 'screen-kitchen',
    'end-of-day': 'screen-end-of-day',
    sub: 'screen-sub',
};

let _currentScreen = null;
let _subScreenOrigin = 'main-menu';

function navigateTo(key, ctx = null) {
    hideTutorialGuide();
    if (_currentScreen) {
        _onExitScreen(_currentScreen);
    }

    Object.values(SCREEN_IDS).forEach((id) => {
        document.getElementById(id)?.classList.add('hidden');
    });

    const targetId = SCREEN_IDS[key];
    if (!targetId) {
        return;
    }

    document.getElementById(targetId)?.classList.remove('hidden');
    _currentScreen = key;
    _onEnterScreen(key, ctx);
}

function openSubScreen(subKey) {
    if (_currentScreen !== 'sub') {
        _subScreenOrigin = _currentScreen || 'main-menu';
    }
    navigateTo('sub', { subKey });
}

function openKitchen(ctx) {
    navigateTo('kitchen', ctx);
}

function _updateSyncBanner({ online, pendingCount, syncing }) {
    const el = document.getElementById('cozy-sync-pill');
    if (!el) return;
    if (!online) {
        el.textContent = pendingCount > 0
            ? `Offline · ${pendingCount} saved locally`
            : 'Offline · Progress saves locally';
        el.classList.remove('hidden');
    } else if (syncing && pendingCount > 0) {
        el.textContent = `Syncing ${pendingCount} saved action${pendingCount === 1 ? '' : 's'}...`;
        el.classList.remove('hidden');
    } else {
        el.classList.add('hidden');
    }
}

function handleAuthenticated(bootstrapPayload) {
    initStore(bootstrapPayload);
    bootstrapOfflineSync({
        onStatusChange: _updateSyncBanner,
        onSynced: () => {
            if (_currentScreen === 'main-menu') refreshMainMenu();
            else if (_currentScreen === 'end-of-day') refreshEndOfDay();
            CozyNotice.show('Progress Synced', 'All offline progress has been saved to your account.', 'success');
        },
    });
    navigateTo('splash');
    runSplashProgress();
}

function handleLogout(noticeMessage = '') {
    deactivateFullscreenEnforcement();
    stopPatience();
    CozyModal.close(false);
    CozyAudio.stopBgmNode();
    if (_currentScreen) {
        _onExitScreen(_currentScreen);
    }
    navigateTo('auth');
    if (noticeMessage) {
        CozyNotice.show('Session Ended', noticeMessage, 'info');
    }
}

function _onExitScreen(key) {
    if (key === 'main-menu') exitMainMenu();
    else if (key === 'morning') exitMorningBriefing();
    else if (key === 'floor') exitFloor();
    else if (key === 'kitchen') exitKitchen();
    else if (key === 'sub') exitSubScreen();
}

function _onEnterScreen(key, ctx) {
    switch (key) {
        case 'auth':
            enterAuthGate(ctx);
            break;
        case 'main-menu':
            enterMainMenu();
            break;
        case 'morning':
            enterMorningBriefing();
            break;
        case 'floor':
            enterFloor(ctx);
            break;
        case 'kitchen':
            enterKitchen(ctx);
            break;
        case 'end-of-day':
            enterEndOfDay(ctx);
            break;
        case 'sub':
            renderSubScreen(ctx?.subKey || 'shop');
            break;
        default:
            break;
    }
}

function _installTabletZoomGuards() {
    document.addEventListener('dblclick', (e) => {
        if (!e.target.closest('input, textarea')) {
            e.preventDefault();
        }
    }, { passive: false });

    document.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });
    document.addEventListener('gesturechange', (e) => e.preventDefault(), { passive: false });
    document.addEventListener('gestureend', (e) => e.preventDefault(), { passive: false });

    document.addEventListener('touchmove', (e) => {
        if (e.touches && e.touches.length > 1) {
            e.preventDefault();
        }
    }, { passive: false });
}

document.addEventListener('DOMContentLoaded', () => {
    _installTabletZoomGuards();
    initFullscreenControls();
    initKeyboardShortcuts();

    const bootstrap = window.__COZY_BOOTSTRAP__ ?? null;
    if (!bootstrap) {
        document.body.innerHTML = '<div style="padding:2rem;font-family:sans-serif">Failed to load Cozy Crust game data. Please refresh.</div>';
        return;
    }

    initAuthGate({ onAuthenticated: handleAuthenticated });
    initSplash({ navigateTo });
    initMainMenu({ navigateTo, openSubScreen, onLogout: handleLogout });
    initMorningBriefing({ navigateTo, openSubScreen });
    initRestaurantFloor({ navigateTo, openKitchen });
    initKitchen({ navigateTo });
    initEndOfDay({ navigateTo, openSubScreen });
    initSubScreens({ navigateTo, onLogout: handleLogout });

    document.getElementById('btn-sub-back')?.addEventListener('click', () => {
        CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
        navigateTo(_subScreenOrigin);
    });

    window.addEventListener('cozy:unauthorized', () => {
        if (_currentScreen !== 'auth') {
            handleLogout('Please sign in again to continue playing.');
        }
    });

    if (bootstrap.authenticated) {
        handleAuthenticated(bootstrap);
    } else {
        navigateTo('auth');
    }
});