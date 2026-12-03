import { renderRecipeBook } from '../ui/recipeBook.js';
import { CozyApi } from '../api.js';
import { AUDIO_PATHS, CozyAudio } from '../audio.js';
import { coinIconHtml, escapeHtml, formatCurrencyHtml, personalizeText, Sprites, versionedAssetUrl } from '../assets.js';
import { RestaurantStageRenderer } from '../restaurantRenderer.js';
import { CozyModal } from '../ui/modal.js';
import { CozyNotice } from '../ui/toast.js';
import { showChapterMissionModal } from '../ui/gameModals.js';
import { openUserManual } from '../ui/userManual.js';
import {
    applyServerPayload,
    catalogDecor,
    catalogExteriorSkin,
    catalogKitchenSkin,
    getCatalogs,
    getSettings,
    getState,
    persistLocalProgress,
} from '../store.js';

let _navigateTo = null;
let _currentKey = 'shop';
let _shopMode = 'decor';
let _selectedDecorSlot = 'wallpaper';
let _upgradesTab = 'equipment';
let _codexTab = 'chapters';
let _previewRenderer = null;
let _previewDecorId = null;
let _previewPackId = null;
let _lastOvenPreviewUrl = '';
const _inFlightOps = new Set();

const _pages = {
    decor: 1,
    packs: 1,
    equipment: 1,
    buddies: 1,
    staff: 1,
    chapters: 1,
    cast: 1,
    achievements: 1,
};

function _pageSizeFor(pageKey) {
    const w = document.getElementById('cozy-root')?.clientWidth || window.innerWidth || 1280;
    const isTablet = w <= 1080;
    const isMedium = w > 1080 && w < 1360;

    switch (pageKey) {
        case 'decor':
            return isTablet ? 8 : 12;
        case 'packs':
            return isTablet ? 4 : 6;
        case 'equipment':
            return isTablet ? 6 : 10;
        case 'buddies':
            return isTablet ? 10 : 20;
        case 'staff':
            return 6;
        case 'chapters':
            return isTablet ? 12 : 15;
        case 'cast':
            return isTablet ? 6 : 12;
        case 'achievements':
            return isTablet ? 9 : (isMedium ? 12 : 18);
        default:
            return 12;
    }
}

export function exitSubScreen() {
    _previewRenderer?.destroy();
    _previewRenderer = null;
    _lastOvenPreviewUrl = '';
    const dialog = document.getElementById('shop-full-preview');
    if (dialog?.open) {
        dialog.close();
    }
}

const DECOR_SLOT_LABELS = [
    ['wallpaper', 'Walls'],
    ['flooring', 'Floor'],
    ['counter', 'Counter'],
    ['awning', 'Awning'],
    ['planter', 'Planters'],
    ['streetSign', 'Street Sign'],
    ['prepSkin', 'Prep Table'],
    ['ovenSkin', 'Oven'],
    ['sliceSkin', 'Slice Deck'],
    ['tables', 'Tables'],
    ['wallArt', 'Wall Art'],
    ['ceilingLights', 'Ceiling'],
    ['windowLights', 'Window'],
    ['floorSign', 'Sign'],
    ['counterLeft', 'Counter L'],
    ['counterRight', 'Counter R'],
    ['pizzaBox', 'Pizza Box'],
    ['pet', 'Shop Pet'],
    ['mascot', 'Mascot'],
];

const KITCHEN_SKIN_SLOTS = new Set(['prepSkin', 'sliceSkin']);
const EXTERIOR_SKIN_SLOTS = new Set(['awning', 'planter', 'streetSign']);
const OPTIONAL_DECOR_SLOTS = new Set(['ceilingLights', 'windowLights', 'floorSign', 'pet', 'mascot']);

export function initSubScreens({ navigateTo }) {
    _navigateTo = navigateTo;
    document.getElementById('btn-sub-manual')?.addEventListener('click', () => {
        CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
        const tabMap = {
            shop: 'shop',
            upgrades: 'staff',
            staff: 'staff',
            recipes: 'prep',
            codex: 'basics',
            achievements: 'basics',
            settings: 'basics',
        };
        openUserManual(tabMap[_currentKey] || 'basics');
    });
}

export function renderSubScreen(key = _currentKey) {
    _currentKey = key;
    _refreshSubHeader();

    const body = document.getElementById('sub-body');
    if (!body) return;
    exitSubScreen();
    body.innerHTML = '';

    switch (key) {
        case 'shop': _renderShop(body); break;
        case 'upgrades': _renderUpgrades(body); break;
        case 'staff': _renderStaff(body); break;
        case 'recipes': renderRecipeBook(body); break;
        case 'codex': _renderCodex(body); break;
        case 'achievements': _renderAchievements(body); break;
        case 'settings': _renderSettings(body); break;
        default: break;
    }
}

function _refreshSubHeader() {
    const state = getState();
    _setText('sub-title', _titleFor(_currentKey));
    _setText('sub-coins', state.coins ?? 55);
    _setText('sub-gems', state.gems ?? 3);
}

function _paginate(items, pageKey) {
    const pageSize = _pageSizeFor(pageKey);
    const total = items.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const current = Math.min(totalPages, Math.max(1, Number(_pages[pageKey] || 1)));
    _pages[pageKey] = current;
    const start = (current - 1) * pageSize;
    return {
        slice: items.slice(start, start + pageSize),
        page: current,
        totalPages,
        total,
        start: total === 0 ? 0 : start + 1,
        end: Math.min(total, start + pageSize),
    };
}

function _renderPaginationHtml(pageInfo, pageKey) {
    if (pageInfo.totalPages <= 1) return '';

    const { page, totalPages, start, end, total } = pageInfo;
    const windowSize = 5;
    let first = Math.max(1, page - Math.floor(windowSize / 2));
    let last = Math.min(totalPages, first + windowSize - 1);
    if (last - first + 1 < windowSize) {
        first = Math.max(1, last - windowSize + 1);
    }

    const nums = [];
    for (let p = first; p <= last; p++) {
        nums.push(
            `<button type="button" data-page-key="${pageKey}" data-page-num="${p}"
                class="cozy-btn cozy-page-btn ${p === page ? 'cozy-btn-terracotta' : 'cozy-btn-cream'}">${p}</button>`
        );
    }

    return `
        <nav class="cozy-pagination" aria-label="Page navigation">
            <span class="text-xs font-extrabold text-[#4B4756] shrink-0">Showing ${start}–${end} of ${total}</span>
            <div class="cozy-page-pills">
                <button type="button" data-page-key="${pageKey}" data-page-num="${Math.max(1, page - 1)}"
                    class="cozy-btn cozy-page-btn cozy-btn-cream" ${page <= 1 ? 'disabled' : ''}>&lsaquo; Prev</button>
                ${nums.join('')}
                <button type="button" data-page-key="${pageKey}" data-page-num="${Math.min(totalPages, page + 1)}"
                    class="cozy-btn cozy-page-btn cozy-btn-cream" ${page >= totalPages ? 'disabled' : ''}>Next &rsaquo;</button>
            </div>
        </nav>
    `;
}

function _bindPagination(root, pageKey, onPageChange) {
    root.querySelectorAll(`[data-page-key="${pageKey}"]`).forEach((btn) => {
        btn.addEventListener('click', () => {
            const next = Number(btn.dataset.pageNum || 1);
            if (next === _pages[pageKey]) return;
            CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
            _pages[pageKey] = next;
            onPageChange();
        });
    });
}

function _refreshShopPrestigePill() {
    const prestige = (getState().perks || {}).prestige || {};
    _setText('shop-prestige-pill', `${prestige.stars || 1}★ ${prestige.tierTitle || 'Cozy Corner'} · Style ${prestige.cozyScore || 0}`);
}

