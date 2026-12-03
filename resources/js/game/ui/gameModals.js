import { CozyApi } from '../api.js';
import { AUDIO_PATHS, CozyAudio } from '../audio.js';
import { escapeHtml, formatCurrencyHtml, personalizeText } from '../assets.js';
import { isFullscreen, isFullscreenSupported, syncFullscreenButtons } from '../fullscreen.js';
import { CozyModal } from './modal.js';
import { CozyNotice } from './toast.js';
import {
    applyServerPayload,
    catalogChapter,
    getProfile,
    getSettings,
    getSlots,
    getState,
} from '../store.js';

export function showAccountModal({ onLogout = null, onOpenSlots = null, onProfileUpdated = null } = {}) {
    const profile = getProfile();
    const state = getState();
    const user = profile.linkedUser || {};

    CozyModal.show({
        title: 'Player Account',
        icon: '/assets/images/ui/icon_people.webp',
        size: 'sm',
        body: `
            <div class="space-y-3">
                <div class="cozy-card-flat bg-[#FAF4EA] p-3 flex items-center gap-3">
                    <div class="w-12 h-12 rounded-xl border-2 border-[#3A2E34] bg-[#F3CC8B] p-1 flex items-center justify-center shrink-0">
                        <img src="/assets/images/characters/main_chef_half_happy_f0.webp" alt="Chef" class="w-full h-full object-contain">
                    </div>
                    <div class="min-w-0 flex-1">
                        <div class="flex items-center gap-1.5 flex-wrap">
                            <span class="text-sm font-black text-[#3A2E34] truncate">${escapeHtml(user.username || user.name || 'Chef')}</span>
                            ${user.emailVerified ? '<span class="px-1.5 py-0.5 rounded bg-[#EAF4EE] border border-[#568971] text-[10px] font-black text-[#2D5940]">Verified</span>' : ''}
                        </div>
                        <div class="text-xs font-bold text-[#4B4756] truncate">${escapeHtml(user.email || '')}</div>
                    </div>
                </div>

                <div class="cozy-card-flat bg-[#FFFDF8] p-3 space-y-2.5">
                    <div class="flex items-center justify-between gap-2">
                        <div class="min-w-0">
                            <div class="text-sm font-black text-[#3A2E34] truncate">${escapeHtml(state.displayPizzeriaName || 'Cozy Crust')}</div>
                            <div class="text-xs font-bold text-[#4B4756]">Chef ${escapeHtml(state.displayPlayerName || 'Chef')} &bull; Slot ${state.slotNumber || 1} &bull; Day ${state.currentDay || 1}</div>
                        </div>
                        <span class="px-2 py-0.5 rounded-lg bg-[#EAF4EE] border border-[#3A2E34] text-[10px] font-black text-[#2D5940]">Saved</span>
                    </div>
                    <div class="grid grid-cols-2 gap-2 pt-1">
                        <button type="button" id="btn-acc-rename" class="cozy-btn cozy-btn-butter py-2 text-xs sm:text-sm">Rename Shop</button>
                        <button type="button" id="btn-acc-slots" class="cozy-btn cozy-btn-cream py-2 text-xs sm:text-sm">Save Slots</button>
                    </div>
                </div>
            </div>
        `,
        footer: `
            <button type="button" id="btn-acc-signout" class="cozy-btn cozy-btn-danger px-5 py-2 text-xs sm:text-sm">Sign Out</button>
            <button type="button" id="btn-acc-close" class="cozy-btn cozy-btn-cream px-5 py-2 text-xs sm:text-sm">Close</button>
        `,
    });

    document.getElementById('btn-acc-close')?.addEventListener('click', () => {
        CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
        CozyModal.close(false);
    });

    document.getElementById('btn-acc-rename')?.addEventListener('click', async () => {
        CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
        const ok = await showShopSetupModal({ dismissible: true });
        if (ok) onProfileUpdated?.();
    });

    document.getElementById('btn-acc-slots')?.addEventListener('click', () => {
        CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
        onOpenSlots?.();
    });

    document.getElementById('btn-acc-signout')?.addEventListener('click', async () => {
        CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
        const confirmed = await CozyModal.confirm({
            title: 'Sign Out?',
            message: 'Your game progress is saved to your account. Return to the Sign In screen?',
            confirmLabel: 'Sign Out',
            confirmClass: 'cozy-btn-danger',
        });
        if (!confirmed) return;

        try {
            await CozyApi.logoutAccount();
            onLogout?.();
        } catch (err) {
            CozyNotice.show('Sign out failed', err.message, 'error');
        }
    });
}

