import { CozyApi } from '../api.js';
import { AUDIO_PATHS, CozyAudio } from '../audio.js';
import { escapeHtml } from '../assets.js';
import { applyServerPayload, getState, normalizeAssetUrl, persistLocalProgress } from '../store.js';

let _currentOnClose = null;
let _dismissible = true;
let _queueChain = Promise.resolve();

const $ = (id) => document.getElementById(id);

export const CozyModal = {
    isOpen() {
        const backdrop = $('cozy-modal-backdrop');
        return Boolean(backdrop && !backdrop.classList.contains('hidden'));
    },

    show({
        title = '',
        icon = '/assets/images/ui/icon_star.webp',
        body = '',
        footer = '',
        dismissible = true,
        size = 'md',
        onClose = null,
    } = {}) {
        _currentOnClose = onClose;
        _dismissible = dismissible;

        const backdrop = $('cozy-modal-backdrop');
        const card = $('cozy-modal-card');
        if (!backdrop || !card) return;

        const frameClass = size === 'sm' ? 'cozy-modal-frame-sm' : 'cozy-modal-frame';
        card.className = `cozy-card ${frameClass} bg-[#FFFDF8] flex flex-col overflow-hidden`;
        $('cozy-modal-title').textContent = title;
        $('cozy-modal-icon').src = normalizeAssetUrl(icon);

        const closeHeaderBtn = $('btn-cozy-modal-close');
        if (closeHeaderBtn) {
            closeHeaderBtn.classList.toggle('hidden', !dismissible);
        }

        const bodyEl = $('cozy-modal-body');
        bodyEl.innerHTML = body;
        bodyEl.scrollTop = 0;

        const footerEl = $('cozy-modal-footer');
        if (footer !== null && footer !== undefined && footer !== '') {
            footerEl.innerHTML = footer;
            footerEl.classList.remove('hidden');
        } else if (dismissible) {
            footerEl.innerHTML = `<button type="button" id="btn-cozy-modal-close-footer" class="cozy-btn cozy-btn-cream px-5 py-2 text-xs sm:text-sm">Close</button>`;
            footerEl.classList.remove('hidden');
            footerEl.querySelector('#btn-cozy-modal-close-footer')?.addEventListener('click', (e) => {
                e.stopPropagation();
                CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
                CozyModal.close(false);
            });
        } else {
            footerEl.innerHTML = '';
            footerEl.classList.add('hidden');
        }

        backdrop.classList.remove('hidden');
        backdrop.classList.add('flex');
    },

    close(result = false) {
        const backdrop = $('cozy-modal-backdrop');
        if (!backdrop || backdrop.classList.contains('hidden')) return;
        backdrop.classList.add('hidden');
        backdrop.classList.remove('flex');
        const cb = _currentOnClose;
        _currentOnClose = null;
        if (typeof cb === 'function') cb(result);
    },

    confirm({
        title,
        message,
        icon = '/assets/images/ui/icon_fever.webp',
        confirmLabel = 'Confirm',
        cancelLabel = 'Cancel',
        confirmClass = 'cozy-btn-terracotta',
        onConfirm = null,
        onCancel = null,
    } = {}) {
        return new Promise((resolve) => {
            let settled = false;
            const finish = (val) => {
                if (settled) return;
                settled = true;
                resolve(Boolean(val));
            };

            CozyModal.show({
                title,
                icon,
                dismissible: true,
                size: 'sm',
                body: `<p class="text-sm font-extrabold text-[#3A2E34] leading-snug">${message}</p>`,
                footer: `
                    <button type="button" id="cozy-modal-cancel-btn" class="cozy-btn cozy-btn-cream px-5 py-2 text-xs sm:text-sm">${escapeHtml(cancelLabel)}</button>
                    <button type="button" id="cozy-modal-confirm-btn" class="cozy-btn ${confirmClass} px-5 py-2 text-xs sm:text-sm">${escapeHtml(confirmLabel)}</button>
                `,
                onClose: (accepted) => {
                    if (!accepted) onCancel?.();
                    finish(accepted);
                },
            });

            $('cozy-modal-cancel-btn')?.addEventListener('click', (e) => {
                e.stopPropagation();
                CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
                CozyModal.close(false);
            });
            $('cozy-modal-confirm-btn')?.addEventListener('click', async (e) => {
                e.stopPropagation();
                CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
                CozyModal.close(true);
                await onConfirm?.();
            });
        });
    },

    showUnlockQueue(unlocks = []) {
        const list = Array.isArray(unlocks) ? unlocks.filter(Boolean) : [];
        if (list.length === 0) return Promise.resolve();

        const run = async () => {
            for (let i = 0; i < list.length; i++) {
                await _showSingleUnlock(list[i]);
                if (i + 1 < list.length) {
                    await _nextFrame();
                }
            }
        };

        _queueChain = _queueChain.then(run, run);
        return _queueChain;
    },

    showTutorialQueue(tutorials = []) {
        const list = Array.isArray(tutorials) ? tutorials.filter(Boolean) : [];
        if (list.length === 0) return Promise.resolve();

        const run = async () => {
            for (let i = 0; i < list.length; i++) {
                const tip = list[i];
                const state = getState();
                const seen = Array.isArray(state.seenTutorials) ? state.seenTutorials : [];
                if (tip.id && seen.includes(tip.id)) continue;

                await _showSingleTutorial(tip);

                if (tip.id) {
                    state.seenTutorials = [...new Set([...seen, tip.id])];
                    persistLocalProgress();
                    CozyApi.markTutorialSeen(tip.id)
                        .then((res) => applyServerPayload(res))
                        .catch(() => {});
                }

                if (i + 1 < list.length) {
                    await _nextFrame();
                }
            }
        };

        _queueChain = _queueChain.then(run, run);
        return _queueChain;
    },

    showRewardSequence(unlocks = [], tutorials = []) {
        const uList = Array.isArray(unlocks) ? unlocks.filter(Boolean) : [];
        const tList = Array.isArray(tutorials) ? tutorials.filter(Boolean) : [];
        if (uList.length === 0 && tList.length === 0) return Promise.resolve();

        const run = async () => {
            for (let i = 0; i < uList.length; i++) {
                await _showSingleUnlock(uList[i]);
                if (i + 1 < uList.length || tList.length > 0) {
                    await _nextFrame();
                }
            }
            for (let i = 0; i < tList.length; i++) {
                const tip = tList[i];
                const state = getState();
                const seen = Array.isArray(state.seenTutorials) ? state.seenTutorials : [];
                if (tip.id && seen.includes(tip.id)) continue;

                await _showSingleTutorial(tip);

                if (tip.id) {
                    state.seenTutorials = [...new Set([...seen, tip.id])];
                    persistLocalProgress();
                    CozyApi.markTutorialSeen(tip.id)
                        .then((res) => applyServerPayload(res))
                        .catch(() => {});
                }

                if (i + 1 < tList.length) {
                    await _nextFrame();
                }
            }
        };

        _queueChain = _queueChain.then(run, run);
        return _queueChain;
    },
};