function _renderShop(body) {
    const state = getState();
    const prestige = (state.perks || {}).prestige || {};

    body.innerHTML = `
        <div class="h-full flex flex-col gap-2">
            <div class="flex items-center justify-between gap-2 flex-wrap shrink-0">
                <div class="flex items-center gap-2">
                    <button type="button" id="btn-shop-mode-decor" class="cozy-btn ${_shopMode === 'decor' ? 'cozy-btn-terracotta' : 'cozy-btn-cream'} px-4 py-1.5 text-xs sm:text-sm">Shop Items</button>
                    <button type="button" id="btn-shop-mode-packs" class="cozy-btn ${_shopMode === 'packs' ? 'cozy-btn-terracotta' : 'cozy-btn-cream'} px-4 py-1.5 text-xs sm:text-sm">
                        Theme Sets (${(getCatalogs().seasonalPacks || []).length})
                    </button>
                </div>
                <div class="flex items-center gap-1.5">
                    <span id="shop-prestige-pill" class="cozy-pill bg-[#FFF6DE] text-xs">${prestige.stars || 1}★ ${escapeHtml(prestige.tierTitle || 'Cozy Corner')} · Style ${prestige.cozyScore || 0}</span>
                </div>
            </div>
            <div class="shop-columns">
                <section class="shop-preview-column">
                    <div id="shop-preview-home">
                        <div id="shop-preview-stage">
                            <canvas id="shop-preview-canvas" class="absolute inset-0 w-full h-full touch-canvas"></canvas>
                            <div id="shop-oven" class="hidden absolute inset-0 bg-cover bg-center">
                                <img src="/assets/images/ui/recipe_margherita.webp" alt="" class="preview-pizza">
                            </div>
                        </div>
                    </div>
                    <div class="flex items-center justify-between gap-2">
                        <strong id="shop-preview-label" class="text-xs sm:text-sm truncate"></strong>
                        <button id="btn-shop-preview-room" type="button" class="cozy-btn cozy-btn-butter shrink-0 px-3.5 py-1.5 text-xs sm:text-sm">Full View</button>
                    </div>
                </section>
                <div id="shop-sub-content" class="min-w-0 min-h-0 flex flex-col gap-2"></div>
            </div>
            <dialog id="shop-full-preview">
                <div id="shop-expanded-stage"></div>
                <button type="button" class="cozy-btn cozy-btn-cream px-4 py-2 text-xs sm:text-sm">Close</button>
            </dialog>
        </div>
    `;

    _previewRenderer?.destroy();
    _previewRenderer = new RestaurantStageRenderer(document.getElementById('shop-preview-canvas'), getCatalogs(), true);

    const dialog = document.getElementById('shop-full-preview');
    const stage = document.getElementById('shop-preview-stage');
    if (dialog && stage) {
        const closeBtn = dialog.querySelector('button');
        if (closeBtn) closeBtn.onclick = () => dialog.close();
        dialog.onclose = () => document.getElementById('shop-preview-home')?.append(stage);
    }

    const syncModeButtons = () => {
        const dBtn = document.getElementById('btn-shop-mode-decor');
        const pBtn = document.getElementById('btn-shop-mode-packs');
        if (dBtn) dBtn.className = `cozy-btn ${_shopMode === 'decor' ? 'cozy-btn-terracotta' : 'cozy-btn-cream'} px-4 py-1.5 text-xs sm:text-sm`;
        if (pBtn) pBtn.className = `cozy-btn ${_shopMode === 'packs' ? 'cozy-btn-terracotta' : 'cozy-btn-cream'} px-4 py-1.5 text-xs sm:text-sm`;
    };

    const renderShopRightPane = () => {
        const container = document.getElementById('shop-sub-content');
        if (!container) return;
        syncModeButtons();
        _refreshSubHeader();
        _refreshShopPrestigePill();
        if (_shopMode === 'decor') _renderDecorCatalog(container, renderShopRightPane);
        else _renderSeasonalPacks(container, renderShopRightPane);
        _updateShopPreview();
    };

    document.getElementById('btn-shop-mode-decor')?.addEventListener('click', () => {
        if (_shopMode === 'decor') return;
        CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
        _shopMode = 'decor';
        renderShopRightPane();
    });
    document.getElementById('btn-shop-mode-packs')?.addEventListener('click', () => {
        if (_shopMode === 'packs') return;
        CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
        _shopMode = 'packs';
        renderShopRightPane();
    });
    document.getElementById('btn-shop-preview-room')?.addEventListener('click', () => {
        CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
        if (dialog && stage && !dialog.open) {
            dialog.querySelector('#shop-expanded-stage')?.append(stage);
            dialog.showModal();
        }
    });

    renderShopRightPane();
}

