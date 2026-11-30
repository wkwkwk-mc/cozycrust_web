import { CozyAudio } from '../audio.js';
import { getSettings } from '../store.js';

let rafId = null;
let reveal = null;

export function stopDialogue() {
    if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
    }
    reveal = null;
}

export function revealDialogue() {
    if (!reveal) return false;
    reveal();
    return true;
}

export function typeDialogue(text, pitch, onComplete) {
    stopDialogue();
    const line = document.getElementById('floor-dialogue-text');
    const actions = document.getElementById('floor-dialogue-actions');
    const full = String(text ?? '');

    if (actions) actions.classList.remove('hidden');
    if (!line) {
        onComplete?.();
        return;
    }

    const speed = Math.min(2.5, Math.max(0.5, Number(getSettings().textSpeed || 1)));
    const msPerChar = 16 / speed;
    let shown = 0;
    let lastBlipChar = -4;
    const startTs = performance.now();

    reveal = () => {
        stopDialogue();
        line.textContent = full;
        onComplete?.();
    };

    if (full.length === 0) {
        reveal();
        return;
    }

    line.textContent = '';

    const step = (now) => {
        if (!reveal) return;
        const target = Math.min(full.length, Math.max(1, Math.floor((now - startTs) / msPerChar) + 1));
        if (target > shown) {
            shown = target;
            line.textContent = full.slice(0, shown);
            if (shown - lastBlipChar >= 4) {
                lastBlipChar = shown;
                CozyAudio.playVoiceBlip(pitch);
            }
        }
        if (shown >= full.length) {
            reveal();
            return;
        }
        rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
}