export function showShopSetupModal({ dismissible = true } = {}) {
    return new Promise((resolve) => {
        const st = getState();
        let settled = false;
        const finish = (val) => {
            if (settled) return;
            settled = true;
            resolve(val);
        };

        CozyModal.show({
            title: 'Name Your Shop',
            icon: '/assets/images/ui/icon_pizza.webp',
            dismissible,
            size: 'sm',
            body: `
                <div class="flex items-center gap-3">
                    <div class="w-14 h-14 shrink-0 rounded-xl border-2 border-[#3A2E34] bg-[#F3CC8B] p-1 flex items-center justify-center">
                        <img src="/assets/images/characters/main_chef_half_happy_f0.webp" alt="Chef" class="w-full h-full object-contain">
                    </div>
                    <p class="text-xs font-bold text-[#4B4756] leading-snug">
                        Customers on Maple Street will call you by your <strong>Chef Name</strong> and visit your <strong>Pizzeria</strong>!
                    </p>
                </div>
                <div class="space-y-2.5 pt-1">
                    <label class="block">
                        <span class="block text-xs font-black text-[#3A2E34] mb-1">Chef Name</span>
                        <input id="setup-player-name" type="text" maxlength="24"
                               value="${escapeHtml(st.playerName || '')}"
                               placeholder="e.g. Bella, Marco, Chef Kai"
                               class="cozy-input">
                    </label>
                    <label class="block">
                        <span class="block text-xs font-black text-[#3A2E34] mb-1">Pizzeria Name</span>
                        <input id="setup-pizzeria-name" type="text" maxlength="32"
                               value="${escapeHtml(st.pizzeriaName || 'Cozy Crust')}"
                               placeholder="e.g. Cozy Crust, Maple Hearth"
                               class="cozy-input">
                    </label>
                    <p id="setup-error-msg" class="hidden text-xs font-black text-[#C94C4C]"></p>
                </div>
            `,
            footer: `
                ${dismissible ? '<button type="button" id="btn-setup-cancel" class="cozy-btn cozy-btn-cream px-5 py-2 text-xs sm:text-sm">Cancel</button>' : ''}
                <button type="button" id="btn-setup-save" class="cozy-btn cozy-btn-terracotta px-6 py-2 text-xs sm:text-sm">
                    <img src="/assets/images/ui/icon_pizza.webp" alt="" class="w-4 h-4">
                    <span>Save &amp; Play</span>
                </button>
            `,
            onClose: () => finish(false),
        });

        document.getElementById('btn-setup-cancel')?.addEventListener('click', () => {
            CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
            CozyModal.close(false);
            finish(false);
        });

        document.getElementById('btn-setup-save')?.addEventListener('click', async () => {
            const btn = document.getElementById('btn-setup-save');
            const errEl = document.getElementById('setup-error-msg');
            const pn = (document.getElementById('setup-player-name')?.value || '').trim();
            const sn = (document.getElementById('setup-pizzeria-name')?.value || '').trim();

            if (!pn || !sn) {
                if (errEl) {
                    errEl.textContent = 'Please enter both your Chef Name and Pizzeria Name.';
                    errEl.classList.remove('hidden');
                }
                return;
            }

            if (btn) btn.disabled = true;
            try {
                CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
                const state = getState();
                state.playerName = pn;
                state.pizzeriaName = sn;
                state.displayPlayerName = pn;
                state.displayPizzeriaName = sn;
                state.profileSetupDone = true;
                state.hasStarted = true;
                state.isEmpty = false;

                const res = await CozyApi.setupProfile(pn, sn);
                applyServerPayload(res);
                settled = true;
                CozyModal.close(true);
                CozyNotice.show('Shop Ready!', `${pn} — ${sn} is ready to open.`, 'success');
                resolve(true);
            } catch (err) {
                if (errEl) {
                    errEl.textContent = err.message;
                    errEl.classList.remove('hidden');
                }
                if (btn) btn.disabled = false;
            }
        });
    });
}