function _renderDecorCatalog(container, refreshShop) {
    const state = getState();
    const isKitchenSkinTab = KITCHEN_SKIN_SLOTS.has(_selectedDecorSlot);
    const isExteriorTab = EXTERIOR_SKIN_SLOTS.has(_selectedDecorSlot);
    const allItems = isKitchenSkinTab
        ? (getCatalogs().kitchenSkins || []).filter((k) => k.slot === _selectedDecorSlot)
        : isExteriorTab
            ? (getCatalogs().exteriorSkins || []).filter((e) => e.slot === _selectedDecorSlot)
            : (getCatalogs().decorItems || []).filter((d) => d.slot === _selectedDecorSlot);
    const pageInfo = _paginate(allItems, 'decor');
    const items = pageInfo.slice;
    const ownedSet = new Set(
        isKitchenSkinTab
            ? (state.ownedKitchenSkinIds || [])
            : isExteriorTab
                ? (state.ownedExteriorSkinIds || [])
                : (state.ownedDecorIds || [])
    );
    const equippedMap = isKitchenSkinTab
        ? (state.equippedKitchenSkins || {})
        : isExteriorTab
            ? (state.equippedExteriorSkins || {})
            : (state.equippedDecor || {});
    const equippedId = equippedMap[_selectedDecorSlot] || null;
    const completedSet = new Set(state.completedChapters || []);

    const scrollLeft = container.querySelector('.cozy-scroll-x')?.scrollLeft ?? 0;
    const hadTabFocus = Boolean(document.activeElement?.closest('[data-decor-slot]'));
    const tabsHtml = DECOR_SLOT_LABELS.map(([slot, label]) => `
        <button type="button" data-decor-slot="${slot}"
            class="cozy-btn ${slot === _selectedDecorSlot ? 'cozy-btn-terracotta' : 'cozy-btn-cream'} px-3 py-1.5 text-xs shrink-0">
            ${escapeHtml(label)}
        </button>
    `).join('');

    const cardsHtml = items.map((item) => {
        const isOwned = ownedSet.has(item.id);
        const isEquipped = equippedId === item.id;
        const locked = !isOwned
            && Number(state.currentChapter || 1) < Number(item.requiredChapter || 1)
            && !completedSet.has(Number(item.requiredChapter || 1) - 1);

        const rarity = item.requiredChapter >= 24 ? 'Heirloom' : item.requiredChapter >= 12 ? 'Artisan' : item.requiredChapter >= 4 ? 'Specialty' : 'Everyday';
        const priceHtml = formatCurrencyHtml(item.priceCoins, item.priceGems, {
            zeroLabel: 'Starter',
            sizeClass: 'w-3.5 h-3.5',
        });
        const imgSrc = versionedAssetUrl(item.previewAsset || item.sceneAsset);

        return `
            <div data-shop-item="${escapeHtml(item.id)}" class="cozy-card cursor-pointer p-2.5 flex flex-col items-center gap-1 text-center ${locked ? 'opacity-65' : ''}">
                <img src="${escapeHtml(imgSrc)}"
                     onerror="this.src='/assets/images/ui/icon_shop.webp'"
                     alt="" class="w-16 h-12 object-contain rounded">
                <div class="text-xs font-black text-[#3A2E34] leading-tight line-clamp-1">${escapeHtml(item.name)}</div>
                <div class="text-[10px] font-extrabold text-[#568971] line-clamp-1">${rarity} · ${escapeHtml(item.buffSummary || '')}</div>
                <div class="flex items-center gap-1.5 w-full pt-1 mt-auto">
                    <button type="button" data-preview-decor="${escapeHtml(item.id)}" class="cozy-btn cozy-btn-cream px-2.5 py-1 text-[11px]" aria-label="Preview ${escapeHtml(item.name)}">View</button>
                    ${isEquipped && !isKitchenSkinTab && !isExteriorTab && OPTIONAL_DECOR_SLOTS.has(item.slot)
                        ? `<button type="button" data-unequip-slot="${escapeHtml(item.slot)}" class="cozy-btn cozy-btn-butter flex-1 py-1 text-[11px]">Remove</button>`
                        : isEquipped
                        ? `<span class="flex-1 py-1 text-[11px] font-black text-[#568971]">✓ Placed</span>`
                        : isOwned
                        ? `<button type="button" data-equip-decor="${escapeHtml(item.id)}" class="cozy-btn cozy-btn-sage flex-1 py-1 text-[11px]">Use</button>`
                        : locked
                        ? `<span class="flex-1 py-1 text-[11px] font-black text-[#A76A36]">Ch.${item.requiredChapter}</span>`
                        : `<button type="button" data-buy-decor="${escapeHtml(item.id)}" class="cozy-btn cozy-btn-terracotta flex-1 py-1 text-[11px]">${priceHtml}</button>`}
                </div>
            </div>
        `;
    }).join('');

    container.innerHTML = `
        <div class="flex gap-1.5 cozy-scroll-x pb-1.5 shrink-0">${tabsHtml}</div>
        ${equippedId && ['wallArt','floorSign','counterLeft','counterRight'].includes(_selectedDecorSlot) ? `<label class="text-xs font-bold">Placement <select class="cozy-pill" id="decor-position">${(_selectedDecorSlot.startsWith('counter') ? ['Counter','Left table','Right table'] : ['Original','Alternate','Far side']).map((name, i) => `<option value="${i}" ${i === Number(state.decorPositions?.[_selectedDecorSlot] || 0) ? 'selected' : ''}>${name}</option>`).join('')}</select></label>` : ''}
        <div class="flex-1 min-h-0 cozy-scroll cozy-grid-cards pr-0.5">${cardsHtml}</div>
        ${_renderPaginationHtml(pageInfo, 'decor')}
    `;

    container.querySelector('#decor-position')?.addEventListener('change', async (event) => {
        const select = event.currentTarget;
        const position = Number(select.value);
        select.disabled = true;
        try {
            const res = await CozyApi.equipDecor(equippedId, position);
            if (res?._offlineQueued) {
                state.decorPositions = { ...state.decorPositions, [_selectedDecorSlot]: position };
                persistLocalProgress();
            } else applyServerPayload(res);
            _updateShopPreview();
        } catch (err) {
            select.value = state.decorPositions?.[_selectedDecorSlot] || 0;
            CozyNotice.show('Placement', err.message, 'warning');
        } finally { select.disabled = false; }
    });
    const tab = container.querySelector(`[data-decor-slot="${_selectedDecorSlot}"]`);
    if (tab?.parentElement) {
        tab.parentElement.scrollLeft = scrollLeft;
        tab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        if (hadTabFocus) tab.focus({ preventScroll: true });
    }

    _bindPagination(container, 'decor', () => {
        _renderDecorCatalog(container, refreshShop);
        _updateShopPreview();
    });

    container.querySelectorAll('[data-decor-slot]').forEach((btn) => {
        btn.addEventListener('click', () => {
            CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
            _selectedDecorSlot = btn.dataset.decorSlot;
            _pages.decor = 1;
            _previewDecorId = null;
            _renderDecorCatalog(container, refreshShop);
            _updateShopPreview();
        });
    });

    container.querySelectorAll('[data-shop-item]').forEach((card) => {
        card.addEventListener('click', (event) => {
            if (event.target.closest('button:not([data-preview-decor])')) return;
            _previewDecorId = card.dataset.shopItem;
            CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
            _updateShopPreview();
        });
    });

    container.querySelectorAll('[data-buy-decor]').forEach((btn) => {
        btn.addEventListener('click', () => {
            const itemId = btn.dataset.buyDecor;
            const opKey = `buy_item:${itemId}`;
            if (_inFlightOps.has(opKey)) return;

            const isSkin = KITCHEN_SKIN_SLOTS.has(_selectedDecorSlot);
            const isExt = EXTERIOR_SKIN_SLOTS.has(_selectedDecorSlot);
            const item = isSkin
                ? catalogKitchenSkin(itemId)
                : isExt
                    ? catalogExteriorSkin(itemId)
                    : catalogDecor(itemId);
            if (!item) return;

            const st = getState();
            const coinCost = Number(item.priceCoins || 0);
            const gemCost = Number(item.priceGems || 0);
            const curCoins = Number(st.coins || 0);
            const curGems = Number(st.gems || 0);

            if (curCoins < coinCost || curGems < gemCost) {
                CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
                CozyNotice.show(
                    'Not enough currency',
                    `Need ${coinCost > 0 ? `${coinCost} coins` : ''}${coinCost > 0 && gemCost > 0 ? ' and ' : ''}${gemCost > 0 ? `${gemCost} gems` : ''}.`,
                    'warning'
                );
                return;
            }

            const prevCoins = curCoins;
            const prevGems = curGems;
            const prevOwned = isSkin
                ? [...(st.ownedKitchenSkinIds || [])]
                : isExt
                    ? [...(st.ownedExteriorSkinIds || [])]
                    : [...(st.ownedDecorIds || [])];
            const prevEquipped = isSkin
                ? { ...(st.equippedKitchenSkins || {}) }
                : isExt
                    ? { ...(st.equippedExteriorSkins || {}) }
                    : { ...(st.equippedDecor || {}) };

            st.coins = curCoins - coinCost;
            st.gems = curGems - gemCost;
            if (isSkin) {
                st.ownedKitchenSkinIds = [...new Set([...prevOwned, item.id])];
                st.equippedKitchenSkins = { ...prevEquipped, [item.slot]: item.id };
            } else if (isExt) {
                st.ownedExteriorSkinIds = [...new Set([...prevOwned, item.id])];
                st.equippedExteriorSkins = { ...prevEquipped, [item.slot]: item.id };
            } else {
                st.ownedDecorIds = [...new Set([...prevOwned, item.id])];
                st.equippedDecor = { ...prevEquipped, [item.slot]: item.id };
            }
            _previewDecorId = item.id;
            persistLocalProgress();

            CozyAudio.playSfx(AUDIO_PATHS.sfxCoinChime);
            CozyAudio.haptic(true);
            refreshShop();

            _inFlightOps.add(opKey);
            const req = isSkin
                ? CozyApi.buyKitchenSkin(itemId)
                : isExt
                    ? CozyApi.buyExteriorSkin(itemId)
                    : CozyApi.buyDecor(itemId);
            req
                .then((res) => {
                    applyServerPayload(res);
                    _refreshSubHeader();
                    _refreshShopPrestigePill();
                })
                .catch((err) => {
                    st.coins = prevCoins;
                    st.gems = prevGems;
                    if (isSkin) {
                        st.ownedKitchenSkinIds = prevOwned;
                        st.equippedKitchenSkins = prevEquipped;
                    } else if (isExt) {
                        st.ownedExteriorSkinIds = prevOwned;
                        st.equippedExteriorSkins = prevEquipped;
                    } else {
                        st.ownedDecorIds = prevOwned;
                        st.equippedDecor = prevEquipped;
                    }
                    persistLocalProgress();
                    CozyNotice.show('Cannot buy item', err.message, 'warning');
                    if (_currentKey === 'shop') refreshShop();
                })
                .finally(() => {
                    _inFlightOps.delete(opKey);
                });
        });
    });

    container.querySelectorAll('[data-equip-decor]').forEach((btn) => {
        btn.addEventListener('click', () => {
            const itemId = btn.dataset.equipDecor;
            const isSkin = KITCHEN_SKIN_SLOTS.has(_selectedDecorSlot);
            const isExt = EXTERIOR_SKIN_SLOTS.has(_selectedDecorSlot);
            const item = isSkin
                ? catalogKitchenSkin(itemId)
                : isExt
                    ? catalogExteriorSkin(itemId)
                    : catalogDecor(itemId);
            if (!item) return;

            const st = getState();
            const prevEquipped = isSkin
                ? { ...(st.equippedKitchenSkins || {}) }
                : isExt
                    ? { ...(st.equippedExteriorSkins || {}) }
                    : { ...(st.equippedDecor || {}) };
            if (isSkin) {
                st.equippedKitchenSkins = { ...prevEquipped, [item.slot]: item.id };
            } else if (isExt) {
                st.equippedExteriorSkins = { ...prevEquipped, [item.slot]: item.id };
            } else {
                st.equippedDecor = { ...prevEquipped, [item.slot]: item.id };
            }
            _previewDecorId = item.id;
            persistLocalProgress();

            CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
            refreshShop();

            const req = isSkin
                ? CozyApi.equipKitchenSkin(itemId)
                : isExt
                    ? CozyApi.equipExteriorSkin(itemId)
                    : CozyApi.equipDecor(itemId);
            req
                .then((res) => {
                    applyServerPayload(res);
                    _refreshSubHeader();
                    _refreshShopPrestigePill();
                })
                .catch((err) => {
                    if (isSkin) st.equippedKitchenSkins = prevEquipped;
                    else if (isExt) st.equippedExteriorSkins = prevEquipped;
                    else st.equippedDecor = prevEquipped;
                    persistLocalProgress();
                    CozyNotice.show('Could not place item', err.message, 'error');
                    if (_currentKey === 'shop') refreshShop();
                });
        });
    });

    container.querySelectorAll('[data-unequip-slot]').forEach((btn) => {
        btn.addEventListener('click', () => {
            const slotName = btn.dataset.unequipSlot;
            const st = getState();
            const prevEquipped = { ...(st.equippedDecor || {}) };
            const nextEquipped = { ...prevEquipped };
            delete nextEquipped[slotName];
            st.equippedDecor = nextEquipped;
            _previewDecorId = null;
            persistLocalProgress();

            CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
            refreshShop();

            CozyApi.unequipDecor(slotName)
                .then((res) => {
                    applyServerPayload(res);
                    _refreshSubHeader();
                    _refreshShopPrestigePill();
                })
                .catch((err) => {
                    st.equippedDecor = prevEquipped;
                    persistLocalProgress();
                    CozyNotice.show('Could not remove item', err.message, 'error');
                    if (_currentKey === 'shop') refreshShop();
                });
        });
    });
}

