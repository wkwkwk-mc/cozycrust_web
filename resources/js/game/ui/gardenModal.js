import { CozyApi } from '../api.js';
import { AUDIO_PATHS, CozyAudio } from '../audio.js';
import { escapeHtml } from '../assets.js';
import { syncPantryButtons } from '../pantry.js';
import { applyServerPayload, getState } from '../store.js';
import { CozyModal } from './modal.js';
import { CozyNotice } from './toast.js';

const CROPS = [
    { id: 'basil', name: 'Sweet Basil', yieldUnits: 18, asset: '/assets/images/ui/garden_basil.webp' },
    { id: 'tomato', name: 'Roma Tomato', yieldUnits: 24, asset: '/assets/images/ui/garden_tomato.webp' },
    { id: 'garlic', name: 'Roast Garlic', yieldUnits: 22, asset: '/assets/images/ui/garden_garlic.webp' },
    { id: 'jalapeno', name: 'Jalapeno', yieldUnits: 26, asset: '/assets/images/ui/garden_jalapeno.webp' },
];

const CROP_BY_ID = new Map(CROPS.map((c) => [c.id, c]));

export function getRipeGardenCount() {
    const plots = getState().gardenPlots || [];
    return plots.filter((p) => p && p.cropId && Number(p.growthStage ?? p.stage ?? 0) >= 3).length;
}

