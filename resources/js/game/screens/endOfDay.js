import { AUDIO_PATHS, CozyAudio } from '../audio.js';
import { coinIconHtml, escapeHtml, formatCurrencyHtml } from '../assets.js';
import { CozyModal } from '../ui/modal.js';
import { getState } from '../store.js';

let _navigateTo = null;
let _openSubScreen = null;
let _lastSummary = null;

export function initEndOfDay({ navigateTo, openSubScreen }) {
    _navigateTo = navigateTo;
    _openSubScreen = openSubScreen;

    document.querySelectorAll('.eod-tab-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
            CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
            _switchTab(Number(btn.dataset.eodTab));
        });
    });

    document.getElementById('btn-eod-next-day')?.addEventListener('click', () => {
        CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
        _navigateTo('morning');
    });

    document.getElementById('btn-eod-menu')?.addEventListener('click', () => {
        CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
        _navigateTo('main-menu');
    });

    document.querySelectorAll('#screen-end-of-day [data-nav]').forEach((btn) => {
        btn.addEventListener('click', () => {
            CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
            _openSubScreen(btn.dataset.nav);
        });
    });
}

export async function enterEndOfDay(ctx = null) {
    CozyAudio.playBgm(AUDIO_PATHS.bgmStory);
    if (ctx?.summary) _lastSummary = ctx.summary;
    refreshEndOfDay();

    if ((ctx?.unlocks?.length || 0) > 0 || (ctx?.tutorials?.length || 0) > 0) {
        await CozyModal.showRewardSequence(ctx.unlocks || [], ctx.tutorials || []);
        refreshEndOfDay();
    }
}