function _renderSeasonalPacks(container, refreshShop) {
    const state = getState();
    const allPacks = getCatalogs().seasonalPacks || [];
    const pageInfo = _paginate(allPacks, 'packs');
    const packs = pageInfo.slice;
    const ownedSet = new Set(state.ownedDecorIds || []);

    const cardsHtml = packs.map((pack) => {
        const ids = pack.decorIds || [];
        let missing = 0;
        let ownedCount = 0;
        let reqChapter = 1;
        for (const id of ids) {
            const item = catalogDecor(id);
            if (!item) continue;
            reqChapter = Math.max(reqChapter, Number(item.requiredChapter || 1));
            if (ownedSet.has(id)) ownedCount++;
            else {
                missing++;
            }
        }
        const fullPrice = pack.fullPriceGems ?? (125 + Math.round(4.5 * Math.min(45, reqChapter)));
        const gemCost = ids.length ? Math.ceil(fullPrice * missing / ids.length) : 0;
        const costHtml = missing === 0
            ? 'Apply Full Set'
            : `<span class="inline-flex items-center gap-1">Buy Set (${formatCurrencyHtml(0, gemCost, { sizeClass: 'w-3.5 h-3.5' })}) · Ch.${reqChapter}</span>`;

        return `
            <div data-shop-pack="${escapeHtml(pack.id)}" class="cozy-card cursor-pointer p-3 flex flex-col justify-between gap-2">
                <div class="space-y-1">
                    <div class="flex items-center justify-between gap-2">
                        <span class="text-xs sm:text-sm font-black text-[#3A2E34] truncate">${escapeHtml(pack.title)}</span>
                        <span class="px-2 py-0.5 rounded bg-[#FFF6DE] border border-[#3A2E34] text-[10px] font-black shrink-0">${escapeHtml(pack.seasonTag)}</span>
                    </div>
                    <p class="text-[11px] font-bold text-[#4B4756] leading-snug line-clamp-2">${escapeHtml(pack.description)}</p>
                    <div class="text-[10px] font-black text-[#568971]">
                        Set Bonus (${pack.setBonusMinPieces}+ placed): ${escapeHtml(pack.setBonusLabel)} · Owned ${ownedCount}/${ids.length}
                    </div>
                </div>
                <div class="flex items-center gap-1.5 pt-1">
                    <button type="button" data-preview-pack="${escapeHtml(pack.id)}" class="cozy-btn cozy-btn-cream px-3 py-1.5 text-xs">View</button>
                    <button type="button" data-buy-pack="${escapeHtml(pack.id)}" data-gem-cost="${gemCost}" data-chapter="${reqChapter}" class="cozy-btn ${missing === 0 ? 'cozy-btn-sage' : 'cozy-btn-terracotta'} flex-1 py-1.5 text-xs">
                        ${costHtml}
                    </button>
                </div>
            </div>`;
    }).join('');

    container.innerHTML = `
        <div class="flex-1 min-h-0 cozy-scroll cozy-grid-packs pr-0.5">${cardsHtml}</div>
        ${_renderPaginationHtml(pageInfo, 'packs')}
    `;

    _bindPagination(container, 'packs', () => {
        _renderSeasonalPacks(container, refreshShop);
        _updateShopPreview();
    });

    container.querySelectorAll('[data-shop-pack]').forEach((card) => {
        card.addEventListener('click', (event) => {
            if (event.target.closest('[data-buy-pack]')) return;
            _previewPackId = card.dataset.shopPack;
            CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
            _updateShopPreview();
        });
    });

    container.querySelectorAll('[data-buy-pack]').forEach((btn) => {
        btn.addEventListener('click', async () => {
            const pack = allPacks.find((entry) => entry.id === btn.dataset.buyPack);
            if (!pack) return;
            const owned = (pack.decorIds || []).every((id) => ownedSet.has(id));
            _previewPackId = pack.id;

            if (owned) {
                const st = getState();
                const prevEquipped = { ...(st.equippedDecor || {}) };
                const nextEquipped = { ...prevEquipped };
                for (const id of pack.decorIds || []) {
                    const item = catalogDecor(id);
                    if (item) nextEquipped[item.slot] = item.id;
                }
                st.equippedDecor = nextEquipped;
                persistLocalProgress();
                CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
                refreshShop();

                CozyApi.applySeasonalPack(pack.id)
                    .then((res) => {
                        applyServerPayload(res);
                        _refreshShopPrestigePill();
                    })
                    .catch((err) => {
                        st.equippedDecor = prevEquipped;
                        persistLocalProgress();
                        CozyNotice.show('Could not apply set', err.message, 'warning');
                        if (_currentKey === 'shop') refreshShop();
                    });
                return;
            }

            const price = Number(btn.dataset.gemCost);
            const reqChapter = Number(btn.dataset.chapter);
            const st = getState();
            const chapterUnlocked = Number(st.currentChapter || 1) >= reqChapter
                || (st.completedChapters || []).includes(reqChapter - 1);
            if (!chapterUnlocked || Number(st.gems || 0) < price) {
                CozyNotice.show('Set unavailable', `Requires Chapter ${reqChapter} and ${price} gems.`, 'warning');
                return;
            }
            btn.disabled = true;
            try {
                const res = await CozyApi.buySeasonalPack(pack.id);
                if (res._offlineQueued) {
                    st.gems = Math.max(0, Number(st.gems || 0) - price);
                    st.ownedDecorIds = [...new Set([...(st.ownedDecorIds || []), ...(pack.decorIds || [])])];
                    st.equippedDecor = { ...(st.equippedDecor || {}) };
                    for (const id of pack.decorIds || []) {
                        const item = catalogDecor(id);
                        if (item) st.equippedDecor[item.slot] = id;
                    }
                    persistLocalProgress();
                } else applyServerPayload(res);
                CozyAudio.playSfx(AUDIO_PATHS.sfxCoinChime);
                refreshShop();
                if (res.unlocks?.length) await CozyModal.showUnlockQueue(res.unlocks);
            } catch (err) {
                CozyNotice.show('Set unavailable', err.message, 'warning');
                btn.disabled = false;
            }
        });
    });
}

function _updateShopPreview() {
    const state = getState();
    const equippedDecor = { ...(state.equippedDecor || {}) };
    const equippedKitchenSkins = { ...(state.equippedKitchenSkins || {}) };
    const equippedExteriorSkins = { ...(state.equippedExteriorSkins || {}) };
    const packs = getCatalogs().seasonalPacks || [];
    const isKitchenSkinTab = _shopMode === 'decor' && KITCHEN_SKIN_SLOTS.has(_selectedDecorSlot);
    const isExteriorTab = _shopMode === 'decor' && EXTERIOR_SKIN_SLOTS.has(_selectedDecorSlot);
    let selectedId;
    let label;
    let kitchenPreviewUrl = '';

    if (_shopMode === 'packs') {
        const featured = packs.length > 0 ? Math.floor((Number(state.currentDay || 1) - 1) / 5) % packs.length : 0;
        const pack = packs.find((entry) => entry.id === _previewPackId) || packs[featured];
        for (const id of pack?.decorIds || []) {
            const item = catalogDecor(id);
            if (item) equippedDecor[item.slot] = item.id;
        }
        selectedId = pack?.id;
        label = pack?.title;
    } else if (isKitchenSkinTab) {
        selectedId = _previewDecorId
            || equippedKitchenSkins[_selectedDecorSlot]
            || (getCatalogs().kitchenSkins || []).find((skin) => skin.slot === _selectedDecorSlot)?.id;
        const skin = catalogKitchenSkin(selectedId);
        label = skin?.name;
        if (skin?.sceneAsset) {
            kitchenPreviewUrl = versionedAssetUrl(skin.sceneAsset);
        }
    } else if (isExteriorTab) {
        selectedId = _previewDecorId
            || equippedExteriorSkins[_selectedDecorSlot]
            || (getCatalogs().exteriorSkins || []).find((ext) => ext.slot === _selectedDecorSlot)?.id;
        const ext = catalogExteriorSkin(selectedId);
        if (ext) equippedExteriorSkins[ext.slot] = ext.id;
        label = ext?.name;
    } else {
        selectedId = _previewDecorId
            || equippedDecor[_selectedDecorSlot]
            || (getCatalogs().decorItems || []).find((item) => item.slot === _selectedDecorSlot)?.id;
        const item = catalogDecor(selectedId);
        if (item) equippedDecor[item.slot] = item.id;
        label = item?.name;
    }

    document.querySelectorAll('[data-preview-decor], [data-preview-pack]').forEach((button) => {
        const selected = (button.dataset.previewDecor || button.dataset.previewPack) === selectedId;
        button.setAttribute('aria-pressed', String(selected));
        button.closest('.cozy-card')?.classList.toggle('shop-selected', selected);
    });

    _setText('shop-preview-label', label || 'Current shop');

    const oven = document.getElementById('shop-oven');
    if (!oven || !_previewRenderer) return;
    const showingOven = _shopMode === 'decor' && _selectedDecorSlot === 'ovenSkin';
    const showingKitchenScene = showingOven || isKitchenSkinTab;
    oven.classList.toggle('hidden', !showingKitchenScene);
    _previewRenderer.canvas.classList.toggle('hidden', showingKitchenScene);
    const previewPizzaImg = oven.querySelector('.preview-pizza');
    if (previewPizzaImg) {
        previewPizzaImg.classList.toggle('hidden', !showingOven);
    }

    if (showingKitchenScene) {
        _previewRenderer.stop();
        const sceneUrl = showingOven
            ? versionedAssetUrl(`/assets/images/kitchen/kitchen_bg_oven_${equippedDecor.ovenSkin || 'oven_brick'}_f0.webp`)
            : kitchenPreviewUrl;
        if (sceneUrl && sceneUrl !== _lastOvenPreviewUrl) {
            Sprites.load(sceneUrl).then((img) => {
                if (!img) return;
                _lastOvenPreviewUrl = sceneUrl;
                const currentOvenEl = document.getElementById('shop-oven');
                if (currentOvenEl) {
                    currentOvenEl.style.backgroundImage = `url('${sceneUrl}')`;
                }
            }).catch(() => {});
        }
    } else {
        _previewRenderer.setSceneState({
            equippedDecor,
            equippedExteriorSkins,
            decorPositions: state.decorPositions,
            diningCapacity: 4,
            tipJarTier: Number(state.upgradeTiers?.golden_tip_jar || 0),
        });
        _previewRenderer.start();
    }
}

