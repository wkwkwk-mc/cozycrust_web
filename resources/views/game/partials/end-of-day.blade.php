<section id="screen-end-of-day" class="cozy-screen hidden absolute inset-0 z-30 flex flex-col bg-[#FAF4EA]">
    <header class="cozy-wood-bar px-4 sm:px-5 py-2.5 flex items-center justify-between gap-2 shrink-0">
        <span id="eod-title" class="text-sm sm:text-lg font-black text-[#3A2E34] truncate">Day 1 Complete</span>
        <div class="flex items-center gap-2">
            <span class="cozy-pill">
                <img src="/assets/images/ui/icon_coin.webp" alt="Coins" class="w-4 h-4">
                <span id="eod-coins">55</span>
            </span>
            <span class="cozy-pill">
                <img src="/assets/images/ui/icon_gem.webp" alt="Gems" class="w-4 h-4">
                <span id="eod-gems">3</span>
            </span>
            <button type="button" data-fullscreen-toggle class="cozy-btn cozy-btn-compact cozy-btn-cream px-3 py-1.5 text-xs" aria-label="Fullscreen"></button>
        </div>
    </header>

    <div class="flex-1 min-h-0 flex flex-col p-3 sm:p-5 gap-3">
        <div class="flex items-center justify-center gap-3 shrink-0">
            <button data-eod-tab="0" type="button" class="eod-tab-btn cozy-btn cozy-btn-terracotta px-5 py-2 text-xs sm:text-sm">
                1. Daily Summary
            </button>
            <button data-eod-tab="1" type="button" class="eod-tab-btn cozy-btn cozy-btn-cream px-5 py-2 text-xs sm:text-sm">
                2. Customer Reviews (<span id="eod-reviews-count">0</span>)
            </button>
        </div>

        <div id="eod-scroll-area" class="flex-1 min-h-0 cozy-scroll px-1 sm:px-3 py-2 flex flex-col">
            <div id="eod-panel-0" class="eod-summary-grid">
                <div class="cozy-card eod-summary-card">
                    <div class="space-y-2 flex-1 flex flex-col">
                        <div class="flex items-center justify-between gap-2 pb-1.5 border-b-2 border-[#F0E4D2]">
                            <h3 class="text-xs sm:text-sm font-black text-[#C0583D] uppercase tracking-wide">Earnings &amp; Costs</h3>
                            <span id="eod-orders-chip" class="cozy-pill bg-[#FFF6DE] text-[11px]">0 Orders</span>
                        </div>
                        <div id="eod-ledger-rows" class="flex-1 flex flex-col justify-between font-extrabold"></div>
                    </div>
                </div>

                <div class="cozy-card eod-summary-card">
                    <div class="flex items-center gap-4">
                        <div class="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl border-2 border-[#3A2E34] bg-[#FFF6DE] p-1.5 flex items-center justify-center shrink-0">
                            <img src="/assets/images/characters/main_chef_happy.webp" alt="Chef" class="w-full h-full object-contain">
                        </div>
                        <div class="flex-1 min-w-0 space-y-2">
                            <div id="eod-rank-title" class="text-base sm:text-xl font-black text-[#3A2E34] leading-tight">Lv 1 &bull; Apprentice Baker</div>
                            <div class="w-full h-4 rounded-full bg-[#F0E4D2] border-2 border-[#3A2E34] overflow-hidden">
                                <div id="eod-xp-bar" class="h-full bg-[#81B29A]" style="width: 0%"></div>
                            </div>
                            <div id="eod-xp-label" class="text-xs sm:text-sm font-extrabold text-[#4B4756]">0 / 150 XP</div>
                        </div>
                    </div>

                    <div id="eod-stats-pills" class="grid grid-cols-2 gap-3 pt-1"></div>
                </div>
            </div>

            <div id="eod-panel-1" class="hidden eod-reviews-grid"></div>
        </div>

        <footer class="flex items-center justify-between gap-2 flex-wrap pt-2 border-t border-[#D9C5A8] shrink-0">
            <div class="flex items-center gap-2 flex-wrap">
                <button data-nav="shop" type="button" class="cozy-btn cozy-btn-butter px-4 py-2.5 text-xs sm:text-sm">Decor</button>
                <button data-nav="staff" type="button" class="cozy-btn cozy-btn-blush px-4 py-2.5 text-xs sm:text-sm">Staff</button>
                <button data-nav="upgrades" type="button" class="cozy-btn cozy-btn-sage px-4 py-2.5 text-xs sm:text-sm">Upgrades</button>
                <button id="btn-eod-menu" type="button" class="cozy-btn cozy-btn-cream px-4 py-2.5 text-xs sm:text-sm">Menu</button>
            </div>
            <button id="btn-eod-next-day" type="button" class="cozy-btn cozy-btn-terracotta px-7 py-3 text-sm sm:text-base">
                <img src="/assets/images/ui/icon_flame.webp" alt="" class="w-5 h-5">
                <span id="eod-next-label">Start Day 2</span>
            </button>
        </footer>
    </div>
</section>