export function showSaveSlotsModal({ onSlotChanged } = {}) {
    const profile = getProfile();
    const activeId = Number(profile.activeSlotId || 1);
    const slots = getSlots();

    const cardsHtml = slots.map((s) => {
        const isActive = Number(s.slotId) === activeId;
        const isEmpty = Boolean(s.isEmpty);
        const statusHtml = isEmpty
            ? 'Empty Slot — Ready for a new game'
            : `${escapeHtml(s.pizzeriaName)} • Chef ${escapeHtml(s.playerName)} • Day ${Number(s.currentDay || 1)} (Ch.${Number(s.currentChapter || 1)}) • ${formatCurrencyHtml(s.coins, s.gems, { sizeClass: 'w-3 h-3' })}`;

        return `
            <div class="cozy-card-flat p-3 flex items-center justify-between gap-2.5 ${isActive ? 'bg-[#FFF6DE] border-[#C0583D]' : 'bg-[#FAF4EA]'}">
                <div class="min-w-0 flex-1">
                    <div class="flex items-center gap-1.5">
                        <span class="text-xs sm:text-sm font-black text-[#3A2E34]">Slot ${s.slotId}</span>
                        ${isActive ? '<span class="px-1.5 py-0.5 rounded bg-[#E07A5F] text-white text-[10px] font-black">ACTIVE</span>' : ''}
                        ${isEmpty && !isActive ? '<span class="px-1.5 py-0.5 rounded bg-[#F0E4D2] border border-[#3A2E34]/40 text-[#4B4756] text-[10px] font-black">EMPTY</span>' : ''}
                    </div>
                    <div class="text-[11px] font-bold text-[#4B4756] truncate mt-0.5">${statusHtml}</div>
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                    ${!isActive && !isEmpty ? `<button type="button" data-slot-action="switch" data-slot-id="${s.slotId}" class="cozy-btn cozy-btn-sage px-3 py-1.5 text-xs">Load</button>` : ''}
                    <button type="button" data-slot-action="fresh" data-slot-id="${s.slotId}" class="cozy-btn cozy-btn-butter px-3 py-1.5 text-xs">New</button>
                    ${!isEmpty ? `<button type="button" data-slot-action="delete" data-slot-id="${s.slotId}" class="cozy-btn cozy-btn-cream px-3 py-1.5 text-xs text-[#C94C4C]">Delete</button>` : ''}
                </div>
            </div>
        `;
    }).join('');

    CozyModal.show({
        title: 'Save Slots',
        icon: '/assets/images/ui/icon_shop.webp',
        body: `
            <div class="space-y-2.5">${cardsHtml}</div>
            <p class="text-[11px] font-bold text-[#4B4756]">Switching slots saves your current game automatically. Empty slots can be started with <strong>New</strong>.</p>
        `,
    });

    document.querySelectorAll('[data-slot-action]').forEach((btn) => {
        btn.addEventListener('click', async () => {
            const slotId = Number(btn.dataset.slotId);
            const action = btn.dataset.slotAction;
            CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);

            if (action === 'switch') {
                const targetSlot = slots.find((s) => Number(s.slotId) === slotId);
                if (!targetSlot || targetSlot.isEmpty) {
                    CozyNotice.show('Empty Slot', `Slot ${slotId} has no saved game yet. Tap New to start one.`, 'warning');
                    return;
                }
                btn.disabled = true;
                try {
                    const res = await CozyApi.switchSlot(slotId);
                    applyServerPayload(res, { force: true });
                    CozyModal.close(true);
                    CozyNotice.show(`Loaded Slot ${slotId}`, '', 'success');
                    onSlotChanged?.(res);
                } catch (err) {
                    CozyNotice.show('Could not switch slot', err.message, 'error');
                    btn.disabled = false;
                }
                return;
            }

            if (action === 'fresh' || action === 'delete') {
                const targetSlot = slots.find((s) => Number(s.slotId) === slotId);
                const needsConfirm = !targetSlot?.isEmpty || action === 'delete';

                if (needsConfirm) {
                    const confirmed = await CozyModal.confirm({
                        title: action === 'fresh' ? `New Game in Slot ${slotId}?` : `Delete Slot ${slotId}?`,
                        message: `This will erase all saved progress in <strong>Slot ${slotId}</strong>.`,
                        confirmLabel: action === 'fresh' ? 'Start New' : 'Delete',
                        confirmClass: 'cozy-btn-danger',
                    });
                    if (!confirmed) {
                        showSaveSlotsModal({ onSlotChanged });
                        return;
                    }
                }

                try {
                    const res = action === 'fresh'
                        ? await CozyApi.startFreshInSlot(slotId)
                        : await CozyApi.deleteSlot(slotId);
                    applyServerPayload(res, { force: true });
                    if (action === 'fresh') {
                        await showShopSetupModal({ dismissible: true });
                    } else {
                        CozyModal.close(true);
                    }
                    onSlotChanged?.(res);
                } catch (err) {
                    CozyNotice.show('Slot action failed', err.message, 'error');
                }
            }
        });
    });
}

