import { buildOfflineDayPayload } from './localGrader.js';
import {
    enqueueOfflineAction,
    flushOfflineQueue,
    hasPendingSync,
    initOfflineSync,
    isNetworkError,
} from './offlineSync.js';
import { applyServerPayload, getCatalogs, getState, persistLocalProgress } from './store.js';

const csrfToken = () =>
    document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') || '';

export function setCsrfToken(token) {
    if (!token) return;
    const meta = document.querySelector('meta[name="csrf-token"]');
    if (meta) {
        meta.setAttribute('content', token);
    }
}

function extractErrorMessage(data, status) {
    if (data?.errors && typeof data.errors === 'object') {
        const firstKey = Object.keys(data.errors)[0];
        const firstVal = firstKey ? data.errors[firstKey] : null;
        if (Array.isArray(firstVal) && firstVal[0]) {
            return String(firstVal[0]);
        }
    }
    if (data?.message) {
        return String(data.message);
    }
    if (status === 419) {
        return 'Your session expired. Please refresh the page and try again.';
    }
    if (status === 429) {
        return 'Too many attempts. Please wait a moment and try again.';
    }
    return `Request failed (${status})`;
}

async function rawRequest(method, url, body = null) {
    const options = {
        method,
        credentials: 'same-origin',
        headers: {
            Accept: 'application/json',
            'X-CSRF-TOKEN': csrfToken(),
            'X-Requested-With': 'XMLHttpRequest',
        },
    };
    if (body !== null) {
        options.headers['Content-Type'] = 'application/json';
        options.body = JSON.stringify(body);
    }

    let res;
    try {
        res = await fetch(url, options);
    } catch (networkErr) {
        const err = new Error('Connection lost. Your progress is saved locally and will sync automatically.');
        err.isNetworkError = true;
        err.cause = networkErr;
        throw err;
    }

    const data = await res.json().catch(() => ({}));

    if (data?.csrfToken) {
        setCsrfToken(data.csrfToken);
    }

    if (!res.ok) {
        if (res.status === 401 && !url.startsWith('/api/v1/auth/')) {
            window.dispatchEvent(new CustomEvent('cozy:unauthorized'));
        }
        const err = new Error(extractErrorMessage(data, res.status));
        err.status = res.status;
        err.payload = data;
        if (res.status >= 502 && res.status <= 504) {
            err.isNetworkError = true;
        }
        throw err;
    }
    return data;
}

let _mutationChain = Promise.resolve();

function queuedMutation(method, url, body = null) {
    persistLocalProgress();

    const run = async () => {
        if (navigator.onLine === false) {
            enqueueOfflineAction(method, url, body);
            return { _offlineQueued: true };
        }

        if (hasPendingSync()) {
            const flushed = await flushOfflineQueue();
            if (!flushed) {
                enqueueOfflineAction(method, url, body);
                return { _offlineQueued: true };
            }
        }

        try {
            return await rawRequest(method, url, body);
        } catch (err) {
            if (isNetworkError(err)) {
                enqueueOfflineAction(method, url, body);
                return { _offlineQueued: true };
            }
            throw err;
        }
    };

    const next = _mutationChain.then(run, run);
    _mutationChain = next.catch(() => {});
    return next;
}

export function bootstrapOfflineSync({ onStatusChange, onSynced } = {}) {
    initOfflineSync({
        sender: rawRequest,
        onStatusChange,
        onSynced: (lastPayload) => {
            if (lastPayload?.state) {
                applyServerPayload(lastPayload, { force: true });
            } else {
                rawRequest('GET', '/api/v1/bootstrap')
                    .then((res) => applyServerPayload(res, { force: true }))
                    .catch(() => {});
            }
            onSynced?.();
        },
    });
    if (navigator.onLine !== false && hasPendingSync()) {
        flushOfflineQueue();
    }
}

