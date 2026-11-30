import { escapeHtml } from '../assets.js';

const TONE_CLASSES = {
    success: 'bg-[#EAF4EE] border-[#568971] text-[#2D5940]',
    error: 'bg-[#FDE8E8] border-[#C94C4C] text-[#7B1D1D]',
    warning: 'bg-[#FFF6DE] border-[#C0583D] text-[#7A3920]',
    info: 'bg-[#FFFDF8] border-[#3A2E34] text-[#3A2E34]',
};

const TONE_ICON = {
    success: '/assets/images/ui/icon_star.webp',
    error: '/assets/images/ui/icon_trash.webp',
    warning: '/assets/images/ui/icon_fever.webp',
    info: '/assets/images/ui/icon_book.webp',
};

export const CozyNotice = {
    show(title, message = '', tone = 'info', iconSrc = null, ms = 3600) {
        const stack = document.getElementById('cozy-toast-stack');
        if (!stack) return;

        const colorCls = TONE_CLASSES[tone] ?? TONE_CLASSES.info;
        const icon = iconSrc ?? (TONE_ICON[tone] ?? TONE_ICON.info);

        const el = document.createElement('div');
        el.className = `pointer-events-auto flex items-start gap-2 rounded-xl border-2 shadow-lg px-3 py-2.5 text-xs font-extrabold transition-opacity duration-200 opacity-100 ${colorCls}`;
        el.setAttribute('role', 'status');
        el.setAttribute('aria-live', 'polite');
        el.innerHTML = `
            <img src="${escapeHtml(icon)}" alt="" class="w-4 h-4 shrink-0 mt-0.5">
            <div class="min-w-0 flex-1">
                <div class="font-black truncate">${escapeHtml(title)}</div>
                ${message ? `<div class="text-[10px] opacity-85 leading-snug mt-0.5">${escapeHtml(message)}</div>` : ''}
            </div>
            <button type="button" class="shrink-0 opacity-60 hover:opacity-100 font-black text-sm leading-none" aria-label="Dismiss">&times;</button>
        `;

        el.querySelector('button')?.addEventListener('click', () => _dismiss(el));
        stack.appendChild(el);

        while (stack.children.length > 3) {
            _dismiss(stack.firstElementChild);
        }

        el._cozyTimer = setTimeout(() => _dismiss(el), ms);
    },

    clear() {
        const stack = document.getElementById('cozy-toast-stack');
        if (!stack) return;
        [...stack.children].forEach((el) => _dismiss(el));
    },
};

function _dismiss(el) {
    if (!el || el._dismissed) return;
    el._dismissed = true;
    clearTimeout(el._cozyTimer);
    el.style.opacity = '0';
    setTimeout(() => el.remove(), 220);
}