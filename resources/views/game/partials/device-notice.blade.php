<div id="rotate-gate" class="viewport-gate hidden" role="dialog" aria-modal="true" aria-labelledby="rotate-gate-title">
    <div class="cozy-card viewport-gate-card">
        <div class="viewport-gate-icon" aria-hidden="true">
            <svg viewBox="0 0 64 64" class="w-14 h-14 text-[#E07A5F]" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round">
                <rect x="20" y="10" width="24" height="40" rx="5" fill="#FFFDF8" stroke="#3A2E34"/>
                <line x1="29" y1="44" x2="35" y2="44" stroke="#3A2E34"/>
                <path d="M12 28a20 20 0 0 1 6-14" stroke="#E07A5F"/>
                <polyline points="11,16 18,14 19,21" stroke="#E07A5F"/>
                <path d="M52 36a20 20 0 0 1-6 14" stroke="#81B29A"/>
                <polyline points="53,48 46,50 45,43" stroke="#81B29A"/>
            </svg>
        </div>
        <img src="/assets/images/branding/app_icon.webp" alt="Cozy Crust" class="mx-auto w-14 h-14 rounded-2xl border-2 border-[#3A2E34]">
        <h1 id="rotate-gate-title" class="text-xl font-black text-[#3A2E34]">Rotate Your Device</h1>
        <p class="text-sm font-bold text-[#4B4756] leading-relaxed">
            Please rotate your phone or tablet to <strong>landscape mode</strong> to view and play Cozy Crust.
        </p>
    </div>
</div>

<div id="fullscreen-gate" class="viewport-gate viewport-gate-fullscreen hidden" role="dialog" aria-modal="true" aria-labelledby="fullscreen-gate-title">
    <div class="cozy-card viewport-gate-card">
        <img src="/assets/images/branding/app_icon.webp" alt="Cozy Crust" class="mx-auto w-16 h-16 rounded-2xl border-2 border-[#3A2E34]">
        <h1 id="fullscreen-gate-title" class="text-xl font-black text-[#3A2E34]">Fullscreen Paused</h1>
        <p class="text-sm font-bold text-[#4B4756] leading-relaxed">
            To continue playing, please tap this fullscreen button.
        </p>
        <button id="btn-reenter-fullscreen" type="button" class="cozy-btn cozy-btn-terracotta w-full px-6 py-3.5 text-base">
            <svg viewBox="0 0 24 24" class="w-5 h-5 shrink-0" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M8 3H5a2 2 0 0 0-2 2v3"/>
                <path d="M21 8V5a2 2 0 0 0-2-2h-3"/>
                <path d="M3 16v3a2 2 0 0 0 2 2h3"/>
                <path d="M16 21h3a2 2 0 0 0 2-2v-3"/>
            </svg>
            <span>Tap for Fullscreen</span>
        </button>
    </div>
</div>
