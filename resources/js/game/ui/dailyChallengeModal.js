import { CozyApi } from '../api.js';
import { AUDIO_PATHS, CozyAudio } from '../audio.js';
import { escapeHtml, formatCurrencyHtml } from '../assets.js';
import { CozyModal } from './modal.js';
import { CozyNotice } from './toast.js';

export async function openDailyChallengeModal({ onStartChallenge } = {}) {
    CozyModal.show({
        title: 'Daily Rush Challenge',
        icon: '/assets/images/ui/icon_trophy.webp',
        size: 'lg',
        body: '<div class="py-8 text-center text-sm font-extrabold text-[#4B4756]">Loading today\'s Rush Challenge &amp; leaderboard...</div>',
    });

    try {
        const data = await CozyApi.fetchDailyChallenge();
        const bodyEl = document.getElementById('cozy-modal-body');
        if (!bodyEl || !CozyModal.isOpen()) return;

        const leaderboard = data.leaderboard || [];
        const myBest = data.myBest || null;
        const rewardClaimed = Boolean(data.rewardClaimedToday);
        const rewardCoins = Number(data.rewardCoins || 120);
        const rewardGems = Number(data.rewardGems || 5);
        const rewardHtml = formatCurrencyHtml(rewardCoins, rewardGems, { sizeClass: 'w-3.5 h-3.5' });

        bodyEl.innerHTML = `
            <div class="space-y-3">
                <div class="cozy-card-flat bg-[#FFF6DE] p-3.5 flex items-center justify-between gap-3 flex-wrap">
                    <div class="space-y-1 min-w-0">
                        <div class="flex items-center gap-2 flex-wrap">
                            <span class="px-2 py-0.5 rounded-lg bg-[#E07A5F] text-white border border-[#3A2E34] text-[11px] font-black">${escapeHtml(data.date || 'Today')}</span>
                            <span class="text-sm font-black text-[#3A2E34]">${escapeHtml(data.title || 'Daily Rush Challenge')}</span>
                        </div>
                        <p class="text-xs font-bold text-[#4B4756]">
                            Bake 4 seeded specialty rush orders back-to-back with unlimited challenge pantry. Score points for craft accuracy, zero waste (+200), and speed!
                        </p>
                        <div class="flex items-center gap-2 flex-wrap pt-0.5">
                            ${rewardClaimed
                                ? '<span class="px-2 py-0.5 rounded-lg bg-[#EAF4EE] border border-[#568971] text-[11px] font-black text-[#2D5940]">✓ Daily Bonus Claimed Today</span>'
                                : `<span class="px-2 py-0.5 rounded-lg bg-[#FFFDF8] border border-[#3A2E34] text-[11px] font-black text-[#3A2E34] inline-flex items-center gap-1">First Run Bonus: ${rewardHtml}</span>`}
                            ${myBest
                                ? `<span class="px-2 py-0.5 rounded-lg bg-[#EAF4EE] border border-[#3A2E34] text-[11px] font-black text-[#2D5940]">Your Best: ${Number(myBest.score || 0)} pts (${myBest.perfectOrders || 0}/4 Perfect)</span>`
                                : ''}
                        </div>
                    </div>
                    <button type="button" id="btn-start-daily-rush" class="cozy-btn cozy-btn-terracotta px-5 py-2.5 text-sm shrink-0">
                        <img src="/assets/images/ui/icon_flame.webp" alt="" class="w-5 h-5">
                        <span>${myBest ? 'Beat Your Score!' : 'Start Daily Rush!'}</span>
                    </button>
                </div>

                <div class="space-y-1.5">
                    <div class="flex items-center justify-between text-xs font-black text-[#3A2E34]">
                        <span>Top 20 Chefs Today</span>
                        <span class="text-[#568971]">${leaderboard.length} ranked ${leaderboard.length === 1 ? 'run' : 'runs'}</span>
                    </div>
                    <div class="cozy-card-flat bg-[#FFFDF8] overflow-hidden max-h-56 overflow-y-auto">
                        ${leaderboard.length === 0 ? `
                            <div class="p-5 text-center text-xs font-extrabold text-[#4B4756]">
                                No chefs have posted a score yet today — set the #1 benchmark!
                            </div>
                        ` : `
                            <table class="w-full text-left text-xs">
                                <thead class="bg-[#F0E4D2] text-[#3A2E34] border-b border-[#3A2E34] sticky top-0">
                                    <tr>
                                        <th class="py-1.5 px-2.5 font-black w-12">#</th>
                                        <th class="py-1.5 px-2.5 font-black">Chef &amp; Shop</th>
                                        <th class="py-1.5 px-2.5 font-black text-right">Score</th>
                                        <th class="py-1.5 px-2.5 font-black text-right">Perfects</th>
                                        <th class="py-1.5 px-2.5 font-black text-right">Time</th>
                                    </tr>
                                </thead>
                                <tbody class="divide-y divide-[#F0E4D2]">
                                    ${leaderboard.map((row) => `
                                        <tr class="${row.isYou || row.isMe ? 'bg-[#EAF4EE] font-black' : 'font-bold'}">
                                            <td class="py-1.5 px-2.5 font-black text-[#C0583D]">#${row.rank}</td>
                                            <td class="py-1.5 px-2.5">
                                                <div class="text-[#3A2E34] font-black truncate max-w-[14rem]">${escapeHtml(row.chefName || row.playerName || 'Chef')}</div>
                                                <div class="text-[10px] text-[#4B4756] truncate max-w-[14rem]">${escapeHtml(row.pizzeriaName || 'Cozy Crust')}</div>
                                            </td>
                                            <td class="py-1.5 px-2.5 text-right font-black text-[#2D5940] tabular-nums">${Number(row.score || 0)}</td>
                                            <td class="py-1.5 px-2.5 text-right tabular-nums">${Number(row.perfectOrders || 0)}/4</td>
                                            <td class="py-1.5 px-2.5 text-right tabular-nums">${Number(row.elapsedSeconds || 0)}s</td>
                                        </tr>
                                    `).join('')}
                                </tbody>
                            </table>
                        `}
                    </div>
                </div>
            </div>
        `;

        document.getElementById('btn-start-daily-rush')?.addEventListener('click', () => {
            CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
            CozyModal.close();
            onStartChallenge?.(data);
        });
    } catch (err) {
        CozyModal.close();
        CozyNotice.show('Daily Challenge unavailable', err.message, 'warning');
    }
}
