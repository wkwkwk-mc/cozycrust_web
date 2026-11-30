import { CozyApi } from '../api.js';
import { AUDIO_PATHS, CozyAudio } from '../audio.js';
import { CozyNotice } from '../ui/toast.js';
import { CozyModal } from '../ui/modal.js';
import { showAccountModal, showSaveSlotsModal, showShopSetupModal } from '../ui/gameModals.js';
import {
    applyServerPayload,
    catalogChapterForDay,
    getCatalogs,
    getProfile,
    getSettings,
    getState,
} from '../store.js';

let _navigateTo = null;
let _openSubScreen = null;
let _onLogout = null;
let _chefHappyTimer = null;

function _syncViewportCookie() {
    const w = Math.round(window.innerWidth || 0);
    const h = Math.round(window.innerHeight || 0);
    if (w > 0 && h > 0) {
        const secure = window.location.protocol === 'https:' ? '; Secure' : '';
        document.cookie = `cozy_viewport=${w}x${h}; path=/; SameSite=Lax${secure}`;
    }
}

export function initMainMenu({ navigateTo, openSubScreen, onLogout }) {
    _navigateTo = navigateTo;
    _openSubScreen = openSubScreen;
    _onLogout = onLogout;

    _syncViewportCookie();
    window.addEventListener('resize', _syncViewportCookie, { passive: true });
    window.addEventListener('orientationchange', _syncViewportCookie, { passive: true });

    document.getElementById('btn-menu-continue')?.addEventListener('click', _onContinueOrStart);
    document.getElementById('btn-menu-newgame')?.addEventListener('click', _onNewGame);
    document.getElementById('btn-menu-sound')?.addEventListener('click', _onToggleSound);
    document.getElementById('btn-menu-rank')?.addEventListener('click', () => {
        CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
        const rank = getState().perks?.chefRank || {};
        CozyModal.show({
            title: rank.title || 'Chef Rank',
            icon: '/assets/images/ui/icon_chef_rank.webp',
            size: 'sm',
            body: `<p class="font-extrabold text-[#3A2E34]">Level ${Number(rank.level || 1)} &bull; +${Math.round((rank.craftPayBonusPct || 0) * 100)}% pizza pay &bull; +${Math.round((rank.calmBonusPct || 0) * 100)}% patience</p>
                   <p class="font-bold text-[#4B4756]">${rank.level >= 21 ? 'Max rank reached!' : 'Next rank unlocks at Level ' + Number(rank.nextRankLevel || 3) + '.'}</p>`,
        });
    });
    document.getElementById('btn-menu-chef-tap')?.addEventListener('click', _onChefTap);
    document.getElementById('btn-menu-slots')?.addEventListener('click', () => {
        CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
        showSaveSlotsModal({ onSlotChanged: () => refreshMainMenu() });
    });
    document.getElementById('btn-menu-account')?.addEventListener('click', () => {
        CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
        showAccountModal({
            onLogout: () => _onLogout?.('You have been signed out.'),
            onOpenSlots: () => showSaveSlotsModal({ onSlotChanged: () => refreshMainMenu() }),
            onProfileUpdated: () => refreshMainMenu(),
        });
    });
    document.getElementById('btn-menu-guide')?.addEventListener('click', () => {
        CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
        _showHowToPlayGuide();
    });

    document.querySelectorAll('#screen-main-menu [data-nav]').forEach((btn) => {
        btn.addEventListener('click', () => {
            CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
            _openSubScreen(btn.dataset.nav);
        });
    });
}

export function enterMainMenu() {
    CozyAudio.playBgm(AUDIO_PATHS.bgmFloor);
    refreshMainMenu();
}

export function exitMainMenu() {
    clearTimeout(_chefHappyTimer);
}