function _renderUpgrades(body) {
    const state = getState();
    const upgrades = (getCatalogs().upgrades || []).filter((u) => u.id !== 'dining_annex');
    const tiersMap = state.upgradeTiers || {};

    const ingredients = getCatalogs().ingredients || [];
    const unlockedIng = new Set(state.unlockedIngredients || []);
    const buddies = new Set(state.unlockedToppingBuddies || []);

    body.innerHTML = `
        <div class="h-full flex flex-col gap-2">
            <div class="flex items-center gap-2 shrink-0">
                <button type="button" id="btn-upg-tab-eq" class="cozy-btn ${_upgradesTab === 'equipment' ? 'cozy-btn-terracotta' : 'cozy-btn-cream'} px-4 py-1.5 text-xs sm:text-sm">Kitchen Gear (${upgrades.length})</button>
                <button type="button" id="btn-upg-tab-buddies" class="cozy-btn ${_upgradesTab === 'buddies' ? 'cozy-btn-terracotta' : 'cozy-btn-cream'} px-4 py-1.5 text-xs sm:text-sm">Topping Helpers (${buddies.size}/${ingredients.length})</button>
            </div>
            <div id="upg-tab-list" class="flex-1 min-h-0 flex flex-col gap-2"></div>
        </div>
    `;

    document.getElementById('btn-upg-tab-eq')?.addEventListener('click', () => {
        CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
        _upgradesTab = 'equipment';
        _renderUpgrades(body);
    });
    document.getElementById('btn-upg-tab-buddies')?.addEventListener('click', () => {
        CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
        _upgradesTab = 'buddies';
        _renderUpgrades(body);
    });

    const listEl = document.getElementById('upg-tab-list');
    if (!listEl) return;

    if (_upgradesTab === 'equipment') {
        const pageInfo = _paginate(upgrades, 'equipment');
        listEl.innerHTML = `
            <div class="flex-1 min-h-0 cozy-scroll cozy-grid-wide pr-0.5">${pageInfo.slice.map((u) => {
                const tier = Number(tiersMap[u.id] || 0);
                const maxT = Number(u.maxTier || 3);
                const isMax = tier >= maxT;
                const nextCost = (u.tierCosts || [])[tier] ?? 0;
                const benefit = (u.tierBenefits || [])[isMax ? tier - 1 : tier] || '';
                const pct = Math.round((tier / maxT) * 100);
                return `
                    <div class="cozy-card p-3.5 flex items-center gap-3">
                        <img src="/${escapeHtml(u.iconAsset)}" onerror="this.src='/assets/images/ui/icon_upgrade.webp'" alt="" class="w-12 h-12 object-contain shrink-0">
                        <div class="flex-1 min-w-0 space-y-1.5">
                            <div class="flex items-center justify-between gap-2">
                                <span class="text-xs sm:text-sm font-black text-[#3A2E34] truncate">${escapeHtml(u.name)}</span>
                                <span class="text-xs font-black text-[#568971] shrink-0">Lv ${tier}/${maxT}</span>
                            </div>
                            <p class="text-[11px] font-bold text-[#4B4756] leading-snug">${escapeHtml(isMax ? benefit : `Next: ${benefit}`)}</p>
                            <div class="w-full h-2.5 rounded-full bg-[#F0E4D2] border border-[#3A2E34] overflow-hidden">
                                <div class="h-full bg-[#81B29A]" style="width:${pct}%"></div>
                            </div>
                        </div>
                        ${isMax
                            ? '<span class="px-3 py-1.5 rounded-lg bg-[#EAF4EE] border border-[#3A2E34] text-xs font-black text-[#568971] shrink-0">MAX</span>'
                            : `<button type="button" data-buy-upgrade="${escapeHtml(u.id)}" class="cozy-btn cozy-btn-sage px-3.5 py-2 text-xs sm:text-sm shrink-0">${nextCost}${coinIconHtml('w-3.5 h-3.5')}</button>`}
                    </div>`;
            }).join('')}</div>
            ${_renderPaginationHtml(pageInfo, 'equipment')}
        `;

        _bindPagination(listEl, 'equipment', () => _renderUpgrades(body));

        listEl.querySelectorAll('[data-buy-upgrade]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const upgId = btn.dataset.buyUpgrade;
                const opKey = `buy_upg:${upgId}`;
                if (_inFlightOps.has(opKey)) return;

                const u = upgrades.find((x) => x.id === upgId);
                if (!u) return;

                const st = getState();
                const prevTiers = { ...(st.upgradeTiers || {}) };
                const curTier = Number(prevTiers[upgId] || 0);
                const maxT = Number(u.maxTier || 3);
                if (curTier >= maxT) return;

                const cost = Number((u.tierCosts || [])[curTier] ?? 0);
                const prevCoins = Number(st.coins || 0);
                if (prevCoins < cost) {
                    CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
                    CozyNotice.show('Not enough coins', `Need ${cost} coins for ${u.name}.`, 'warning');
                    return;
                }

                const nextTier = curTier + 1;
                st.coins = prevCoins - cost;
                st.upgradeTiers = { ...prevTiers, [upgId]: nextTier };
                persistLocalProgress();

                _refreshSubHeader();
                _renderUpgrades(body);

                // Show single unlock modal immediately (no duplicate toast)
                CozyModal.showUnlockQueue([{
                    category: 'Equipment Upgrade',
                    title: `${u.name} Tier ${nextTier}`,
                    subtitle: (u.tierBenefits || [])[curTier] || '',
                    assetPath: u.iconAsset,
                    bonusCoins: 0,
                    bonusGems: 0,
                }]);

                _inFlightOps.add(opKey);
                CozyApi.buyUpgrade(upgId)
                    .then((res) => {
                        applyServerPayload(res);
                        _refreshSubHeader();
                    })
                    .catch((err) => {
                        st.coins = prevCoins;
                        st.upgradeTiers = prevTiers;
                        persistLocalProgress();
                        CozyNotice.show('Upgrade unavailable', err.message, 'warning');
                        _refreshSubHeader();
                        if (_currentKey === 'upgrades') _renderUpgrades(body);
                    })
                    .finally(() => {
                        _inFlightOps.delete(opKey);
                    });
            });
        });
    } else {
        const pageInfo = _paginate(ingredients, 'buddies');
        listEl.innerHTML = `
            <div class="flex-1 min-h-0 cozy-scroll cozy-grid-helpers pr-0.5">${pageInfo.slice.map((ing) => {
                const isUnlocked = unlockedIng.has(ing.id);
                const hasBuddy = buddies.has(ing.id);
                const costHtml = formatCurrencyHtml(ing.buddyCoinCost, ing.buddyGemCost, { sizeClass: 'w-3.5 h-3.5' });
                return `
                    <div class="cozy-card p-3 flex items-center gap-3 ${isUnlocked ? '' : 'opacity-55'}">
                        <img src="/${escapeHtml(ing.assetPath)}" alt="" class="w-11 h-11 object-contain shrink-0">
                        <div class="flex-1 min-w-0 space-y-0.5">
                            <div class="text-xs sm:text-sm font-black text-[#3A2E34] truncate">${escapeHtml(ing.name)} Helper</div>
                            <div class="text-[11px] font-bold text-[#4B4756] leading-snug">
                                ${!isUnlocked ? `Unlocks Lv ${ing.unlockLevel} / Ch.${ing.unlockChapter}` : 'One-tap Whole, Left Half, or Right Half!'}
                            </div>
                        </div>
                        ${hasBuddy
                            ? '<span class="text-xs font-black text-[#568971] shrink-0">★ Owned</span>'
                            : !isUnlocked
                            ? '<span class="text-xs font-black text-[#A76A36] shrink-0">Locked</span>'
                            : `<button type="button" data-buy-buddy="${escapeHtml(ing.id)}" class="cozy-btn cozy-btn-butter px-3 py-2 text-xs shrink-0">${costHtml}</button>`}
                    </div>`;
            }).join('')}</div>
            ${_renderPaginationHtml(pageInfo, 'buddies')}
        `;

        _bindPagination(listEl, 'buddies', () => _renderUpgrades(body));

        listEl.querySelectorAll('[data-buy-buddy]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const ingId = btn.dataset.buyBuddy;
                const opKey = `buy_buddy:${ingId}`;
                if (_inFlightOps.has(opKey)) return;

                const ing = ingredients.find((x) => x.id === ingId);
                if (!ing) return;

                const st = getState();
                const prevCoins = Number(st.coins || 0);
                const prevGems = Number(st.gems || 0);
                const coinCost = Number(ing.buddyCoinCost || 0);
                const gemCost = Number(ing.buddyGemCost || 0);

                if (prevCoins < coinCost || prevGems < gemCost) {
                    CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
                    CozyNotice.show('Not enough currency', `Need ${coinCost} coins${gemCost > 0 ? ` and ${gemCost} gems` : ''}.`, 'warning');
                    return;
                }

                const prevBuddies = [...(st.unlockedToppingBuddies || [])];
                st.coins = prevCoins - coinCost;
                st.gems = prevGems - gemCost;
                st.unlockedToppingBuddies = [...new Set([...prevBuddies, ingId])];
                persistLocalProgress();

                _refreshSubHeader();
                _renderUpgrades(body);

                // Show single unlock modal immediately (no duplicate toast)
                CozyModal.showUnlockQueue([{
                    category: 'Topping Buddy Unlocked',
                    title: `${ing.name} Auto-Buddy`,
                    subtitle: `Tap Whole, Left Half, or Right Half in the kitchen for instant ${ing.name} placement!`,
                    assetPath: ing.assetPath,
                    bonusCoins: 0,
                    bonusGems: 0,
                }]);

                _inFlightOps.add(opKey);
                CozyApi.buyBuddy(ingId)
                    .then((res) => {
                        applyServerPayload(res);
                        _refreshSubHeader();
                    })
                    .catch((err) => {
                        st.coins = prevCoins;
                        st.gems = prevGems;
                        st.unlockedToppingBuddies = prevBuddies;
                        persistLocalProgress();
                        CozyNotice.show('Helper unavailable', err.message, 'warning');
                        _refreshSubHeader();
                        if (_currentKey === 'upgrades') _renderUpgrades(body);
                    })
                    .finally(() => {
                        _inFlightOps.delete(opKey);
                    });
            });
        });
    }
}

