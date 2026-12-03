import { isGameGateBlocking } from './fullscreen.js';
import { CozyModal } from './ui/modal.js';
import { isKitchenActive, triggerKitchenShortcut } from './screens/kitchenSession.js';
import { isFloorActive, triggerFloorShortcut } from './screens/restaurantFloor.js';

let _bound = false;

export function initKeyboardShortcuts() {
    if (_bound) return;
    _bound = true;

    window.addEventListener('keydown', (e) => {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        if (isGameGateBlocking()) return;

        const target = e.target;
        if (target && (
            target.tagName === 'INPUT'
            || target.tagName === 'TEXTAREA'
            || target.tagName === 'SELECT'
            || target.isContentEditable
        )) {
            return;
        }

        if (CozyModal.isOpen()) return;

        const key = e.key;
        const lower = key.length === 1 ? key.toLowerCase() : key;

        if (isKitchenActive()) {
            if (lower >= '1' && lower <= '9') {
                if (triggerKitchenShortcut('binIndex', Number(lower) - 1)) e.preventDefault();
                return;
            }
            if (lower === 'c') {
                if (triggerKitchenShortcut('cheese')) e.preventDefault();
                return;
            }
            if (lower === 's') {
                if (triggerKitchenShortcut('spread')) e.preventDefault();
                return;
            }
            if (lower === 'x' || key === 'Backspace') {
                if (triggerKitchenShortcut('clear')) e.preventDefault();
                return;
            }
            if (lower === 'g') {
                if (triggerKitchenShortcut('guide')) e.preventDefault();
                return;
            }
            if (lower === 'o') {
                if (triggerKitchenShortcut('ticket')) e.preventDefault();
                return;
            }
            if (lower === 'r') {
                if (triggerKitchenShortcut('recipes')) e.preventDefault();
                return;
            }
            if (key === 'Tab') {
                e.preventDefault();
                triggerKitchenShortcut('cycleStage', e.shiftKey ? -1 : 1);
                return;
            }
            if (lower === 'f') {
                if (triggerKitchenShortcut('stoke')) e.preventDefault();
                return;
            }
            if (lower === 'd') {
                if (triggerKitchenShortcut('deck2')) e.preventDefault();
                return;
            }
            if (key === ' ') {
                if (triggerKitchenShortcut('space')) e.preventDefault();
                return;
            }
            if (key === 'Enter') {
                if (triggerKitchenShortcut('enter')) e.preventDefault();
                return;
            }
            if (key === '?') {
                e.preventDefault();
                triggerKitchenShortcut('manual');
                return;
            }
            return;
        }

        if (isFloorActive()) {
            if (key === ' ' || key === 'Enter') {
                if (triggerFloorShortcut('advance')) e.preventDefault();
                return;
            }
            if (lower === 'w') {
                if (triggerFloorShortcut('what')) e.preventDefault();
                return;
            }
            if (key === '?') {
                e.preventDefault();
                triggerFloorShortcut('manual');
            }
        }
    });
}