export function refreshMainMenu() {
    const state = getState();
    const catalogs = getCatalogs();
    const profile = getProfile();
    const settings = getSettings();

    const perks = state.perks || {};
    const prestige = perks.prestige || {};
    const rank = perks.chefRank || {};
    const constants = catalogs.constants || {};
    const totalStoryDays = Number(constants.totalStoryDays || 270);
    const isEndless = Number(state.storyDay || 1) > totalStoryDays;
    const chapter = catalogChapterForDay(Number(state.storyDay || 1));

    _setText('menu-pizzeria-name', state.displayPizzeriaName || 'Cozy Crust');
    _setText('menu-chef-sub', `Chef ${state.displayPlayerName || 'Chef'} • Slot ${state.slotNumber || 1}`);

    const stars = Math.min(5, Math.max(1, Number(prestige.stars || 1)));
    const starsEl = document.getElementById('menu-prestige-stars');
    if (starsEl) {
        starsEl.innerHTML = Array.from({ length: stars }, () =>
            '<img src="/assets/images/ui/icon_star.webp" alt="★" class="w-3.5 h-3.5">'
        ).join('');
    }
    _setText('menu-prestige-title', prestige.tierTitle || 'Cozy Corner');

    _setText('menu-coins', state.coins ?? 55);
    _setText('menu-gems', state.gems ?? 3);

    const linkedUser = profile.linkedUser;
    _setText('menu-account-label', linkedUser ? (linkedUser.username || linkedUser.name) : 'Account');
    _setText('menu-chef-rank', `Lv ${state.chefLevel || 1} • ${rank.title || 'Apprentice Baker'}`);
    _setText('menu-day-pill', `Day ${state.currentDay || 1} • ${isEndless ? 'Endless' : `Ch.${state.currentChapter || 1}`}`);
    _setText('menu-chapter-title', isEndless ? 'Maple Street Legend' : (chapter?.title || 'Grand Opening on Maple Street'));
    _setText('menu-continue-label', state.hasStarted ? `Play Day ${state.currentDay || 1}` : 'Start Playing');

    const ownedDecor = (state.ownedDecorIds || []).length;
    const totalDecor = (catalogs.decorItems || []).length || 154;
    _setText('menu-decor-count', `${ownedDecor}/${totalDecor}`);

    const boughtUpgrades = Object.values(state.upgradeTiers || {}).reduce((sum, v) => sum + Number(v || 0), 0);
    const totalUpgradeTiers = (catalogs.upgrades || []).reduce((sum, u) => sum + Number(u.maxTier || 0), 0) || 30;
    _setText('menu-upgrades-count', `${boughtUpgrades}/${totalUpgradeTiers}`);

    const hiredStaff = Object.keys(state.hiredStaffLevels || {}).length;
    const totalStaff = (catalogs.staffMembers || []).length || 5;
    _setText('menu-staff-count', `${hiredStaff}/${totalStaff}`);

    const unlockedRecipes = (state.unlockedRecipes || []).length;
    const totalRecipes = (catalogs.recipes || []).length || 18;
    _setText('menu-recipes-count', `${unlockedRecipes}/${totalRecipes}`);

    const completedCh = (state.completedChapters || []).length;
    const totalCh = (catalogs.chapters || []).length || 45;
    _setText('menu-chapters-count', `${completedCh}/${totalCh} Ch.`);

    _setText('menu-pie-stats', `${state.totalPizzasServed || 0} pizzas · Best streak ${state.bestPerfectStreak || 0}`);
    _setText('menu-goals-label', state.claimableAchievementCount ? 'Rewards ready' : 'Medals & gems');
    const claimable = Number(state.claimableAchievementCount || 0);
    const badge = document.getElementById('menu-ach-badge');
    if (badge) {
        badge.textContent = claimable;
        badge.classList.toggle('hidden', claimable <= 0);
    }

    const mutedAll = Boolean(settings.bgmMuted) && Boolean(settings.sfxMuted);
    const soundIcon = document.getElementById('menu-sound-icon');
    if (soundIcon) {
        soundIcon.src = mutedAll ? '/assets/images/ui/icon_sound_off.webp' : '/assets/images/ui/icon_sound_on.webp';
    }
}

async function _onContinueOrStart() {
    CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
    const state = getState();

    // Instant entry when profile is already set up and started
    if (state.profileSetupDone && state.hasStarted) {
        _navigateTo('morning');
        return;
    }

    const btn = document.getElementById('btn-menu-continue');
    if (btn) btn.disabled = true;

    try {
        if (!state.profileSetupDone) {
            const ok = await showShopSetupModal({ dismissible: true });
            if (!ok) {
                if (btn) btn.disabled = false;
                return;
            }
        }

        const latest = getState();
        latest.hasStarted = true;
        _navigateTo('morning');

        CozyApi.ensureStarted()
            .then((res) => applyServerPayload(res))
            .catch((err) => CozyNotice.show('Sync notice', err.message, 'warning'));
    } catch (err) {
        CozyNotice.show('Could not open shop', err.message, 'error');
    } finally {
        if (btn) btn.disabled = false;
    }
}

