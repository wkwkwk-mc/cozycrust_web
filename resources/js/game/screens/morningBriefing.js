import { CozyApi } from '../api.js';
import { AUDIO_PATHS, CozyAudio } from '../audio.js';
import { personalizeText } from '../assets.js';
import { RestaurantStageRenderer } from '../restaurantRenderer.js';
import { showChapterMissionModal } from '../ui/gameModals.js';
import { getRipeGardenCount, openGardenModal } from '../ui/gardenModal.js';
import { openDailyChallengeModal } from '../ui/dailyChallengeModal.js';
import { openUserManual } from '../ui/userManual.js';
import { CozyNotice } from '../ui/toast.js';
import {
    applyServerPayload,
    catalogChapterForDay,
    getCatalogs,
    getState,
    weatherForDay,
} from '../store.js';

let _navigateTo = null;
let _openSubScreen = null;
let _renderer = null;
let _cardMinimized = false;
let _isEndlessMode = false;

export function initMorningBriefing({ navigateTo, openSubScreen }) {
    _navigateTo = navigateTo;
    _openSubScreen = openSubScreen;

    document.getElementById('btn-morning-back')?.addEventListener('click', () => {
        CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
        _navigateTo('main-menu');
    });

    document.getElementById('btn-morning-open-shop')?.addEventListener('click', () => _launchDay({ startAtOpening: true }));
    document.getElementById('btn-morning-hide-ui')?.addEventListener('click', _hideUi);
    document.getElementById('btn-morning-show-ui')?.addEventListener('click', _showUi);
    document.getElementById('btn-morning-manual')?.addEventListener('click', () => {
        CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
        openUserManual('basics');
    });
    document.getElementById('btn-morning-garden')?.addEventListener('click', () => {
        CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
        openGardenModal({ onUpdated: () => refreshMorningBriefing() });
    });
    const openChallenge = () => {
        openDailyChallengeModal({
            onStartChallenge: (challengeData) => _navigateTo('floor', { challengeData }),
        });
    };
    document.getElementById('btn-morning-challenge')?.addEventListener('click', () => {
        CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
        openChallenge();
    });
    window.addEventListener('cozy:open-daily-challenge', () => {
        openChallenge();
    });
    document.getElementById('btn-morning-card-toggle')?.addEventListener('click', () => {
        CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
        _setCardMinimized(!_cardMinimized);
    });
    document.getElementById('btn-morning-steps')?.addEventListener('click', () => {
        CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
        const state = getState();
        const ch = catalogChapterForDay(Number(state.storyDay || 1));
        if (ch) {
            showChapterMissionModal(ch.chapterNumber, {
                onLaunchRetry: (retryOpts) => _launchDay(retryOpts),
            });
        }
    });

    document.querySelectorAll('#screen-morning [data-nav]').forEach((btn) => {
        btn.addEventListener('click', () => {
            CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
            _openSubScreen(btn.dataset.nav);
        });
    });
}

export function enterMorningBriefing() {
    _showUi();
    _setCardMinimized(false);
    refreshMorningBriefing();
    _startPreviewStage();
}

export function exitMorningBriefing() {
    _renderer?.stop();
}