function _nextFrame() {
    return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

function _showSingleUnlock(ev) {
    return new Promise((resolve) => {
        let settled = false;
        const finish = () => {
            if (settled) return;
            settled = true;
            resolve(true);
        };

        CozyAudio.playSfx(AUDIO_PATHS.sfxUnlockFanfare);
        CozyAudio.haptic(true);

        const asset = normalizeAssetUrl(ev.assetPath || 'assets/images/ui/icon_star.webp');
        const bonusParts = [];
        if (ev.bonusCoins > 0) {
            bonusParts.push(`<span class="cozy-pill bg-[#FFF6DE]"><img src="/assets/images/ui/icon_coin.webp" alt="" class="w-4 h-4">+${ev.bonusCoins} Coins</span>`);
        }
        if (ev.bonusGems > 0) {
            bonusParts.push(`<span class="cozy-pill bg-[#FDEEF4]"><img src="/assets/images/ui/icon_gem.webp" alt="" class="w-4 h-4">+${ev.bonusGems} Gems</span>`);
        }

        CozyModal.show({
            title: ev.category || 'Unlocked!',
            icon: '/assets/images/ui/icon_star.webp',
            dismissible: true,
            size: 'sm',
            body: `
                <div class="text-center space-y-2.5">
                    <div class="w-20 h-20 mx-auto rounded-2xl border-2 border-[#3A2E34] bg-[#FFF6DE] flex items-center justify-center p-2">
                        <img src="${escapeHtml(asset)}" onerror="this.src='/assets/images/ui/icon_star.webp'" alt="" class="w-full h-full object-contain">
                    </div>
                    <h4 class="text-base font-black text-[#3A2E34]">${escapeHtml(ev.title || '')}</h4>
                    <p class="text-xs sm:text-sm font-bold text-[#4B4756] leading-relaxed">${escapeHtml(ev.subtitle || '')}</p>
                    ${bonusParts.length ? `<div class="flex items-center justify-center gap-2 pt-1">${bonusParts.join('')}</div>` : ''}
                </div>
            `,
            footer: `<button type="button" id="btn-unlock-ok" class="cozy-btn cozy-btn-terracotta px-7 py-2.5 text-sm">Awesome!</button>`,
            onClose: finish,
        });

        $('btn-unlock-ok')?.addEventListener('click', (e) => {
            e.stopPropagation();
            CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
            CozyModal.close(true);
        });
    });
}

function _showSingleTutorial(tip) {
    return new Promise((resolve) => {
        let settled = false;
        const finish = () => {
            if (settled) return;
            settled = true;
            resolve(true);
        };

        const asset = normalizeAssetUrl(tip.assetPath || 'assets/images/ui/icon_book.webp');
        CozyModal.show({
            title: tip.badge || 'Kitchen Guide',
            icon: '/assets/images/ui/icon_book.webp',
            dismissible: true,
            size: 'sm',
            body: `
                <div class="space-y-2.5">
                    <div class="flex items-center gap-3">
                        <div class="w-16 h-16 shrink-0 rounded-xl border-2 border-[#3A2E34] bg-[#FFF6DE] p-1.5 flex items-center justify-center">
                            <img src="${escapeHtml(asset)}" onerror="this.src='/assets/images/ui/icon_book.webp'" alt="" class="w-full h-full object-contain">
                        </div>
                        <div class="min-w-0">
                            <h4 class="text-sm sm:text-base font-black text-[#3A2E34]">${escapeHtml(tip.title || '')}</h4>
                            <p class="text-xs font-bold text-[#4B4756] leading-snug mt-0.5">${escapeHtml(tip.body || '')}</p>
                        </div>
                    </div>
                    ${tip.tipLine ? `<div class="cozy-card-flat bg-[#EAF4EE] px-3 py-2 text-xs font-black text-[#2D5940]">${escapeHtml(tip.tipLine)}</div>` : ''}
                </div>
            `,
            footer: `<button type="button" id="btn-tut-got-it" class="cozy-btn cozy-btn-sage px-7 py-2.5 text-sm">Got It!</button>`,
            onClose: finish,
        });

        $('btn-tut-got-it')?.addEventListener('click', (e) => {
            e.stopPropagation();
            CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
            CozyModal.close(true);
        });
    });
}

document.addEventListener('DOMContentLoaded', () => {
    $('btn-cozy-modal-close')?.addEventListener('click', (e) => {
        e.stopPropagation();
        if (_dismissible) {
            CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
            CozyModal.close(false);
        }
    });

    $('cozy-modal-backdrop')?.addEventListener('click', (e) => {
        if (e.target.id === 'cozy-modal-backdrop' && _dismissible) {
            CozyModal.close(false);
        }
    });

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && _dismissible && CozyModal.isOpen()) {
            CozyModal.close(false);
        }
    });
});