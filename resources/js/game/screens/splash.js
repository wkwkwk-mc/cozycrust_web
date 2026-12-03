import { AUDIO_PATHS, CozyAudio } from '../audio.js';
import { Sprites } from '../assets.js';
import { activateFullscreenEnforcement } from '../fullscreen.js';
import { getCatalogs, getState } from '../store.js';

let _navigateTo = null;
let _entered = false;
let _runToken = 0;

export function initSplash({ navigateTo }) {
    _navigateTo = navigateTo;
    const enterBtn = document.getElementById('btn-splash-enter');
    if (enterBtn) {
        enterBtn.addEventListener('click', _onEnter);
    }
}

export async function runSplashProgress() {
    const token = ++_runToken;
    _entered = false;

    const wrap = document.getElementById('splash-progress-wrap');
    const bar = document.getElementById('splash-progress-bar');
    const status = document.getElementById('splash-status-text');
    const pctEl = document.getElementById('splash-progress-pct');
    const countEl = document.getElementById('splash-progress-count');
    const enterBtn = document.getElementById('btn-splash-enter');

    if (!bar || !status || !enterBtn) return;

    wrap?.classList.remove('hidden');
    enterBtn.classList.add('hidden');
    bar.style.width = '0%';
    if (pctEl) pctEl.textContent = '0%';

    const spritePaths = _collectEssentialAssets();
    const audioTotal = Object.keys(AUDIO_PATHS).length;
    const spriteTotal = spritePaths.length;
    const totalAssets = Math.max(1, audioTotal + spriteTotal);
    let audioDone = 0;
    let spriteDone = 0;

    const updateProgress = () => {
        if (token !== _runToken) return;
        const done = audioDone + spriteDone;
        const pct = Math.min(100, Math.round((done / totalAssets) * 100));
        bar.style.width = `${pct}%`;
        if (pctEl) pctEl.textContent = `${pct}%`;
        if (countEl) countEl.textContent = `Loading game files (${done} / ${totalAssets})`;

        if (pct < 30) status.textContent = 'Heating the oven...';
        else if (pct < 65) status.textContent = 'Loading shop decor & animations...';
        else if (pct < 95) status.textContent = 'Prepping toppings & neighbors...';
        else status.textContent = 'Opening the doors...';
    };

    updateProgress();

    await Promise.all([
        CozyAudio.preloadAll((done) => {
            audioDone = done;
            updateProgress();
        }, 4).catch(() => {}),
        Sprites.preloadBatch(spritePaths, (done) => {
            spriteDone = done;
            updateProgress();
        }, 12).catch(() => {}),
    ]);

    if (token !== _runToken) return;

    bar.style.width = '100%';
    if (pctEl) pctEl.textContent = '100%';
    if (countEl) countEl.textContent = `Ready (${totalAssets} / ${totalAssets})`;
    status.textContent = 'Kitchen is ready!';

    wrap?.classList.add('hidden');
    enterBtn.classList.remove('hidden');
}

function _collectEssentialAssets() {
    const state = getState();
    const catalogs = getCatalogs();
    const paths = new Set([
        '/assets/images/branding/app_icon.webp',
        '/assets/images/branding/splash_art.webp',
        '/assets/images/restaurant/storefront_bg.webp',
        '/assets/images/restaurant/outside_street_bg.webp',
        '/assets/images/restaurant/box_kraft.webp',
        '/assets/images/restaurant/bank_tier_1.webp',
        '/assets/images/restaurant/bank_tier_2.webp',
        '/assets/images/restaurant/bank_tier_3.webp',
        '/assets/images/characters/main_chef_placeholder.webp',
        '/assets/images/characters/main_chef_happy.webp',
        '/assets/images/characters/main_chef_cooking.webp',
        '/assets/images/characters/main_chef_half_idle_f0.webp',
        '/assets/images/characters/main_chef_half_happy_f0.webp',
        '/assets/images/kitchen/kitchen_bg_prep.webp',
        '/assets/images/kitchen/kitchen_bg_toppings.webp',
        '/assets/images/kitchen/kitchen_bg_slice.webp',
        '/assets/images/kitchen/bins/bin_dough_classic.webp',
        '/assets/images/kitchen/bins/bin_dough_wheat.webp',
        '/assets/images/kitchen/bins/bin_sauce_tomato.webp',
        '/assets/images/kitchen/bins/bin_sauce_pesto.webp',
        '/assets/images/kitchen/bins/bin_sauce_garlic.webp',
        '/assets/images/kitchen/bins/bin_cheese.webp',
        '/assets/images/ingredients/dough_classic.webp',
        '/assets/images/ingredients/dough_wheat.webp',
        '/assets/images/ingredients/tool_cutter.webp',
    ]);

    const add = (p) => {
        if (!p) return;
        paths.add(p.startsWith('/') ? p : `/${p}`);
    };

    const equippedDecor = state.equippedDecor || {};
    const equippedIds = new Set(Object.values(equippedDecor));
    const ovenSkin = equippedDecor.ovenSkin || 'oven_brick';
    for (let f = 0; f < 4; f++) {
        add(`assets/images/kitchen/kitchen_bg_oven_${ovenSkin}_f${f}.webp`);
    }

    const equippedKitchenIds = new Set(Object.values(state.equippedKitchenSkins || {}));
    for (const skin of catalogs.kitchenSkins || []) {
        if (!equippedKitchenIds.has(skin.id)) continue;
        add(skin.sceneAsset);
        add(skin.previewAsset);
    }

    const equippedExteriorIds = new Set(Object.values(state.equippedExteriorSkins || {}));
    for (const ext of catalogs.exteriorSkins || []) {
        if (!equippedExteriorIds.has(ext.id)) continue;
        add(ext.sceneAsset);
        add(ext.previewAsset);
    }

    for (const item of catalogs.decorItems || []) {
        if (!equippedIds.has(item.id)) continue;
        add(item.sceneAsset);
        add(item.previewAsset);
        if (item.framePrefix && item.frameCount > 1) {
            for (let f = 0; f < item.frameCount; f++) {
                add(`${item.framePrefix}${f}.webp`);
            }
        }
        if (item.slot === 'tables') {
            add(`assets/images/restaurant/${item.id}_front.webp`);
        }
    }

    const unlockedIng = new Set(state.unlockedIngredients || []);
    for (const ing of catalogs.ingredients || []) {
        if (unlockedIng.has(ing.id)) {
            add(ing.assetPath);
            add(`assets/images/kitchen/bins/bin_${ing.id}.webp`);
        }
    }

    const hiredStaff = new Set(Object.keys(state.hiredStaffLevels || {}));
    for (const staff of catalogs.staffMembers || []) {
        if (hiredStaff.has(staff.id) || (state.activeStaffIds || []).includes(staff.id)) {
            add(staff.assetPath);
        }
    }

    for (let w = 0; w < 4; w++) {
        for (let f = 0; f < 4; f++) {
            add(`assets/images/restaurant/walker_${w}_f${f}.webp`);
        }
    }

    // The floor loads each arriving guest and preloads the four bite frames when they take a seat.

    return [...paths];
}

async function _onEnter() {
    if (_entered) return;
    _entered = true;
    await Promise.all([
        activateFullscreenEnforcement(),
        CozyAudio.unlock(),
    ]);
    CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
    CozyAudio.playBgm(AUDIO_PATHS.bgmFloor);
    _navigateTo?.('main-menu');
}