async function _onNewGame() {
    CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
    const state = getState();
    const slotNum = Number(state.slotNumber || 1);

    const confirmed = await CozyModal.confirm({
        title: `Reset Slot ${slotNum}?`,
        message: `Start a new game in <strong>Slot ${slotNum}</strong>? Your current save in this slot will be erased.`,
        confirmLabel: 'Start Over',
        confirmClass: 'cozy-btn-danger',
    });
    if (!confirmed) return;

    try {
        const res = await CozyApi.startFreshInSlot(slotNum);
        applyServerPayload(res);
        await showShopSetupModal({ dismissible: true });
        refreshMainMenu();
    } catch (err) {
        CozyNotice.show('Reset failed', err.message, 'error');
    }
}

function _onToggleSound() {
    const cur = getSettings();
    const nextMuted = !(Boolean(cur.bgmMuted) && Boolean(cur.sfxMuted));
    const nextSettings = {
        ...cur,
        bgmMuted: nextMuted,
        sfxMuted: nextMuted,
    };
    CozyAudio.applySettings(nextSettings);
    applyServerPayload({ settings: nextSettings });
    refreshMainMenu();

    CozyApi.updateSettings(nextSettings)
        .then((res) => {
            applyServerPayload(res);
            refreshMainMenu();
        })
        .catch(() => {});
}

function _onChefTap() {
    const heart = document.querySelector('.chef-heart');
    heart?.getAnimations().forEach((animation) => animation.cancel());
    heart?.animate([{ opacity: 1, transform: 'translateY(0)' }, { opacity: 0, transform: 'translateY(-24px)' }], { duration: 600, easing: 'ease-out' });
    CozyAudio.playSfx(AUDIO_PATHS.sfxCoinChime);
    CozyAudio.haptic(false);

    const sprite = document.getElementById('menu-chef-sprite');
    if (sprite) {
        sprite.src = '/assets/images/characters/main_chef_happy.webp';
        clearTimeout(_chefHappyTimer);
        _chefHappyTimer = setTimeout(() => {
            sprite.src = '/assets/images/characters/main_chef_placeholder.webp';
        }, 560);
    }
}

function _showHowToPlayGuide() {
    CozyModal.show({
        title: 'How to Play',
        icon: '/assets/images/ui/icon_book.webp',
        body: `
            <div class="space-y-2 text-xs font-bold text-[#4B4756]">
                <div class="cozy-card-flat bg-[#FAF4EA] p-2.5">
                    <div class="font-black text-[#3A2E34]">1. Take Orders</div>
                    <p>Read what each customer asks for. Tap <strong>What?</strong> if an order sounds tricky, or check the <strong>Order</strong> slip in the kitchen.</p>
                </div>
                <div class="cozy-card-flat bg-[#FAF4EA] p-2.5">
                    <div class="font-black text-[#3A2E34]">2. Make the Pizza</div>
                    <p><strong>Base:</strong> Pick Classic or Wheat dough, then spread sauce and cheese evenly (90%+).<br>
                    <strong>Toppings:</strong> Tap the pizza to add toppings, matching left/right half orders.<br>
                    <strong>Oven:</strong> Bake until the marker reaches the green zone, then pull it out.<br>
                    <strong>Slice &amp; Box:</strong> Swipe across the center for the exact slice count, then serve.</p>
                </div>
                <div class="cozy-card-flat bg-[#FAF4EA] p-2.5">
                    <div class="font-black text-[#3A2E34]">3. Upgrade Your Shop</div>
                    <p>Spend coins and gems on decor, theme sets, kitchen upgrades, and staff to boost tips, speed, and patience across 45 chapters.</p>
                </div>
            </div>
        `,
    });
}

function _setText(id, val) {
    const el = document.getElementById(id);
    if (el) el.textContent = String(val ?? '');
}