export function showPauseModal({
    currentDay = 1,
    showDayActions = true,
    onResume = null,
    onRestartDay = null,
    onExitToMenu = null,
} = {}) {
    return new Promise((resolve) => {
        const settings = { ...getSettings() };
        let resolved = false;
        let awaitingConfirm = false;

        const finish = (act) => {
            if (resolved) return;
            resolved = true;
            resolve(act);
        };

        const bgmPct = Math.round(Number(settings.bgmVolume ?? 0.46) * 100);
        const sfxPct = Math.round(Number(settings.sfxVolume ?? 1) * 100);
        const ambientPct = Math.round(Number(settings.ambientVolume ?? 0.45) * 100);

        CozyModal.show({
            title: 'Game Paused',
            icon: '/assets/images/ui/icon_pause.webp',
            size: 'sm',
            body: `
                <p class="text-xs sm:text-sm font-extrabold text-[#4B4756]">
                    Day ${currentDay} is paused. Customer timers are stopped while this window is open.
                </p>
                <div class="cozy-card-flat bg-[#FAF4EA] p-2.5 space-y-2">
                    <label class="flex items-center justify-between gap-2 text-xs font-extrabold">
                        <span class="shrink-0">Music (<span id="pause-bgm-pct">${bgmPct}%</span>)</span>
                        <input id="pause-bgm-vol" type="range" min="0" max="100" value="${bgmPct}" class="w-32">
                    </label>
                    <label class="flex items-center justify-between gap-2 text-xs font-extrabold">
                        <span class="shrink-0">SFX (<span id="pause-sfx-pct">${sfxPct}%</span>)</span>
                        <input id="pause-sfx-vol" type="range" min="0" max="100" value="${sfxPct}" class="w-32">
                    </label>
                    <label class="flex items-center justify-between gap-2 text-xs font-extrabold">
                        <span class="shrink-0">Ambience (<span id="pause-ambient-pct">${ambientPct}%</span>)</span>
                        <input id="pause-ambient-vol" type="range" min="0" max="100" value="${ambientPct}" class="w-32">
                    </label>
                </div>
                <div class="grid grid-cols-2 gap-2.5 pt-1">
                    <button type="button" id="pause-toggle-bgm" class="cozy-btn ${settings.bgmMuted ? 'cozy-btn-cream' : 'cozy-btn-sage'} py-2.5 text-xs sm:text-sm">
                        Music: ${settings.bgmMuted ? 'OFF' : 'ON'}
                    </button>
                    <button type="button" id="pause-toggle-sfx" class="cozy-btn ${settings.sfxMuted ? 'cozy-btn-cream' : 'cozy-btn-sage'} py-2.5 text-xs sm:text-sm">
                        Sound FX: ${settings.sfxMuted ? 'OFF' : 'ON'}
                    </button>
                    ${isFullscreenSupported() ? `
                    <button type="button" data-fullscreen-toggle data-fullscreen-label="true"
                        class="cozy-btn cozy-btn-butter col-span-2 py-2.5 text-xs sm:text-sm">
                        ${isFullscreen() ? 'Exit Fullscreen' : 'Fullscreen'}
                    </button>` : ''}
                </div>
            `,
            footer: `
                ${showDayActions ? '<button type="button" id="pause-exit-menu" class="cozy-btn cozy-btn-cream px-4 py-2 text-xs sm:text-sm">Main Menu</button>' : ''}
                ${showDayActions ? '<button type="button" id="pause-restart-day" class="cozy-btn cozy-btn-butter px-4 py-2 text-xs sm:text-sm">Restart Day</button>' : ''}
                <button type="button" id="pause-resume" class="cozy-btn cozy-btn-terracotta px-6 py-2 text-xs sm:text-sm">Resume</button>
            `,
            onClose: () => {
                if (awaitingConfirm) return;
                onResume?.();
                finish('resume');
            },
        });
        syncFullscreenButtons();

        const bindSlider = (inputId, labelId, key) => {
            const el = document.getElementById(inputId);
            el?.addEventListener('input', (e) => {
                const val = Number(e.target.value);
                const lbl = document.getElementById(labelId);
                if (lbl) lbl.textContent = `${val}%`;
                settings[key] = val / 100;
                CozyAudio.applySettings(settings);
            });
            el?.addEventListener('change', (e) => {
                settings[key] = Number(e.target.value) / 100;
                CozyAudio.applySettings(settings);
                applyServerPayload({ settings });
                CozyApi.updateSettings(settings).then((res) => applyServerPayload(res)).catch(() => {});
            });
        };
        bindSlider('pause-bgm-vol', 'pause-bgm-pct', 'bgmVolume');
        bindSlider('pause-sfx-vol', 'pause-sfx-pct', 'sfxVolume');
        bindSlider('pause-ambient-vol', 'pause-ambient-pct', 'ambientVolume');

        document.getElementById('pause-toggle-bgm')?.addEventListener('click', () => {
            settings.bgmMuted = !settings.bgmMuted;
            CozyAudio.applySettings(settings);
            applyServerPayload({ settings });
            const btn = document.getElementById('pause-toggle-bgm');
            if (btn) {
                btn.textContent = `Music: ${settings.bgmMuted ? 'OFF' : 'ON'}`;
                btn.className = `cozy-btn ${settings.bgmMuted ? 'cozy-btn-cream' : 'cozy-btn-sage'} py-2.5 text-xs sm:text-sm`;
            }
            CozyApi.updateSettings(settings).then((res) => applyServerPayload(res)).catch(() => {});
        });

        document.getElementById('pause-toggle-sfx')?.addEventListener('click', () => {
            settings.sfxMuted = !settings.sfxMuted;
            CozyAudio.applySettings(settings);
            applyServerPayload({ settings });
            const btn = document.getElementById('pause-toggle-sfx');
            if (btn) {
                btn.textContent = `Sound FX: ${settings.sfxMuted ? 'OFF' : 'ON'}`;
                btn.className = `cozy-btn ${settings.sfxMuted ? 'cozy-btn-cream' : 'cozy-btn-sage'} py-2.5 text-xs sm:text-sm`;
            }
            CozyApi.updateSettings(settings).then((res) => applyServerPayload(res)).catch(() => {});
        });

        document.getElementById('pause-resume')?.addEventListener('click', () => {
            CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
            CozyModal.close(false);
        });

        document.getElementById('pause-restart-day')?.addEventListener('click', async () => {
            CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
            awaitingConfirm = true;
            const ok = await CozyModal.confirm({
                title: 'Restart Today?',
                message: 'Go back to the start of today? Any pizzas already served will stay saved.',
                confirmLabel: 'Restart Day',
                confirmClass: 'cozy-btn-butter',
            });
            awaitingConfirm = false;
            if (!ok) {
                onResume?.();
                finish('resume');
                return;
            }
            onRestartDay?.();
            finish('restart');
        });

        document.getElementById('pause-exit-menu')?.addEventListener('click', () => {
            CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
            awaitingConfirm = true;
            CozyModal.close(false);
            onExitToMenu?.();
            finish('menu');
        });
    });
}