function _renderStaff(body) {
    const state = getState();
    const staffList = getCatalogs().staffMembers || [];
    const pageInfo = _paginate(staffList, 'staff');
    const levelsMap = state.hiredStaffLevels || {};
    const activeSet = new Set(state.activeStaffIds || []);

    body.innerHTML = `
        <div class="h-full flex flex-col gap-2">
            <div class="flex-1 min-h-0 cozy-scroll cozy-grid-wide pr-0.5">${
                pageInfo.slice.map((m) => {
                    const lv = Number(levelsMap[m.id] || 0);
                    const perksList = m.levelPerks || [];
                    const maxLv = perksList.length;
                    const isMax = lv >= maxLv;
                    const onShift = activeSet.has(m.id);
                    const dayLocked = Number(state.currentDay || 1) < Number(m.unlockDay || 1);
                    const nextCoins = lv === 0 ? m.hireCoins : ((m.upgradeCosts || [])[lv - 1] ?? 0);
                    const nextGems = lv === 0 ? m.hireGems : 0;
                    const costHtml = formatCurrencyHtml(nextCoins, nextGems, { sizeClass: 'w-3.5 h-3.5' });

                    return `
                        <div class="cozy-card p-3.5 flex items-center gap-3 ${dayLocked ? 'opacity-65' : ''}">
                            <img src="/${escapeHtml(m.assetPath)}" alt="" class="w-16 h-16 sm:w-20 sm:h-20 object-contain rounded-xl border-2 border-[#3A2E34] bg-[#FAF4EA] shrink-0">
                            <div class="flex-1 min-w-0 space-y-1">
                                <div class="flex items-center gap-2 flex-wrap">
                                    <span class="text-sm sm:text-base font-black text-[#3A2E34]">${escapeHtml(m.name)}</span>
                                    <span class="text-xs font-black text-[#C0583D]">${escapeHtml(m.title)}</span>
                                    ${lv > 0 ? `<span class="px-1.5 py-0.5 rounded bg-[#EAF4EE] border border-[#3A2E34] text-[10px] font-black text-[#2D5940]">Lv ${lv}/${maxLv}</span>` : ''}
                                </div>
                                <p class="text-[11px] font-bold text-[#4B4756] leading-snug">${escapeHtml(m.bio)}</p>
                                <div class="text-xs font-black text-[#568971]">
                                    ${lv === 0 ? `Lv 1 Bonus: ${escapeHtml(perksList[0] || '')}` : `Bonus: ${escapeHtml(perksList[lv - 1] || '')}`}
                                </div>
                            </div>
                            <div class="flex flex-col gap-1.5 shrink-0">
                                ${dayLocked
                                    ? `<span class="px-3 py-1.5 rounded bg-[#F0E4D2] border border-[#3A2E34] text-xs font-black">Day ${m.unlockDay}</span>`
                                    : `${!isMax ? `<button type="button" data-hire-staff="${escapeHtml(m.id)}" class="cozy-btn cozy-btn-blush px-3.5 py-2 text-xs">${lv === 0 ? 'Hire' : 'Level Up'} (${costHtml})</button>` : '<span class="text-center text-xs font-black text-[#568971]">MAX LV</span>'}
                                       ${lv > 0 ? `<button type="button" data-toggle-staff="${escapeHtml(m.id)}" class="cozy-btn ${onShift ? 'cozy-btn-sage' : 'cozy-btn-cream'} px-3.5 py-2 text-xs">${onShift ? 'Working' : 'Off Duty'}</button>` : ''}`}
                            </div>
                        </div>`;
                }).join('')
            }</div>
            ${_renderPaginationHtml(pageInfo, 'staff')}
        </div>
    `;

    _bindPagination(body, 'staff', () => _renderStaff(body));

    body.querySelectorAll('[data-hire-staff]').forEach((btn) => {
        btn.addEventListener('click', () => {
            const staffId = btn.dataset.hireStaff;
            const opKey = `hire_staff:${staffId}`;
            if (_inFlightOps.has(opKey)) return;

            const m = staffList.find((x) => x.id === staffId);
            if (!m) return;

            const st = getState();
            const prevLevels = { ...(st.hiredStaffLevels || {}) };
            const prevActive = [...(st.activeStaffIds || [])];
            const prevCoins = Number(st.coins || 0);
            const prevGems = Number(st.gems || 0);

            const curLv = Number(prevLevels[staffId] || 0);
            const maxLv = (m.levelPerks || []).length;
            if (curLv >= maxLv) return;

            const coinCost = Number(curLv === 0 ? m.hireCoins : ((m.upgradeCosts || [])[curLv - 1] ?? 0));
            const gemCost = Number(curLv === 0 ? m.hireGems : 0);

            if (prevCoins < coinCost || prevGems < gemCost) {
                CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
                CozyNotice.show('Not enough currency', `Need ${coinCost} coins${gemCost > 0 ? ` and ${gemCost} gems` : ''}.`, 'warning');
                return;
            }

            const nextLv = curLv + 1;
            st.coins = prevCoins - coinCost;
            st.gems = prevGems - gemCost;
            st.hiredStaffLevels = { ...prevLevels, [staffId]: nextLv };
            if (curLv === 0 && !prevActive.includes(staffId)) {
                st.activeStaffIds = [...prevActive, staffId];
            }
            persistLocalProgress();

            _refreshSubHeader();
            _renderStaff(body);

            // Show single unlock modal immediately (no duplicate toast)
            CozyModal.showUnlockQueue([{
                category: curLv === 0 ? 'New Assistant Hired' : 'Staff Trained',
                title: `${m.name} (Lv ${nextLv})`,
                subtitle: (m.levelPerks || [])[curLv] || '',
                assetPath: m.assetPath,
                bonusCoins: 0,
                bonusGems: 0,
            }]);

            _inFlightOps.add(opKey);
            CozyApi.hireStaff(staffId)
                .then((res) => {
                    applyServerPayload(res);
                    _refreshSubHeader();
                    if (_currentKey === 'staff') _renderStaff(body);
                })
                .catch((err) => {
                    st.coins = prevCoins;
                    st.gems = prevGems;
                    st.hiredStaffLevels = prevLevels;
                    st.activeStaffIds = prevActive;
                    persistLocalProgress();
                    CozyNotice.show('Staff action failed', err.message, 'warning');
                    _refreshSubHeader();
                    if (_currentKey === 'staff') _renderStaff(body);
                })
                .finally(() => {
                    _inFlightOps.delete(opKey);
                });
        });
    });

    body.querySelectorAll('[data-toggle-staff]').forEach((btn) => {
        btn.addEventListener('click', () => {
            const staffId = btn.dataset.toggleStaff;
            const st = getState();
            const prevActive = [...(st.activeStaffIds || [])];
            const isActive = prevActive.includes(staffId);
            st.activeStaffIds = isActive
                ? prevActive.filter((id) => id !== staffId)
                : [...prevActive, staffId];
            persistLocalProgress();

            CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
            _renderStaff(body);

            CozyApi.toggleStaff(staffId)
                .then((res) => applyServerPayload(res))
                .catch((err) => {
                    st.activeStaffIds = prevActive;
                    persistLocalProgress();
                    CozyNotice.show('Could not update shift', err.message, 'error');
                    if (_currentKey === 'staff') _renderStaff(body);
                });
        });
    });
}

