import { coinIconHtml, escapeHtml, formatZoneLabel } from '../assets.js';
import { AUDIO_PATHS, CozyAudio } from '../audio.js';
import { catalogIngredient, getCatalogs, getState } from '../store.js';

const SAUCES = {
    tomato: 'Tomato',
    pesto: 'Basil pesto',
    whiteGarlic: 'Garlic cream',
    none: 'No sauce',
};

function baseDetails(spec, cheese, slices) {
    return `${spec.dough === 'wheat' ? 'Wheat' : 'Classic'} dough · ${SAUCES[spec.sauce] || 'Tomato'} · ${cheese ? 'Cheese' : 'No cheese'} · ${slices} slices`;
}

function resolvePageSize(tab, activePie) {
    if (activePie) return 6;
    const w = document.getElementById('cozy-root')?.clientWidth || window.innerWidth || 1280;
    const isTablet = w <= 1080;
    if (tab === 'ingredients') {
        return isTablet ? 10 : 20;
    }
    return isTablet ? 9 : 18;
}

export function renderRecipeBook(container, activePie = null) {
    if (!container) return;
    const catalogs = getCatalogs();
    const state = getState();

    let tab = 'recipes';
    const pagesByTab = { recipes: 1, ingredients: 1 };

    container.innerHTML = `<div class="flex flex-col h-full min-h-0 gap-2">
        ${activePie ? `<p class="cozy-pill bg-[#FFF6DE]">Current order · ${escapeHtml(activePie.recipeName)} · ${escapeHtml(baseDetails(activePie, activePie.wantCheese, activePie.targetSlices))}</p>` : ''}
        <nav class="flex gap-2 shrink-0">
            <button type="button" data-tab="recipes" class="cozy-btn px-4 py-2 text-xs sm:text-sm">Recipes (${(catalogs.recipes || []).length})</button>
            <button type="button" data-tab="ingredients" class="cozy-btn px-4 py-2 text-xs sm:text-sm">Toppings (${(catalogs.ingredients || []).length})</button>
        </nav>
        <div class="flex-1 min-h-0 flex flex-col gap-2" data-pages></div>
    </div>`;

    const pages = container.querySelector('[data-pages]');

    function renderPager(page, totalPages, start, end, total) {
        if (totalPages <= 1) return '';
        const nums = [];
        const windowSize = 5;
        let first = Math.max(1, page - Math.floor(windowSize / 2));
        let last = Math.min(totalPages, first + windowSize - 1);
        if (last - first + 1 < windowSize) {
            first = Math.max(1, last - windowSize + 1);
        }
        for (let p = first; p <= last; p++) {
            nums.push(
                `<button type="button" data-rb-page="${p}" class="cozy-btn cozy-page-btn ${p === page ? 'cozy-btn-terracotta' : 'cozy-btn-cream'}">${p}</button>`
            );
        }
        return `
            <div class="cozy-pagination">
                <span class="text-xs font-extrabold text-[#4B4756] shrink-0">Showing ${start}–${end} of ${total}</span>
                <div class="cozy-page-pills">
                    <button type="button" data-rb-page="${Math.max(1, page - 1)}" class="cozy-btn cozy-page-btn cozy-btn-cream" ${page <= 1 ? 'disabled' : ''}>&lsaquo; Prev</button>
                    ${nums.join('')}
                    <button type="button" data-rb-page="${Math.min(totalPages, page + 1)}" class="cozy-btn cozy-page-btn cozy-btn-cream" ${page >= totalPages ? 'disabled' : ''}>Next &rsaquo;</button>
                </div>
            </div>
        `;
    }

    function showList() {
        const isRecipes = tab === 'recipes';
        const list = catalogs[tab] || [];
        const unlocked = new Set(isRecipes ? (state.unlockedRecipes || []) : (state.unlockedIngredients || []));
        const pageSize = resolvePageSize(tab, activePie);

        container.querySelectorAll('[data-tab]').forEach((btn) => {
            btn.classList.toggle('cozy-btn-terracotta', btn.dataset.tab === tab);
            btn.classList.toggle('cozy-btn-cream', btn.dataset.tab !== tab);
            btn.setAttribute('aria-pressed', String(btn.dataset.tab === tab));
        });

        const total = list.length;
        const totalPages = Math.max(1, Math.ceil(total / pageSize));
        const current = Math.min(totalPages, Math.max(1, Number(pagesByTab[tab] || 1)));
        pagesByTab[tab] = current;
        const offset = (current - 1) * pageSize;
        const slice = list.slice(offset, offset + pageSize);
        const start = total === 0 ? 0 : offset + 1;
        const end = Math.min(total, offset + pageSize);

        const gridClass = activePie ? 'cozy-grid-cards' : 'cozy-grid-recipes';

        pages.innerHTML = `
            <div class="flex-1 min-h-0 cozy-scroll pr-0.5">
                <div class="${gridClass}">
                    ${slice.map((item) => {
                        const summaryHtml = isRecipes
                            ? `<span class="inline-flex items-center gap-1">${item.basePrice}${coinIconHtml('w-3 h-3')} · ${item.defaultSlices} slices</span>`
                            : `${escapeHtml(`${item.standardPortion} pieces per pizza`)}`;
                        return `<button type="button" data-entry="${escapeHtml(item.id)}" class="cozy-card p-3 text-left flex flex-col gap-1.5 ${unlocked.has(item.id) ? '' : 'opacity-65'}">
                            <img class="w-12 h-12 object-contain" src="/${escapeHtml(item.assetPath || item.iconAsset)}" alt="">
                            <strong class="block text-xs sm:text-sm text-[#3A2E34] truncate">${escapeHtml(item.name)}</strong>
                            <span class="block text-[11px] font-black text-[#568971]">${summaryHtml}</span>
                            <small class="text-[11px] font-bold text-[#4B4756] leading-snug line-clamp-2">${unlocked.has(item.id) ? escapeHtml(item.description) : `Unlocks at Lv ${item.unlockLevel} or Ch.${item.unlockChapter}`}</small>
                        </button>`;
                    }).join('')}
                </div>
            </div>
            ${renderPager(current, totalPages, start, end, total)}
        `;
    }

    container.querySelector('nav').onclick = (event) => {
        const button = event.target.closest('[data-tab]');
        if (!button) return;
        CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
        tab = button.dataset.tab;
        showList();
    };

    pages.onclick = (event) => {
        const pageBtn = event.target.closest('[data-rb-page]');
        if (pageBtn) {
            const next = Number(pageBtn.dataset.rbPage || 1);
            if (next !== pagesByTab[tab]) {
                CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
                pagesByTab[tab] = next;
                showList();
            }
            return;
        }

        if (event.target.closest('[data-back]')) {
            CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
            showList();
            return;
        }

        const button = event.target.closest('[data-entry]');
        if (!button) return;
        const item = (catalogs[tab] || []).find((entry) => entry.id === button.dataset.entry);
        if (!item) return;

        CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
        let details;
        if (tab === 'ingredients') {
            details = `Use ${item.standardPortion} pieces per pizza. Costs ${item.costPerPortion} coins per portion.`;
        } else {
            const toppings = (item.toppings || []).map((rule) =>
                `${catalogIngredient(rule.toppingId)?.name || rule.toppingId} ×${rule.targetCount}${rule.zone && rule.zone !== 'full' ? ` (${formatZoneLabel(rule.zone)})` : ''}`);
            details = [baseDetails(item, item.hasCheese, item.defaultSlices), toppings.join(', ') || 'No toppings'].join('. ');
        }

        pages.innerHTML = `
            <div class="flex-1 min-h-0 cozy-scroll pr-0.5">
                <article class="cozy-card p-4 sm:p-5 space-y-2.5 max-w-2xl">
                    <button type="button" data-back class="cozy-btn cozy-btn-cream px-4 py-2 text-xs sm:text-sm">&larr; Back</button>
                    <img src="/${escapeHtml(item.iconAsset || item.assetPath)}" alt="" class="w-20 h-20 object-contain">
                    <h3 class="text-base sm:text-lg font-black text-[#3A2E34]">${escapeHtml(item.name)}</h3>
                    <p class="text-xs sm:text-sm font-bold text-[#4B4756] leading-relaxed">${escapeHtml(item.description)}</p>
                    <p class="text-xs sm:text-sm font-black text-[#568971]">${escapeHtml(details)}</p>
                </article>
            </div>
        `;
    };

    showList();
}