export function refreshEndOfDay() {
    const state = getState();
    const s = _lastSummary || (state.recentDays || [])[Math.max(0, (state.recentDays || []).length - 1)] || {
        day: Math.max(1, Number(state.currentDay || 2) - 1),
        ordersServed: 0,
        perfectOrders: 0,
        salesCoins: 0,
        tipCoins: 0,
        questCoins: 0,
        questGems: 0,
        autoClaimedQuests: [],
        ingredientCost: 0,
        rentCost: 30,
        xpGained: 0,
        tossedPizzas: 0,
        reviews: [],
    };

    const chNum = Number(state.currentChapter || 1);
    const masteryPct = ((state.chapterMastery || {})[String(chNum)] || {}).pct ?? 0;
    const inRetry = ((state.chapterMastery || {})[String(chNum)] || {}).inRetryShift;

    _setText(
        'eod-title',
        inRetry
            ? `Ch.${chNum} Complete (${masteryPct}% — Replay Available)`
            : `Day ${s.day} Complete (Ch.${chNum} · ${masteryPct}%)`
    );
    _setText('eod-coins', state.coins ?? 55);
    _setText('eod-gems', state.gems ?? 3);
    _setText('eod-orders-chip', `${s.ordersServed || 0} Served · ${s.perfectOrders || 0} Perfect`);

    const reviews = Array.isArray(s.reviews) ? s.reviews : [];
    _setText('eod-reviews-count', reviews.length);

    const rank = (state.perks || {}).chefRank || {};
    const xpCur = Number(state.chefXp || 0);
    const xpNeeded = Math.max(1, Number(state.xpNeeded || 150));
    const xpPct = Math.min(100, Math.round((xpCur / xpNeeded) * 100));

    _setText('eod-rank-title', `Lv ${state.chefLevel || 1} · ${rank.title || 'Apprentice Baker'}`);
    _setText('eod-xp-label', `${xpCur} / ${xpNeeded} XP (+${s.xpGained || 0} today)`);
    const xpBar = document.getElementById('eod-xp-bar');
    if (xpBar) xpBar.style.width = `${xpPct}%`;

    const questCoins = Number(s.questCoins || 0);
    const questGems = Number(s.questGems || 0);
    const autoClaimed = Array.isArray(s.autoClaimedQuests) ? s.autoClaimedQuests : [];

    const netProfit = (Number(s.salesCoins || 0) + Number(s.tipCoins || 0) + questCoins)
        - Number(s.ingredientCost || 0)
        - Number(s.rentCost || 0);

    const coinImg = coinIconHtml('w-4 h-4');
    const trashImg = '<img src="/assets/images/ui/icon_trash.webp" alt="" class="w-4 h-4 inline-block align-[-2px]">';

    const rows = [
        ['Orders Served', `${s.ordersServed || 0} (${s.perfectOrders || 0} Perfect)`, false],
        ['Pizza Sales', `<span class="inline-flex items-center gap-1">+${s.salesCoins || 0}${coinImg}</span>`, true],
        ['Tips', `<span class="inline-flex items-center gap-1">+${s.tipCoins || 0}${coinImg}</span>`, true],
    ];

    if (questCoins > 0 || questGems > 0) {
        rows.push([
            `Auto-Claimed Quests (${autoClaimed.length || 1})`,
            formatCurrencyHtml(questCoins, questGems, { plus: true, sizeClass: 'w-4 h-4' }),
            true,
            'text-[#2D5940]',
        ]);
    }

    rows.push(
        ['Pantry deliveries', `<span class="inline-flex items-center gap-1">&minus;${s.ingredientCost || 0}${coinImg}</span>`, true],
        ['Shop Rent', `<span class="inline-flex items-center gap-1">&minus;${s.rentCost || 0}${coinImg}</span>`, true],
        ['Trashed Pizzas', `<span class="inline-flex items-center gap-1">${s.tossedPizzas || 0}${trashImg}</span>`, true],
        ['Net Profit', `<span class="inline-flex items-center gap-1">${netProfit >= 0 ? '+' : ''}${netProfit}${coinImg}</span>`, true, netProfit >= 0 ? 'text-[#568971]' : 'text-[#C94C4C]']
    );

    const ledgerEl = document.getElementById('eod-ledger-rows');
    if (ledgerEl) {
        const rowsHtml = rows.map(([label, val, isHtml, customColor], idx) => {
            const isLast = idx === rows.length - 1;
            const colorCls = customColor || 'text-[#3A2E34]';
            return `
                <div class="eod-ledger-row">
                    <span class="${isLast ? 'font-black text-[#3A2E34]' : 'text-[#4B4756]'}">${escapeHtml(label)}</span>
                    <span class="font-black ${colorCls}">${isHtml ? val : escapeHtml(val)}</span>
                </div>`;
        }).join('');

        const autoBoxHtml = autoClaimed.length > 0
            ? `<div class="cozy-card-flat bg-[#EAF4EE] border-[#568971] px-3 py-2 mt-2 space-y-1">
                    <div class="text-xs font-black text-[#2D5940]">✓ Unclaimed Quests Auto-Claimed!</div>
                    ${autoClaimed.map((q) => `
                        <div class="flex items-center justify-between gap-2 text-[11px] font-extrabold text-[#2D5940]">
                            <span class="truncate">${escapeHtml(q.title)}</span>
                            <span class="shrink-0">${formatCurrencyHtml(q.rewardCoins, q.rewardGems, { plus: true, sizeClass: 'w-3.5 h-3.5' })}</span>
                        </div>`).join('')}
               </div>`
            : '';

        ledgerEl.innerHTML = rowsHtml + autoBoxHtml;
    }

    const perfPct = s.ordersServed > 0 ? Math.round((s.perfectOrders / s.ordersServed) * 100) : 100;
    const prestige = (state.perks || {}).prestige || {};
    const statsEl = document.getElementById('eod-stats-pills');
    if (statsEl) {
        const pills = [
            ['Accuracy', `${perfPct}%`],
            ['Perfect Streak', `${state.currentPerfectStreak || 0} 🔥`],
            ['Shop Rating', `${prestige.stars || 1} ★`],
            ['No-Waste Days', `${state.zeroWasteDaysStreak || 0}`],
        ];
        statsEl.innerHTML = pills.map(([lbl, val]) => `
            <div class="cozy-card-flat bg-[#FAF4EA] eod-stat-tile">
                <div class="eod-stat-val">${escapeHtml(val)}</div>
                <div class="eod-stat-lbl">${escapeHtml(lbl)}</div>
            </div>`).join('');
    }

    const revEl = document.getElementById('eod-panel-1');
    if (revEl) {
        if (!reviews.length) {
            revEl.innerHTML = '<div class="cozy-card p-6 text-center text-sm font-bold text-[#4B4756] col-span-full">No customer reviews today.</div>';
        } else {
            revEl.innerHTML = reviews.map((r) => {
                const stars = '★'.repeat(r.stars || 3) + '☆'.repeat(5 - (r.stars || 3));
                return `
                    <div class="cozy-card p-4 sm:p-5 flex flex-col gap-3">
                        <div class="flex items-center gap-3">
                            <img src="${r.characterId === 'dispatch' ? '/assets/images/ui/icon_pizza.webp' :
                                `/assets/images/characters/${escapeHtml(r.characterId || 'nonno_bruno')}_${(r.stars || 3) >= 4 && !r.characterId?.startsWith('guest_') ? 'happy' : 'neutral'}.webp`}"
                                 onerror="this.src='/assets/images/ui/icon_people.webp'"
                                 alt="" class="w-16 h-16 rounded-2xl object-contain border-2 border-[#3A2E34] bg-[#FAF4EA] shrink-0">
                            <div class="flex-1 min-w-0">
                                <div class="text-sm sm:text-base font-black text-[#3A2E34] truncate">${escapeHtml(r.characterName || 'Customer')}</div>
                                <div class="text-xs font-extrabold text-[#568971] truncate">${escapeHtml(r.recipeName || '')}</div>
                                <div class="text-sm font-black text-[#D5A14E] mt-0.5">${stars} <span class="text-xs text-[#4B4756]">(${r.scorePct || 0}%)</span></div>
                            </div>
                        </div>
                        <div class="cozy-card-flat bg-[#FAF4EA] p-3.5 space-y-1 flex-1">
                            <div class="text-xs sm:text-sm font-black text-[#C0583D]">${escapeHtml(r.headline || '')}</div>
                            <p class="text-xs sm:text-sm font-bold text-[#4B4756] leading-relaxed">${escapeHtml(r.comment || '')}</p>
                        </div>
                    </div>`;
            }).join('');
        }
    }

    _setText('eod-next-label', `Start Day ${state.currentDay || 2}`);
    _switchTab(0);
}

function _switchTab(idx) {
    [0, 1].forEach((i) => {
        const panel = document.getElementById(`eod-panel-${i}`);
        if (panel) panel.classList.toggle('hidden', i !== idx);
        const btn = document.querySelector(`[data-eod-tab="${i}"]`);
        if (btn) {
            btn.className = `eod-tab-btn cozy-btn ${i === idx ? 'cozy-btn-terracotta' : 'cozy-btn-cream'} px-5 py-2 text-sm`;
        }
    });
    const scrollArea = document.getElementById('eod-scroll-area');
    if (scrollArea) scrollArea.scrollTop = 0;
}

function _setText(id, val) {
    const el = document.getElementById(id);
    if (el) el.textContent = String(val ?? '');
}