function _renderCodex(body) {
    const state = getState();
    const chapters = getCatalogs().chapters || [];
    const characters = getCatalogs().characters || [];

    body.innerHTML = `
        <div class="h-full flex flex-col gap-2">
            <div class="flex items-center gap-2 shrink-0">
                <button type="button" id="btn-codex-chapters" class="cozy-btn ${_codexTab === 'chapters' ? 'cozy-btn-terracotta' : 'cozy-btn-cream'} px-4 py-1.5 text-xs sm:text-sm">Seasons</button>
                <button type="button" id="btn-codex-cast" class="cozy-btn ${_codexTab === 'cast' ? 'cozy-btn-terracotta' : 'cozy-btn-cream'} px-4 py-1.5 text-xs sm:text-sm">Neighbors (${characters.length})</button>
            </div>
            <div id="codex-panel" class="flex-1 min-h-0 flex flex-col gap-2"></div>
        </div>
    `;

    document.getElementById('btn-codex-chapters')?.addEventListener('click', () => {
        CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
        _codexTab = 'chapters';
        _renderCodex(body);
    });
    document.getElementById('btn-codex-cast')?.addEventListener('click', () => {
        CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
        _codexTab = 'cast';
        _renderCodex(body);
    });

    const panel = document.getElementById('codex-panel');
    if (!panel) return;

    if (_codexTab === 'chapters') {
        const pageInfo = _paginate(chapters, 'chapters');
        const completedSet = new Set(state.completedChapters || []);
        const curCh = Number(state.currentChapter || 1);

        panel.innerHTML = `
            <h2 class="text-sm font-black">Season 1 · Maple Street <small>(${completedSet.size}/${chapters.length} chapters)</small></h2>
            <div class="flex-1 min-h-0 cozy-scroll cozy-grid-chapters pr-0.5">${
                pageInfo.slice.map((ch) => {
                    const mastered = completedSet.has(ch.chapterNumber);
                    const m = (state.chapterMastery || {})[String(ch.chapterNumber)] || {};
                    const pct = Number(m.pct ?? 0);
                    const locked = !mastered && ch.chapterNumber > curCh;
                    const rewardHtml = formatCurrencyHtml(ch.rewardCoins, ch.rewardGems, { plus: true, sizeClass: 'w-3 h-3' });
                    return `
                        <button type="button" data-open-chapter="${ch.chapterNumber}"
                            class="cozy-card-flat w-full p-3 text-left flex flex-col justify-between gap-2 ${locked ? 'opacity-55 bg-[#F0E4D2]' : mastered ? 'bg-[#EAF4EE]' : 'bg-[#FFFDF8]'}">
                            <div class="flex items-start justify-between gap-2">
                                <div class="min-w-0">
                                    <div class="text-xs sm:text-sm font-black text-[#3A2E34] truncate">Chapter ${ch.chapterNumber}: ${escapeHtml(ch.title)}</div>
                                    <div class="text-[11px] font-extrabold text-[#A76A36] flex items-center gap-1 flex-wrap">Days ${ch.startDay}–${ch.endDay} &bull; ${rewardHtml}</div>
                                </div>
                                <span class="px-2 py-0.5 rounded-lg border border-[#3A2E34] text-[10px] font-black shrink-0 ${mastered ? 'bg-[#81B29A] text-white' : m.inRetryShift ? 'bg-[#F3CC8B]' : 'bg-[#FAF4EA]'}">
                                    ${locked ? 'Locked' : mastered ? '100% ✓' : m.inRetryShift ? `${pct}% Replay` : `${pct}%`}
                                </span>
                            </div>
                            <p class="text-[11px] font-bold text-[#4B4756] leading-snug line-clamp-2">${escapeHtml(personalizeText(ch.summary, state))}</p>
                        </button>`;
                }).join('')
            }</div>
            ${_renderPaginationHtml(pageInfo, 'chapters')}
        `;

        _bindPagination(panel, 'chapters', () => _renderCodex(body));

        panel.querySelectorAll('[data-open-chapter]').forEach((btn) => {
            btn.addEventListener('click', () => {
                CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
                showChapterMissionModal(Number(btn.dataset.openChapter), {
                    onLaunchRetry: async (retryOpts) => {
                        try {
                            const res = await CozyApi.startDay(retryOpts);
                            applyServerPayload(res);
                            _navigateTo('floor', { dayData: res.dayData });
                        } catch (err) {
                            CozyNotice.show('Could not start replay', err.message, 'error');
                        }
                    },
                });
            });
        });
    } else {
        const pageInfo = _paginate(characters, 'cast');
        const affMap = state.characterAffinity || {};
        const keepsakesSet = new Set(state.unlockedKeepsakes || []);
        const sigsSet = new Set(state.unlockedSignatures || []);
        const metDay = Number(state.storyDay || 1);

        panel.innerHTML = `
            <div class="flex-1 min-h-0 cozy-scroll cozy-grid-wide pr-0.5">${
                pageInfo.slice.map((c) => {
                    const pts = Number(affMap[c.id] || 0);
                    const met = metDay >= Number(c.unlockDay || 1) || pts > 0;
                    const hasKeepsake = c.keepsakeId && keepsakesSet.has(c.keepsakeId);
                    const hasSig = c.signatureId && sigsSet.has(c.signatureId);

                    return `
                        <button type="button" data-neighbor="${escapeHtml(c.id)}" class="cozy-card text-left p-3 flex items-start gap-3 ${met ? '' : 'opacity-60'}">
                            <img src="/assets/images/characters/${escapeHtml(c.id)}_${pts >= 50 ? 'happy' : 'neutral'}.webp"
                                 onerror="this.src='/assets/images/ui/icon_people.webp'"
                                 alt="" class="w-16 h-16 rounded-xl border-2 border-[#3A2E34] bg-[#FAF4EA] object-contain shrink-0">
                            <div class="flex-1 min-w-0 space-y-1.5">
                                <div class="flex items-center justify-between gap-2">
                                    <span class="text-xs sm:text-sm font-black text-[#3A2E34]">${escapeHtml(c.name)}</span>
                                    <span class="text-[11px] font-black text-[#C0583D]">${pts}/100 ♥</span>
                                </div>
                                <div class="text-[11px] font-bold text-[#4B4756]">${escapeHtml(c.role)} · Fav: ${escapeHtml(c.favoriteRecipe)}</div>
                                <div class="w-full h-2.5 rounded-full bg-[#F0E4D2] border border-[#3A2E34] overflow-hidden">
                                    <div class="h-full bg-[#E07A5F]" style="width:${Math.min(100, pts)}%"></div>
                                </div>
                                <div class="flex flex-wrap gap-1 pt-0.5 text-[10px] font-black">
                                    <span class="px-1.5 py-0.5 rounded border border-[#3A2E34] ${hasKeepsake ? 'bg-[#EAF4EE] text-[#2D5940]' : 'bg-[#FAF4EA] text-[#4B4756]'}">
                                        ${hasKeepsake ? `✓ ${escapeHtml(c.keepsakeTitle)} (${escapeHtml(c.perkLabel)})` : 'Gift @ 50 ♥'}
                                    </span>
                                    <span class="px-1.5 py-0.5 rounded border border-[#3A2E34] ${hasSig ? 'bg-[#FFF6DE] text-[#7A3920]' : 'bg-[#FAF4EA] text-[#4B4756]'}">
                                        ${hasSig ? `★ Special: ${escapeHtml(c.signatureName)}` : 'Special Order @ 100 ♥'}
                                    </span>
                                </div>
                            </div>
                        </button>`;
                }).join('')
            }</div>
            ${_renderPaginationHtml(pageInfo, 'cast')}
        `;

        _bindPagination(panel, 'cast', () => _renderCodex(body));

        panel.querySelectorAll('[data-neighbor]').forEach((button) => {
            button.onclick = () => {
                const c = characters.find((entry) => entry.id === button.dataset.neighbor);
                if (!c) return;
                CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
                CozyModal.show({
                    title: c.name,
                    icon: `/assets/images/characters/${c.id}_happy.webp`,
                    size: 'sm',
                    body: `<p class="font-bold text-[#4B4756]">${escapeHtml(c.bio)}</p>
                           <p class="font-bold text-[#4B4756]">${escapeHtml(c.personality)}</p>
                           <p class="font-black text-[#3A2E34]">Favorite pizza · ${escapeHtml(c.favoriteRecipe)}</p>
                           <p class="font-bold text-[#568971]">${escapeHtml(c.keepsakeTitle)} · ${escapeHtml(c.keepsakeDescription || '')}</p>`,
                });
            };
        });
    }
}

function _renderAchievements(body) {
    const state = getState();
    const achievements = getCatalogs().achievements || [];
    const pageInfo = _paginate(achievements, 'achievements');
    const claimedMap = state.claimedAchievementStages || {};
    const stats = state.stats || {};

    body.innerHTML = `
        <div class="h-full flex flex-col gap-2">
            <div class="flex-1 min-h-0 cozy-scroll cozy-grid-wide pr-0.5">${
                pageInfo.slice.map((ach) => {
                    const claimedStage = Number(claimedMap[ach.id] || 0);
                    const stages = ach.stages || [];
                    const allClaimed = claimedStage >= stages.length;
                    const nextStage = allClaimed ? stages[stages.length - 1] : stages[claimedStage];
                    const statVal = Number(stats[ach.statKey] || 0);
                    const target = Number(nextStage?.targetValue || 1);
                    const canClaim = !allClaimed && statVal >= target;
                    const pct = Math.min(100, Math.round((statVal / Math.max(1, target)) * 100));
                    const hiddenSecret = ach.isSecret && claimedStage === 0 && !canClaim;
                    const medalIdx = Math.min(5, Math.max(1, allClaimed ? stages.length : claimedStage + 1));
                    const rewardHtml = formatCurrencyHtml(nextStage?.rewardCoins || 0, nextStage?.rewardGems || 0, { sizeClass: 'w-3.5 h-3.5' });

                    return `
                        <div class="cozy-card p-3 flex items-center gap-3">
                            <img src="/assets/images/ui/medal_tier_${medalIdx}.webp" alt="" class="w-11 h-11 object-contain shrink-0 ${hiddenSecret ? 'grayscale opacity-50' : ''}">
                            <div class="flex-1 min-w-0 space-y-1">
                                <div class="flex items-center justify-between gap-2">
                                    <span class="text-xs sm:text-sm font-black text-[#3A2E34] truncate">
                                        ${escapeHtml(hiddenSecret ? 'Secret Goal ???' : `${ach.title} (${nextStage?.roman || 'V'})`)}
                                    </span>
                                    <span class="text-[10px] font-black text-[#568971] shrink-0">Tier ${claimedStage}/${stages.length}</span>
                                </div>
                                <p class="text-[11px] font-bold text-[#4B4756] leading-snug">
                                    ${escapeHtml(hiddenSecret ? ach.secretHint : ach.description)}
                                </p>
                                <div class="flex items-center gap-2">
                                    <div class="flex-1 h-2.5 rounded-full bg-[#F0E4D2] border border-[#3A2E34] overflow-hidden">
                                        <div class="h-full ${canClaim || allClaimed ? 'bg-[#81B29A]' : 'bg-[#E07A5F]'}" style="width:${pct}%"></div>
                                    </div>
                                    <span class="text-[11px] font-black">${statVal}/${target}</span>
                                </div>
                            </div>
                            ${allClaimed
                                ? '<span class="px-2.5 py-1.5 rounded-lg bg-[#EAF4EE] border border-[#3A2E34] text-xs font-black text-[#568971] shrink-0">DONE</span>'
                                : canClaim
                                ? `<button type="button" data-claim-ach="${escapeHtml(ach.id)}" class="cozy-btn cozy-btn-terracotta px-3 py-2 text-xs shrink-0">Claim ${rewardHtml}</button>`
                                : `<span class="text-xs font-extrabold text-[#A76A36] shrink-0">${rewardHtml}</span>`}
                        </div>`;
                }).join('')
            }</div>
            ${_renderPaginationHtml(pageInfo, 'achievements')}
        </div>
    `;

    _bindPagination(body, 'achievements', () => _renderAchievements(body));

    body.querySelectorAll('[data-claim-ach]').forEach((btn) => {
        btn.addEventListener('click', () => {
            const achId = btn.dataset.claimAch;
            const opKey = `claim_ach:${achId}`;
            if (_inFlightOps.has(opKey)) return;

            const ach = achievements.find((a) => a.id === achId);
            if (!ach) return;

            const st = getState();
            const prevClaimed = { ...(st.claimedAchievementStages || {}) };
            const curStage = Number(prevClaimed[achId] || 0);
            const nextStage = (ach.stages || [])[curStage];
            if (!nextStage) return;

            const stageNum = Number(nextStage.stage || curStage + 1);
            const rewardCoins = Number(nextStage.rewardCoins || 0);
            const rewardGems = Number(nextStage.rewardGems || 0);
            const prevCoins = Number(st.coins || 0);
            const prevGems = Number(st.gems || 0);
            const prevCount = Number(st.claimableAchievementCount || 0);

            st.claimedAchievementStages = { ...prevClaimed, [achId]: stageNum };
            st.coins = prevCoins + rewardCoins;
            st.gems = prevGems + rewardGems;
            st.claimableAchievementCount = Math.max(0, prevCount - 1);
            persistLocalProgress();

            _refreshSubHeader();
            _renderAchievements(body);

            // Show only the modal (no duplicate toast notification)
            const medalStage = Math.min(5, Math.max(1, stageNum));
            CozyModal.showUnlockQueue([{
                category: `Stage ${nextStage.roman || stageNum} Complete`,
                title: ach.title,
                subtitle: ach.description,
                assetPath: `assets/images/ui/medal_tier_${medalStage}.webp`,
                bonusCoins: rewardCoins,
                bonusGems: rewardGems,
            }]);

            _inFlightOps.add(opKey);
            CozyApi.claimAchievement(achId)
                .then((res) => {
                    applyServerPayload(res);
                    _refreshSubHeader();
                })
                .catch((err) => {
                    st.claimedAchievementStages = prevClaimed;
                    st.coins = prevCoins;
                    st.gems = prevGems;
                    st.claimableAchievementCount = prevCount;
                    persistLocalProgress();
                    CozyNotice.show('Claim failed', err.message, 'warning');
                    _refreshSubHeader();
                    if (_currentKey === 'achievements') _renderAchievements(body);
                })
                .finally(() => {
                    _inFlightOps.delete(opKey);
                });
        });
    });
}