export function openGardenModal({ onUpdated } = {}) {
    let busy = false;

    const getPlots = () => {
        const list = getState().gardenPlots || [];
        const byIndex = new Map(list.map((p) => [Number(p.plotIndex), p]));
        return [0, 1, 2, 3].map((idx) => byIndex.get(idx) || {
            plotIndex: idx,
            cropId: null,
            growthStage: 0,
            lastWateredDay: 0,
        });
    };

    const renderBody = () => {
        const state = getState();
        const curDay = Number(state.currentDay || 1);
        const plots = getPlots();
        const pantryPct = Math.round(Number(state.pantryUnits ?? 100));

        return `
            <div class="space-y-3">
                <div class="cozy-card-flat bg-[#EAF4EE] px-3.5 py-2.5 flex items-center justify-between gap-2 flex-wrap">
                    <div class="text-xs font-extrabold text-[#2D5940]">
                        Grow fresh herbs &amp; veggies for FREE Pantry stock! Plots grow +1 stage each morning, and watering adds +1 stage once per day.
                    </div>
                    <span class="cozy-pill bg-[#FFFDF8] text-xs font-black text-[#2D5940] shrink-0">Pantry ${pantryPct}%</span>
                </div>
                <div class="grid grid-cols-2 gap-2.5">
                    ${plots.map((plot) => {
                        const crop = plot.cropId ? CROP_BY_ID.get(plot.cropId) : null;
                        const stage = Number(plot.growthStage ?? plot.stage ?? 0);
                        const ripe = Boolean(crop && stage >= 3);
                        const wateredToday = Number(plot.lastWateredDay ?? plot.wateredOnDay ?? 0) >= curDay;
                        const pct = Math.min(100, Math.round((stage / 3) * 100));
                        const stageLabel = !crop
                            ? 'Empty Planter'
                            : ripe
                                ? 'Ripe & Ready!'
                                : stage === 2
                                    ? 'Growing Strong (2/3)'
                                    : 'Fresh Sprout (1/3)';

                        return `
                            <div class="cozy-card-flat p-3 flex flex-col justify-between gap-2 ${ripe ? 'bg-[#EAF4EE]' : 'bg-[#FAF4EA]'}">
                                <div class="flex items-center gap-2.5">
                                    <div class="w-16 h-16 rounded-xl border-2 border-[#3A2E34] bg-[#FFFDF8] flex items-center justify-center shrink-0 overflow-hidden">
                                        ${crop
                                            ? `<img src="${crop.asset}" alt="${escapeHtml(crop.name)}" class="w-14 h-14 object-contain" style="transform: scale(${stage === 1 ? 0.72 : stage === 2 ? 0.88 : 1.04});">`
                                            : '<span class="text-xs font-black text-[#8B7D72]">Plot #' + (plot.plotIndex + 1) + '</span>'}
                                    </div>
                                    <div class="flex-1 min-w-0 space-y-1">
                                        <div class="text-sm font-black text-[#3A2E34] truncate">${crop ? escapeHtml(crop.name) : `Planter Box #${plot.plotIndex + 1}`}</div>
                                        <div class="text-[11px] font-extrabold ${ripe ? 'text-[#2D5940]' : 'text-[#4B4756]'}">${stageLabel}</div>
                                        ${crop ? `
                                            <div class="w-full h-2 rounded-full bg-[#F0E4D2] border border-[#3A2E34] overflow-hidden">
                                                <div class="h-full ${ripe ? 'bg-[#568971]' : 'bg-[#E5A93B]'}" style="width:${pct}%"></div>
                                            </div>
                                            <div class="text-[10px] font-black text-[#568971]">Yield: +${crop.yieldUnits} Free Pantry &amp; +12 XP</div>
                                        ` : '<div class="text-[11px] font-bold text-[#6E635C]">Choose seeds below to plant:</div>'}
                                    </div>
                                </div>

                                ${!crop ? `
                                    <div class="grid grid-cols-2 gap-1.5 pt-1">
                                        ${CROPS.map((c) => `
                                            <button type="button" data-garden-plant="${plot.plotIndex}" data-crop-id="${c.id}"
                                                    class="cozy-btn cozy-btn-cream px-2 py-1 text-[11px] justify-start gap-1.5">
                                                <img src="${c.asset}" alt="" class="w-4 h-4 object-contain shrink-0">
                                                <span class="truncate">${escapeHtml(c.name.split(' ').pop())}</span>
                                            </button>
                                        `).join('')}
                                    </div>
                                ` : ripe ? `
                                    <button type="button" data-garden-harvest="${plot.plotIndex}" class="cozy-btn cozy-btn-sage w-full py-1.5 text-xs">
                                        Harvest (+${crop.yieldUnits} Pantry &amp; +12 XP)
                                    </button>
                                ` : `
                                    <button type="button" data-garden-water="${plot.plotIndex}" ${wateredToday ? 'disabled' : ''}
                                            class="cozy-btn ${wateredToday ? 'cozy-btn-cream opacity-65' : 'cozy-btn-butter'} w-full py-1.5 text-xs">
                                        ${wateredToday ? 'Watered Today (Grows Tomorrow)' : 'Water Planter (+1 Stage)'}
                                    </button>
                                `}
                            </div>
                        `;
                    }).join('')}
                </div>
            </div>
        `;
    };

    const reRender = () => {
        const bodyEl = document.getElementById('cozy-modal-body');
        if (!bodyEl || !CozyModal.isOpen()) return;
        bodyEl.innerHTML = renderBody();
        bindEvents();
    };

    const bindEvents = () => {
        const bodyEl = document.getElementById('cozy-modal-body');
        if (!bodyEl) return;

        bodyEl.querySelectorAll('[data-garden-plant]').forEach((btn) => {
            btn.addEventListener('click', async () => {
                if (busy) return;
                busy = true;
                CozyAudio.playSfx(AUDIO_PATHS.sfxToppingPop);
                try {
                    const res = await CozyApi.gardenPlant(Number(btn.dataset.gardenPlant), btn.dataset.cropId);
                    applyServerPayload(res);
                    syncPantryButtons(getState());
                    onUpdated?.();
                    reRender();
                } catch (err) {
                    CozyNotice.show('Could not plant seeds', err.message, 'warning');
                } finally {
                    busy = false;
                }
            });
        });

        bodyEl.querySelectorAll('[data-garden-water]').forEach((btn) => {
            btn.addEventListener('click', async () => {
                if (busy) return;
                busy = true;
                CozyAudio.playSfx(AUDIO_PATHS.sfxSauceSpread, 0.85);
                try {
                    const res = await CozyApi.gardenWater(Number(btn.dataset.gardenWater));
                    applyServerPayload(res);
                    onUpdated?.();
                    reRender();
                } catch (err) {
                    CozyNotice.show('Could not water planter', err.message, 'warning');
                } finally {
                    busy = false;
                }
            });
        });

        bodyEl.querySelectorAll('[data-garden-harvest]').forEach((btn) => {
            btn.addEventListener('click', async () => {
                if (busy) return;
                busy = true;
                try {
                    const res = await CozyApi.gardenHarvest(Number(btn.dataset.gardenHarvest));
                    applyServerPayload(res);
                    syncPantryButtons(getState());
                    CozyAudio.playSfx(AUDIO_PATHS.sfxUnlockFanfare, 0.85);
                    CozyNotice.show(
                        'Fresh Garden Harvest!',
                        `Added +${res.pantryGained || 0} FREE Pantry Units & +${res.xpGained || 12} Chef XP!`,
                        'success'
                    );
                    onUpdated?.();
                    reRender();
                } catch (err) {
                    CozyNotice.show('Could not harvest planter', err.message, 'warning');
                } finally {
                    busy = false;
                }
            });
        });
    };

    CozyModal.show({
        title: 'Rooftop Herb Garden',
        icon: '/assets/images/ui/garden_basil.webp',
        size: 'lg',
        body: renderBody(),
    });
    bindEvents();
}