export const CozyApi = {
    sendRegistrationOtp: (email) =>
        rawRequest('POST', '/api/v1/auth/register/send-otp', { email }),
    verifyRegistrationOtp: (email, otp) =>
        rawRequest('POST', '/api/v1/auth/register/verify-otp', { email, otp }),
    completeRegistration: (email, verificationToken, username, password, passwordConfirmation) =>
        rawRequest('POST', '/api/v1/auth/register/complete', {
            email,
            verificationToken,
            username,
            password,
            password_confirmation: passwordConfirmation,
        }),
    loginAccount: (login, password, remember = true) =>
        rawRequest('POST', '/api/v1/auth/login', { login, password, remember }),
    logoutAccount: () => rawRequest('POST', '/api/v1/auth/logout', {}),

    bootstrap: () => rawRequest('GET', '/api/v1/bootstrap'),
    switchSlot: async (slotNumber) => {
        if (hasPendingSync()) await flushOfflineQueue();
        return rawRequest('POST', '/api/v1/slots/switch', { slotNumber });
    },
    startFreshInSlot: (slotNumber) => rawRequest('POST', '/api/v1/slots/fresh', { slotNumber }),
    deleteSlot: (slotNumber) => rawRequest('DELETE', `/api/v1/slots/${slotNumber}`),
    setupProfile: (playerName, pizzeriaName) =>
        queuedMutation('POST', '/api/v1/profile/setup', { playerName, pizzeriaName }),
    ensureStarted: () => queuedMutation('POST', '/api/v1/game/start', {}),
    updateSettings: (settings) => queuedMutation('POST', '/api/v1/settings', settings),

    checkpointClock: (clock) => rawRequest('POST', '/api/v1/day/clock', clock),
    startDay: async (options = {}) => {
        // Wait briefly for any in-flight day completion/mutation so server day matches local day
        await _mutationChain.catch(() => {});
        if (navigator.onLine !== false && hasPendingSync()) {
            await flushOfflineQueue();
        }
        if (navigator.onLine === false || hasPendingSync()) {
            return {
                dayData: buildOfflineDayPayload(getState(), getCatalogs(), options),
                _offlineQueued: true,
            };
        }
        try {
            return await rawRequest('POST', '/api/v1/day/start', options);
        } catch (err) {
            if (isNetworkError(err)) {
                return {
                    dayData: buildOfflineDayPayload(getState(), getCatalogs(), options),
                    _offlineQueued: true,
                };
            }
            throw err;
        }
    },

    recordStoryChoice: (payload) => queuedMutation('POST', '/api/v1/story/choice', payload),
    completeStoryBeat: (beatId) => queuedMutation('POST', '/api/v1/story/beat-complete', { beatId }),
    finalizeChapterMastery: () => queuedMutation('POST', '/api/v1/story/finalize-mastery', {}),
    completeOrder: (payload) => queuedMutation('POST', '/api/v1/order/complete', payload),
    claimDailyQuest: (questId, rewardCoins, rewardGems) =>
        queuedMutation('POST', '/api/v1/quest/claim', { questId, rewardCoins, rewardGems }),
    completeDay: (summary) => queuedMutation('POST', '/api/v1/day/complete', { summary }),
    markTutorialSeen: (tutorialId) => queuedMutation('POST', '/api/v1/tutorial/seen', { tutorialId }),

    buyDecor: (decorId) => queuedMutation('POST', '/api/v1/shop/decor/buy', { decorId }),
    restock: (units, receipt, community) => queuedMutation('POST', '/api/v1/shop/pantry/restock', { units, receipt, community }),
    equipDecor: (decorId, position) => queuedMutation('POST', '/api/v1/shop/decor/equip', { decorId, position }),
    unequipDecor: (slot) => queuedMutation('POST', '/api/v1/shop/decor/unequip', { slot }),
    buyKitchenSkin: (skinId) => queuedMutation('POST', '/api/v1/shop/kitchen-skin/buy', { skinId }),
    equipKitchenSkin: (skinId) => queuedMutation('POST', '/api/v1/shop/kitchen-skin/equip', { skinId }),
    buyExteriorSkin: (skinId) => queuedMutation('POST', '/api/v1/shop/exterior-skin/buy', { skinId }),
    equipExteriorSkin: (skinId) => queuedMutation('POST', '/api/v1/shop/exterior-skin/equip', { skinId }),
    gardenPlant: (plotIndex, cropId) => queuedMutation('POST', '/api/v1/garden/plant', { plotIndex, cropId }),
    gardenWater: (plotIndex) => queuedMutation('POST', '/api/v1/garden/water', { plotIndex }),
    gardenHarvest: (plotIndex) => queuedMutation('POST', '/api/v1/garden/harvest', { plotIndex }),
    fetchDailyChallenge: () => rawRequest('GET', '/api/v1/challenge/today'),
    submitDailyChallenge: (payload) => rawRequest('POST', '/api/v1/challenge/submit', payload),
    buySeasonalPack: (packId) => queuedMutation('POST', '/api/v1/shop/pack/buy', { packId }),
    applySeasonalPack: (packId) => queuedMutation('POST', '/api/v1/shop/pack/apply', { packId }),
    buyUpgrade: (upgradeId) => queuedMutation('POST', '/api/v1/shop/upgrade/buy', { upgradeId }),
    hireStaff: (staffId) => queuedMutation('POST', '/api/v1/staff/hire', { staffId }),
    toggleStaff: (staffId) => queuedMutation('POST', '/api/v1/staff/toggle', { staffId }),
    buyBuddy: (ingredientId) => queuedMutation('POST', '/api/v1/buddy/buy', { ingredientId }),
    claimAchievement: (achievementId) =>
        queuedMutation('POST', '/api/v1/achievement/claim', { achievementId }),
};