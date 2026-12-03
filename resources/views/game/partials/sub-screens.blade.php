<section id="screen-sub" class="cozy-screen hidden absolute inset-0 z-40 flex flex-col bg-[#FAF4EA]">
    <header class="cozy-wood-bar px-4 py-2.5 flex items-center justify-between gap-2 shrink-0">
        <div class="flex items-center gap-2.5 min-w-0">
            <button id="btn-sub-back" type="button" class="cozy-btn cozy-btn-cream px-4 py-2 text-xs sm:text-sm">&larr; Back</button>
            <h2 id="sub-title" class="text-sm sm:text-lg font-black text-[#3A2E34] truncate">Shop &amp; Decor</h2>
        </div>
        <div class="flex items-center gap-2 shrink-0">
            <span class="cozy-pill">
                <img src="/assets/images/ui/icon_coin.webp" alt="Coins" class="w-4 h-4">
                <span id="sub-coins">55</span>
            </span>
            <span class="cozy-pill">
                <img src="/assets/images/ui/icon_gem.webp" alt="Gems" class="w-4 h-4">
                <span id="sub-gems">3</span>
            </span>
            <button id="btn-sub-manual" type="button" class="cozy-btn cozy-btn-compact cozy-btn-cream px-3 py-1.5 text-sm font-black" title="Player Manual" aria-label="Player Manual">?</button>
            <button type="button" data-fullscreen-toggle class="cozy-btn cozy-btn-compact cozy-btn-cream px-3 py-1.5 text-xs" aria-label="Fullscreen"></button>
        </div>
    </header>

    <div id="sub-body" class="flex-1 min-h-0 overflow-hidden p-3 sm:p-4"></div>
</section>