function _renderSettings(body) {
    const settings = getSettings();
    const bgmPct = Math.round(Number(settings.bgmVolume ?? 0.46) * 100);
    const sfxPct = Math.round(Number(settings.sfxVolume ?? 1) * 100);
    const ambientPct = Math.round(Number(settings.ambientVolume ?? 0.45) * 100);
    const textSpeed = Number(settings.textSpeed ?? 1);

    body.innerHTML = `
        <div class="h-full cozy-scroll max-w-2xl mx-auto space-y-3 pr-0.5">
            <div class="cozy-card p-4 space-y-3">
                <h3 class="text-xs sm:text-sm font-black text-[#C0583D] uppercase">Sound &amp; Ambience</h3>
                <label class="flex items-center justify-between gap-3 text-xs sm:text-sm font-extrabold">
                    <span>Music Volume (<span id="set-bgm-pct">${bgmPct}%</span>)</span>
                    <input id="set-bgm-vol" type="range" min="0" max="100" value="${bgmPct}" class="flex-1 max-w-[200px]">
                </label>
                <label class="flex items-center justify-between gap-3 text-xs sm:text-sm font-extrabold">
                    <span>Sound Effects (<span id="set-sfx-pct">${sfxPct}%</span>)</span>
                    <input id="set-sfx-vol" type="range" min="0" max="100" value="${sfxPct}" class="flex-1 max-w-[200px]">
                </label>
                <label class="flex items-center justify-between gap-3 text-xs sm:text-sm font-extrabold">
                    <span>Ambience (Oven &amp; Cafe) (<span id="set-ambient-pct">${ambientPct}%</span>)</span>
                    <input id="set-ambient-vol" type="range" min="0" max="100" value="${ambientPct}" class="flex-1 max-w-[200px]">
                </label>
                <div class="grid grid-cols-2 gap-2.5 pt-1">
                    <button type="button" id="btn-set-bgm-mute" class="cozy-btn ${settings.bgmMuted ? 'cozy-btn-cream' : 'cozy-btn-sage'} py-2.5 text-xs sm:text-sm">
                        Music: ${settings.bgmMuted ? 'OFF' : 'ON'}
                    </button>
                    <button type="button" id="btn-set-sfx-mute" class="cozy-btn ${settings.sfxMuted ? 'cozy-btn-cream' : 'cozy-btn-sage'} py-2.5 text-xs sm:text-sm">
                        Sound FX: ${settings.sfxMuted ? 'OFF' : 'ON'}
                    </button>
                </div>
            </div>

            <div class="cozy-card p-4 space-y-3">
                <h3 class="text-xs sm:text-sm font-black text-[#C0583D] uppercase">Gameplay</h3>
                <label class="flex items-center justify-between gap-3 text-xs sm:text-sm font-extrabold">
                    <span>Text Speed (<span id="set-speed-val">${textSpeed.toFixed(1)}x</span>)</span>
                    <input id="set-text-speed" type="range" min="5" max="25" value="${Math.round(textSpeed * 10)}" class="flex-1 max-w-[200px]">
                </label>
                <div class="grid grid-cols-2 gap-2.5 pt-1">
                    <button type="button" id="btn-set-haptics" class="cozy-btn ${settings.hapticsEnabled ? 'cozy-btn-sage' : 'cozy-btn-cream'} py-2.5 text-xs sm:text-sm">
                        Vibration: ${settings.hapticsEnabled ? 'ON' : 'OFF'}
                    </button>
                    <button type="button" id="btn-set-shake" class="cozy-btn ${settings.screenShakeEnabled ? 'cozy-btn-sage' : 'cozy-btn-cream'} py-2.5 text-xs sm:text-sm">
                        Screen Shake: ${settings.screenShakeEnabled ? 'ON' : 'OFF'}
                    </button>
                </div>
            </div>

            <div class="flex justify-end">
                <button type="button" id="btn-set-reset-defaults" class="cozy-btn cozy-btn-cream px-5 py-2 text-xs sm:text-sm">
                    Reset to Default
                </button>
            </div>
        </div>
    `;

    const savePrefs = (patch) => {
        const next = { ...getSettings(), ...patch };
        CozyAudio.applySettings(next);
        applyServerPayload({ settings: next });
        persistLocalProgress();
        CozyApi.updateSettings(next)
            .then((res) => applyServerPayload(res))
            .catch((err) => CozyNotice.show('Could not save settings', err.message, 'warning'));
    };

    document.getElementById('set-bgm-vol')?.addEventListener('input', (e) => {
        const val = Number(e.target.value);
        _setText('set-bgm-pct', `${val}%`);
        CozyAudio.applySettings({ ...getSettings(), bgmVolume: val / 100 });
    });
    document.getElementById('set-bgm-vol')?.addEventListener('change', (e) => {
        savePrefs({ bgmVolume: Number(e.target.value) / 100 });
    });

    document.getElementById('set-sfx-vol')?.addEventListener('input', (e) => {
        const val = Number(e.target.value);
        _setText('set-sfx-pct', `${val}%`);
        CozyAudio.applySettings({ ...getSettings(), sfxVolume: val / 100 });
    });
    document.getElementById('set-sfx-vol')?.addEventListener('change', (e) => {
        savePrefs({ sfxVolume: Number(e.target.value) / 100 });
    });

    document.getElementById('set-ambient-vol')?.addEventListener('input', (e) => {
        const val = Number(e.target.value);
        _setText('set-ambient-pct', `${val}%`);
        CozyAudio.applySettings({ ...getSettings(), ambientVolume: val / 100 });
    });
    document.getElementById('set-ambient-vol')?.addEventListener('change', (e) => {
        savePrefs({ ambientVolume: Number(e.target.value) / 100 });
    });

    document.getElementById('set-text-speed')?.addEventListener('input', (e) => {
        _setText('set-speed-val', `${(Number(e.target.value) / 10).toFixed(1)}x`);
    });
    document.getElementById('set-text-speed')?.addEventListener('change', (e) => {
        savePrefs({ textSpeed: Number(e.target.value) / 10 });
    });

    document.getElementById('btn-set-bgm-mute')?.addEventListener('click', () => {
        savePrefs({ bgmMuted: !getSettings().bgmMuted });
        _renderSettings(body);
    });
    document.getElementById('btn-set-sfx-mute')?.addEventListener('click', () => {
        savePrefs({ sfxMuted: !getSettings().sfxMuted });
        _renderSettings(body);
    });
    document.getElementById('btn-set-haptics')?.addEventListener('click', () => {
        savePrefs({ hapticsEnabled: !getSettings().hapticsEnabled });
        _renderSettings(body);
    });
    document.getElementById('btn-set-shake')?.addEventListener('click', () => {
        savePrefs({ screenShakeEnabled: !getSettings().screenShakeEnabled });
        _renderSettings(body);
    });
    document.getElementById('btn-set-reset-defaults')?.addEventListener('click', () => {
        CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
        savePrefs({
            bgmVolume: 0.46,
            sfxVolume: 1.0,
            ambientVolume: 0.45,
            bgmMuted: false,
            sfxMuted: false,
            textSpeed: 1.0,
            hapticsEnabled: true,
            screenShakeEnabled: true,
        });
        CozyNotice.show('Settings Reset', 'Sound and gameplay options restored.', 'success');
        _renderSettings(body);
    });
}

function _titleFor(key) {
    return {
        shop: 'Decor Shop',
        upgrades: 'Kitchen Upgrades',
        staff: 'Staff',
        recipes: 'Recipe Book',
        codex: 'Story & Neighbors',
        achievements: 'Achievements',
        settings: 'Settings',
    }[key] || key;
}

function _setText(id, val) {
    const el = document.getElementById(id);
    if (el) el.textContent = String(val ?? '');
}