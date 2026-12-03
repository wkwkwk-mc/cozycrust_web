import { CozyApi } from './api';
import { applyServerPayload, getState, persistLocalProgress } from './store';
import { CozyModal } from './ui/modal';
import { CozyNotice } from './ui/toast';
import { openUserManual } from './ui/userManual';

function generateReceiptUuid() {
    if (globalThis.crypto?.randomUUID) {
        return globalThis.crypto.randomUUID();
    }
    const bytes = new Uint8Array(16);
    if (globalThis.crypto?.getRandomValues) {
        globalThis.crypto.getRandomValues(bytes);
    } else {
        for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function pantryUse(spend, multiplier = 1) {
    return Math.min(24, Math.max(1, Math.round(spend * multiplier)));
}

export function pantryCapacity(state) {
    return 100 + 50 * Number(state.upgradeTiers?.pantry_shelves || 0);
}

export function pantryLabel(state) {
    const stock = Math.max(0, Number(state.pantryUnits ?? 100));
    const pct = Math.floor(100 * stock / pantryCapacity(state));
    return stock <= 0 ? 'Pantry 0%' : `Pantry ${pct}%`;
}

export function syncPantryButtons(state = getState()) {
    const stock = Math.max(0, Number(state.pantryUnits ?? 100));
    const pct = Math.floor(100 * stock / pantryCapacity(state));
    const label = pantryLabel(state);
    const toneClass = stock <= 0 ? 'cozy-btn-danger' : (pct <= 25 ? 'cozy-btn-butter' : 'cozy-btn-sage');

    document.querySelectorAll('[data-pantry]').forEach((el) => {
        if (el.textContent !== label) el.textContent = label;
        el.classList.remove('cozy-btn-sage', 'cozy-btn-butter', 'cozy-btn-danger');
        el.classList.add(toneClass);
    });
}

export function openPantry(required = 0, { onClose } = {}) {
    const state = getState();
    const stock = Math.max(0, Number(state.pantryUnits ?? 100));
    const capacity = pantryCapacity(state);
    const room = Math.max(0, capacity - stock);
    const affordable = Math.min(room, Math.max(0, Number(state.coins || 0)) * 2);
    const amounts = [...new Set([Math.min(affordable, Math.ceil(capacity / 4)), affordable])].filter(n => n > 0);
    const community = stock + 2 * Number(state.coins || 0) < 24;
    const buttons = amounts.map(units => `<button class="cozy-btn cozy-btn-sage px-4 py-2 text-xs sm:text-sm" data-units="${units}">+${units} units · ${Math.ceil(units / 2)} coins</button>`);
    if (community) buttons.push(`<button class="cozy-btn cozy-btn-butter px-4 py-2 text-xs sm:text-sm" data-community data-units="${Math.max(1, 24 - stock)}">Collect free starter basket</button>`);
    CozyModal.show({
        title: pantryLabel(state),
        icon: '/assets/images/restaurant/bread_cabinet.webp',
        body: `<p class="font-bold text-[#3A2E34]"><strong>${stock} / ${capacity}</strong> pantry units on your shelves.</p>
            <p class="text-xs text-[#4B4756] leading-snug mt-1">Your Pantry supplies all dough, sauces, cheese, and toppings. Every pizza consumes stock — if the shelves run empty, you must restock before adding ingredients. Rate: <strong>2 units per 1 coin</strong>.</p>
            ${required ? `<p class="text-xs font-black text-[#C0583D] mt-1.5">This order needs ${required} pantry units.</p>` : ''}
            <p class="text-xs text-[#568971] font-bold my-2">Tip: Upgrade Pantry Shelves in Kitchen Gear to store up to 250 units.</p>
            <div class="flex flex-wrap items-center gap-2">${buttons.length ? buttons.join('') : '<span class="text-xs font-black text-[#568971]">Shelves are completely full!</span>'}<button type="button" id="btn-pantry-manual-link" class="cozy-btn cozy-btn-cream px-3 py-2 text-xs">? Pantry Guide</button></div>`,
        onClose,
    });
    document.getElementById('btn-pantry-manual-link')?.addEventListener('click', () => {
        openUserManual('pantry', { onClose });
    });
    document.querySelectorAll('#cozy-modal-body [data-units]').forEach(button => {
        button.onclick = async () => {
            document.querySelectorAll('#cozy-modal-body [data-units]').forEach(b => { b.disabled = true; });
            const units = Number(button.dataset.units);
            const donated = button.hasAttribute('data-community');
            try {
                const res = await CozyApi.restock(units, generateReceiptUuid(), donated);
                if (res?._offlineQueued) {
                    const cost = donated ? 0 : Math.ceil(units / 2);
                    state.coins -= cost;
                    state.pantryUnits = stock + units;
                    state.restockSpend = (state.restockSpend || 0) + cost;
                    persistLocalProgress();
                } else applyServerPayload(res);
                const latestCoins = getState().coins;
                ['floor-coins', 'morning-coins', 'menu-coins'].forEach((id) => {
                    const el = document.getElementById(id);
                    if (el) el.textContent = latestCoins;
                });
                syncPantryButtons(getState());
                CozyModal.close();
            } catch (err) {
                CozyNotice.show('Pantry delivery', err.message, 'warning');
                CozyModal.close();
            }
        };
    });
}