export function showChapterMissionModal(chapterNum, { onLaunchRetry } = {}) {
    const state = getState();
    const ch = catalogChapter(chapterNum);
    if (!ch) return;

    const m = (state.chapterMastery || {})[String(ch.chapterNumber)] || {};
    const pct = Number(m.pct ?? 0);
    const choicePts = Number(m.choiceScore ?? 0);
    const orderPts = Number(m.orderScore ?? 0);
    const perfectPies = Number(m.perfectPies ?? 0);
    const craftGoal = Number(m.craftGoal ?? 2);
    const mastered = (state.completedChapters || []).includes(ch.chapterNumber);
    const isCurrent = Number(state.currentChapter) === ch.chapterNumber && !mastered;
    const locked = !mastered && ch.chapterNumber > Number(state.currentChapter);

    const hasChoices = (ch.beats || []).some((b) => b.hasChoices);
    const hasOrder = (ch.beats || []).some((b) => b.hasFeaturedOrder);
    const choiceDone = mastered || !hasChoices || choicePts >= 30;
    const orderDone = mastered || !hasOrder || orderPts >= 35;
    const craftDone = mastered || perfectPies >= craftGoal;

    const failedChoiceBeatId = m.failedChoiceBeatId || null;
    const failedOrderBeatId = m.failedOrderBeatId || null;
    const inRetryShift = Boolean(m.inRetryShift);

    const pillRow = (label, done, scoreLabel, retryBtnHtml = '') => `
        <div class="cozy-card-flat p-2.5 flex items-center justify-between gap-2 ${done ? 'bg-[#EAF4EE]' : 'bg-[#FAF4EA]'}">
            <div class="min-w-0 flex-1">
                <div class="flex items-center gap-1.5 flex-wrap">
                    <span class="text-xs font-black ${done ? 'text-[#2D5940]' : 'text-[#3A2E34]'}">${done ? '✓' : '•'} ${escapeHtml(label)}</span>
                    <span class="px-1.5 py-0.5 rounded bg-white border border-[#3A2E34] text-[10px] font-black">${escapeHtml(scoreLabel)}</span>
                </div>
            </div>
            ${retryBtnHtml}
        </div>
    `;

    const choiceRetryBtn = isCurrent && !choiceDone && failedChoiceBeatId
        ? '<button type="button" id="btn-retry-choice-scene" class="cozy-btn cozy-btn-butter px-3 py-1.5 text-xs shrink-0">Replay Scene</button>'
        : '';
    const orderRetryBtn = isCurrent && !orderDone && failedOrderBeatId
        ? '<button type="button" id="btn-retry-story-order" class="cozy-btn cozy-btn-butter px-3 py-1.5 text-xs shrink-0">Replay Order</button>'
        : '';
    const craftRetryBtn = isCurrent && !craftDone && inRetryShift
        ? '<button type="button" id="btn-retry-craft-shift" class="cozy-btn cozy-btn-terracotta px-3 py-1.5 text-xs shrink-0">Play Day</button>'
        : '';

    const summary = personalizeText(ch.summary || '', state);
    const unlockSummary = personalizeText(ch.unlockSummary || '', state);

    CozyModal.show({
        title: `Chapter ${ch.chapterNumber}: ${ch.title}`,
        icon: '/assets/images/ui/icon_book.webp',
        body: `
            <div class="space-y-2.5">
                <div class="flex items-center justify-between gap-2">
                    <span class="px-2.5 py-0.5 rounded-lg border border-[#3A2E34] text-xs font-black ${mastered ? 'bg-[#81B29A] text-white' : locked ? 'bg-[#F0E4D2]' : 'bg-[#E07A5F] text-white'}">
                        ${locked ? 'Locked' : mastered ? '100% Complete' : `${pct}% Complete`}
                    </span>
                    <span class="text-xs font-black text-[#A76A36] inline-flex items-center gap-1">Reward: ${formatCurrencyHtml(ch.rewardCoins, ch.rewardGems, { plus: true, sizeClass: 'w-3.5 h-3.5' })}</span>
                </div>
                <p class="text-xs sm:text-sm font-bold text-[#4B4756] leading-snug">${escapeHtml(summary)}</p>
                <div class="space-y-2">
                    ${pillRow('1. Best Story Choices', choiceDone, `${choicePts}/30 pts`, choiceRetryBtn)}
                    ${pillRow('2. Special Story Order', orderDone, `${orderPts}/35 pts`, orderRetryBtn)}
                    ${pillRow('3. Perfect Pizzas Made', craftDone, `${Math.min(perfectPies, craftGoal)}/${craftGoal} pizzas`, craftRetryBtn)}
                </div>
                ${unlockSummary ? `<div class="cozy-card-flat bg-[#FFF6DE] px-3 py-2 text-xs font-black text-[#7A3920]">${escapeHtml(unlockSummary)}</div>` : ''}
            </div>
        `,
    });

    document.getElementById('btn-retry-choice-scene')?.addEventListener('click', () => {
        CozyModal.close(true);
        onLaunchRetry?.({ forceRetryStoryBeat: true, explicitRetryBeatId: failedChoiceBeatId });
    });
    document.getElementById('btn-retry-story-order')?.addEventListener('click', () => {
        CozyModal.close(true);
        onLaunchRetry?.({ forceRetryOrder: true, explicitRetryBeatId: failedOrderBeatId });
    });
    document.getElementById('btn-retry-craft-shift')?.addEventListener('click', () => {
        CozyModal.close(true);
        onLaunchRetry?.({ skipCutscene: true, startAtOpening: true });
    });
}