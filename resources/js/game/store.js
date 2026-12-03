import walkIns from '../../../database/data/walkins.json';
/**
 * GameStore — central reactive state container for Cozy Crust Web.
 *
 * Mirrors the exact payload returned by SaveSlotService::buildBootstrapPayload():
 *   { profile, settings, state, slots, catalogs }
 */

import { CozyAudio } from './audio.js';
import {
    clearLocalSnapshot,
    hasPendingSync,
    loadLocalSnapshot,
    saveLocalSnapshot,
    setSyncScope,
} from './offlineSync.js';

const _listeners = new Set();

let _store = {
    profile: {},
    settings: {},
    state: {},
    slots: [],
    catalogs: {
        constants: {},
        ingredients: [],
        recipes: [],
        decorItems: [],
        kitchenSkins: [],
        sideItems: [],
        exteriorSkins: [],
        seasonalPacks: [],
        upgrades: [],
        staffMembers: [],
        achievements: [],
        characters: [],
        chapters: [],
    },
};

const WEATHER_POOL = [
    {
        id: 'sunny_market',
        kind: 'sunny',
        title: 'Sunny Maple Morning',
        subtitle: 'Clear blue skies bring cheerful neighborhood regulars.',
        buffBadge: '+8% Calm Guests',
        tipMultiplierBonus: 0.0,
        patienceBonus: 0.08,
    },
    {
        id: 'soccer_pepperoni',
        kind: 'breezy',
        title: 'Park Soccer Rush',
        subtitle: 'Local teams are craving hot pepperoni slices after practice!',
        buffBadge: '+18% Tips Today',
        tipMultiplierBonus: 0.18,
        patienceBonus: 0.0,
    },
    {
        id: 'rainy_garlic',
        kind: 'rainy',
        title: 'Rainy Cozy Drizzle',
        subtitle: 'Warm garlic pies and golden cheese comfort rainy-day guests.',
        buffBadge: '+15% Tips, +10% Calm',
        tipMultiplierBonus: 0.15,
        patienceBonus: 0.10,
    },
    {
        id: 'harvest_breeze',
        kind: 'sunny',
        title: 'Farmers Market Morning',
        subtitle: 'Fresh basil and garden produce draw generous neighborhood foodies.',
        buffBadge: '+14% Tips Today',
        tipMultiplierBonus: 0.14,
        patienceBonus: 0.0,
    },
    {
        id: 'crisp_hearth',
        kind: 'crisp',
        title: 'Crisp Hearth Evening',
        subtitle: 'Brick oven heat smells amazing down the entire block!',
        buffBadge: '+20% Tips Today',
        tipMultiplierBonus: 0.20,
        patienceBonus: 0.0,
    },
    {
        id: 'block_festival',
        kind: 'festival',
        title: 'Maple Street Mini-Fair',
        subtitle: 'Street musicians fill the sidewalk and tip jars overflow.',
        buffBadge: '+24% Tips, +6% Calm',
        tipMultiplierBonus: 0.24,
        patienceBonus: 0.06,
    },
];

export function initStore(bootstrap) {
    const profile = bootstrap?.profile ?? {};
    const serverState = bootstrap?.state ?? {};
    const userId = profile?.linkedUser?.id || 'guest';
    const slotNum = Number(serverState?.slotNumber || profile?.activeSlotId || 1);

    setSyncScope(userId, slotNum);

    let activeState = serverState;
    let activeSettings = bootstrap?.settings ?? {};

    if (hasPendingSync()) {
        const snap = loadLocalSnapshot();
        if (snap?.state && Number(snap.state.slotNumber || slotNum) === slotNum) {
            activeState = {
                ...serverState,
                ...snap.state,
                perks: snap.state.perks || serverState.perks,
                chapterMastery: snap.state.chapterMastery || serverState.chapterMastery,
            };
            if (snap.settings) {
                activeSettings = { ...activeSettings, ...snap.settings };
            }
        }
    } else {
        clearLocalSnapshot();
    }

    _store = {
        profile,
        settings: activeSettings,
        state: activeState,
        slots: bootstrap?.slots ?? [],
        catalogs: bootstrap?.catalogs ?? _store.catalogs,
    };
    CozyAudio.applySettings(_store.settings);
    _notify();
}

export function getStore() {
    return _store;
}