export function refreshMorningBriefing() {
    const state = getState();
    const catalogs = getCatalogs();
    const constants = catalogs.constants || {};
    const totalStoryDays = Number(constants.totalStoryDays || 270);
    const storyDay = Number(state.storyDay || 1);
    const currentDay = Number(state.currentDay || 1);
    const isEndless = storyDay > totalStoryDays || !(catalogs.chapters || []).length;
    _isEndlessMode = isEndless;

    const chapter = catalogChapterForDay(storyDay);
    const chNum = chapter?.chapterNumber || Number(state.currentChapter || 1);
    const mastery = (state.chapterMastery || {})[String(chNum)] || {};

    const beats = chapter?.beats || [];
    const completed = new Set(state.completedStoryBeats || []);
    const scheduledBeat = beats.find((b) => b.triggerDay <= storyDay && !completed.has(b.id))
        || beats.find((b) => b.triggerDay === storyDay)
        || null;

    const shopName = state.displayPizzeriaName || 'Cozy Crust';
    const isRetryShift = Boolean(mastery.inRetryShift);

    let badge = `${shopName} | Day ${currentDay} (Endless)`;
    if (!isEndless && chapter) {
        const chDay = Math.max(1, storyDay - chapter.startDay + 1);
        const chLen = Math.max(1, chapter.endDay - chapter.startDay + 1);
        badge = isRetryShift
            ? `${shopName} | Ch.${chNum} Replay`
            : `${shopName} | Ch.${chNum} (Day ${chDay}/${chLen})`;
    }
    _setText('morning-shop-badge', badge);

    _setText('morning-coins', state.coins ?? 55);
    _setText('morning-gems', state.gems ?? 3);

    const weather = weatherForDay(currentDay);
    _setText('morning-chapter-pill', isEndless ? `Day ${currentDay} Endless` : `Chapter ${chNum}`);
    _setText('morning-weather-badge', weather.buffBadge);
    _setText('morning-weather-title', `${weather.title} — ${weather.subtitle}`);

    const rawHeadline = scheduledBeat?.headline
        || (isEndless ? `DAY ${currentDay}: ${shopName.toUpperCase()} FAVORITE!` : `SUNNY MORNING AT ${shopName.toUpperCase()}`);
    const rawBody = scheduledBeat?.newsBody
        || (isEndless
            ? `${state.totalPizzasServed || 0} pizzas baked at {shop}. Neighbors are lining up down Maple Street!`
            : chapter?.summary || '');

    _setText('morning-headline', personalizeText(rawHeadline, state).toUpperCase());
    _setText('morning-news-body', personalizeText(rawBody, state));

    const masteryBox = document.getElementById('morning-mastery-box');
    if (masteryBox) masteryBox.classList.toggle('hidden', isEndless);

    if (!isEndless) {
        const pct = Number(mastery.pct ?? 0);
        const choiceScore = Number(mastery.choiceScore ?? 0);
        const orderScore = Number(mastery.orderScore ?? 0);
        const perfectPies = Number(mastery.perfectPies ?? 0);
        const craftGoal = Number(mastery.craftGoal ?? 2);

        _setText('morning-mastery-title', `Chapter ${chNum} Progress`);
        _setText('morning-mastery-pct', `${pct}%`);
        _setText('morning-mini-pct', `${pct}%`);
        const bar = document.getElementById('morning-mastery-bar');
        if (bar) bar.style.width = `${Math.min(100, Math.max(0, pct))}%`;
        _setText(
            'morning-mastery-breakdown',
            `Choices ${choiceScore}/30 • Story Order ${orderScore}/35 • Pizzas ${Math.min(perfectPies, craftGoal)}/${craftGoal}`
        );
    }

    _setCardMinimized(_cardMinimized);
    _setText('morning-quests-preview', `3 Daily Quests Ready for Day ${currentDay}`);
    _setText('morning-open-day-num', currentDay);

    const viralBanner = document.getElementById('morning-viral-banner');
    if (viralBanner) {
        viralBanner.classList.toggle('hidden', !state.perks?.viralBuzzActive);
    }

    const ripeCount = getRipeGardenCount();
    const gardenBadge = document.getElementById('morning-garden-badge');
    if (gardenBadge) {
        gardenBadge.textContent = ripeCount;
        gardenBadge.classList.toggle('hidden', ripeCount <= 0);
    }
}

function _setCardMinimized(minimized) {
    _cardMinimized = Boolean(minimized);
    const card = document.getElementById('morning-news-card');
    const content = document.getElementById('morning-news-content');
    const btn = document.getElementById('btn-morning-card-toggle');
    const miniPct = document.getElementById('morning-mini-pct');

    if (card) card.dataset.minimized = String(_cardMinimized);
    content?.classList.toggle('hidden', _cardMinimized);
    if (miniPct) miniPct.classList.toggle('hidden', !_cardMinimized || _isEndlessMode);
    if (btn) {
        btn.textContent = _cardMinimized ? 'Maximize' : 'Minimize';
        btn.setAttribute('aria-expanded', String(!_cardMinimized));
    }
}

function _startPreviewStage() {
    const canvas = document.getElementById('morning-interior-canvas');
    if (!canvas) return;
    if (!_renderer) {
        _renderer = new RestaurantStageRenderer(canvas, getCatalogs(), true);
    }
    const state = getState();
    _renderer.setSceneState({
        equippedDecor: state.equippedDecor || {},
        equippedExteriorSkins: state.equippedExteriorSkins || {},
        decorPositions: state.decorPositions,
        diningCapacity: 4,
        tipJarTier: Number((state.upgradeTiers || {}).golden_tip_jar || 0),
        activeAssistantId: (state.activeStaffIds || [])[0] || null,
    });
    _renderer.start();
}

async function _launchDay(options) {
    const btn = document.getElementById('btn-morning-open-shop');
    if (btn) btn.disabled = true;
    CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);

    try {
        const res = await CozyApi.startDay(options);
        applyServerPayload(res);
        _navigateTo('floor', { dayData: res.dayData });
    } catch (err) {
        CozyNotice.show('Could not start day', err.message, 'error');
    } finally {
        if (btn) btn.disabled = false;
    }
}

function _hideUi() {
    CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
    document.getElementById('morning-ui-layer')?.classList.add('hidden');
    document.getElementById('btn-morning-show-ui')?.classList.remove('hidden');
}

function _showUi() {
    document.getElementById('morning-ui-layer')?.classList.remove('hidden');
    document.getElementById('btn-morning-show-ui')?.classList.add('hidden');
}

function _setText(id, val) {
    const el = document.getElementById(id);
    if (el) el.textContent = String(val ?? '');
}