export function getState() {
    return _store.state;
}

export function getCatalogs() {
    return _store.catalogs;
}

export function getProfile() {
    return _store.profile;
}

export function getSettings() {
    return _store.settings;
}

export function getSlots() {
    return _store.slots;
}

export function subscribeStore(fn) {
    _listeners.add(fn);
    return () => _listeners.delete(fn);
}

export function persistLocalProgress() {
    saveLocalSnapshot(_store.state, _store.settings);
    _notify();
}

/**
 * Merge any partial or full server response (`profile`, `settings`, `state`, `slots`, `catalogs`)
 * into the reactive store while never letting a stale server payload overwrite unsynced offline progress.
 */
export function applyServerPayload(payload, { force = false } = {}) {
    if (!payload || typeof payload !== 'object' || payload._offlineQueued) return _store;

    if (payload.profile) {
        _store.profile = payload.profile;
    }
    if (payload.catalogs) {
        _store.catalogs = payload.catalogs;
    }

    const nextSlotNum = Number(payload.state?.slotNumber || payload.profile?.activeSlotId || _store.state?.slotNumber || 1);
    const nextUserId = _store.profile?.linkedUser?.id || 'guest';
    setSyncScope(nextUserId, nextSlotNum);

    if (!force && hasPendingSync()) {
        // Keep local offline state intact until all queued operations finish replaying in order
        return _store;
    }

    if (payload.settings) {
        _store.settings = payload.settings;
        CozyAudio.applySettings(_store.settings);
    }
    if (payload.state) {
        _store.state = payload.state;
    }
    if (payload.slots) {
        _store.slots = payload.slots;
    }
    _notify();
    return _store;
}

function _notify() {
    _listeners.forEach((fn) => {
        try {
            fn(_store);
        } catch (err) {
            console.error('[GameStore listener error]', err);
        }
    });
}

// ─── Catalog lookup helpers ──────────────────────────────────────────────────

export function weatherForDay(day) {
    if (day <= 1) return WEATHER_POOL[0];
    return WEATHER_POOL[(day * 3 + 1) % WEATHER_POOL.length];
}

export function catalogChapter(chapterNumber) {
    const list = _store.catalogs.chapters || [];
    return list.find((c) => c.chapterNumber === Number(chapterNumber)) || list[0] || null;
}

export function catalogChapterForDay(storyDay) {
    const list = _store.catalogs.chapters || [];
    for (const ch of list) {
        if (storyDay >= ch.startDay && storyDay <= ch.endDay) return ch;
    }
    return list[list.length - 1] || null;
}

export function catalogCharacter(id) {
    if (id === 'dispatch') return { id, name: 'SliceDash', role: 'Delivery desk', voicePitch: 'mid' };
    const list = _store.catalogs.characters || [];
    return list.find((c) => c.id === id) || walkIns.find((c) => c.id === id) || {
        id: id || 'nonno_bruno',
        name: 'Bruno',
        role: 'Neighbor',
        voicePitch: 'mid',
    };
}

export function catalogDecor(id) {
    return (_store.catalogs.decorItems || []).find((d) => d.id === id) || null;
}

export function catalogKitchenSkin(id) {
    return (_store.catalogs.kitchenSkins || []).find((k) => k.id === id) || null;
}

export function catalogSideItem(id) {
    return (_store.catalogs.sideItems || []).find((s) => s.id === id) || null;
}

export function catalogExteriorSkin(id) {
    return (_store.catalogs.exteriorSkins || []).find((e) => e.id === id) || null;
}

export function catalogIngredient(id) {
    return (_store.catalogs.ingredients || []).find((i) => i.id === id) || null;
}

export function catalogRecipe(id) {
    return (_store.catalogs.recipes || []).find((r) => r.id === id) || null;
}

export function catalogUpgrade(id) {
    return (_store.catalogs.upgrades || []).find((u) => u.id === id) || null;
}

export function catalogStaff(id) {
    return (_store.catalogs.staffMembers || []).find((s) => s.id === id) || null;
}

export function catalogPack(id) {
    return (_store.catalogs.seasonalPacks || []).find((p) => p.id === id) || null;
}

export function normalizeAssetUrl(path) {
    if (!path) return '/assets/images/ui/icon_star.webp';
    return path.startsWith('/') ? path : `/${path}`;
}