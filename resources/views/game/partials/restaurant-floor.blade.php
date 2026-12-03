<section id="screen-floor" class="cozy-screen hidden absolute inset-0 z-30 overflow-hidden bg-[#FAF4EA]">
    <canvas id="floor-interior-canvas" class="absolute inset-0 w-full h-full touch-canvas"></canvas>
    <div id="floor-entry" class="hidden pointer-events-none absolute inset-0">
        <button id="btn-greet-arrival" class="hidden" type="button" aria-label="Greet customer">!</button>
        <div class="entry-pizzas" aria-hidden="true"></div>
    </div>

    <div id="floor-handoff-layer" class="pointer-events-none absolute inset-0 z-10 overflow-hidden"></div>

    <header class="relative z-20 flex items-center justify-between gap-2 px-4 pt-2 flex-nowrap">
        <div class="flex items-center gap-1.5 flex-nowrap">
            <span id="floor-day-pill" class="cozy-pill bg-[#FFFDF8]/95 tabular-nums min-w-[9.2rem] justify-center">Day 1 · 9:00 AM</span>
            <button type="button" id="btn-floor-close" class="hidden cozy-btn cozy-btn-compact cozy-btn-cream px-3 py-1.5 text-sm">Close shop</button>
            <button type="button" data-pantry class="cozy-btn cozy-btn-compact cozy-btn-sage px-3 py-1.5 text-sm tabular-nums min-w-[6.9rem] justify-center">Pantry 100%</button>
            <span id="floor-weather-pill" class="inline-flex cozy-pill bg-[#FFF6DE]/95 text-xs">Sunny</span>
            <span id="floor-rush-pill" class="hidden cozy-pill bg-[#E07A5F] text-white text-xs font-black">Lunch Rush</span>
            <span id="floor-viral-pill" class="hidden cozy-pill bg-[#EAF4EE] text-[#2D5940] text-xs font-black">★ Viral Buzz +25%</span>
            <span id="floor-fever-pill" class="hidden cozy-pill bg-[#F3CC8B] text-xs">
                <img src="/assets/images/ui/icon_fever.webp" alt="" class="w-4 h-4">
                <span id="floor-fever-text">Hot Streak x3!</span>
            </span>
        </div>

        <div id="floor-patience-wrap" class="hidden flex-1 max-w-[230px] mx-1">
            <div class="cozy-card-flat bg-[#FFFDF8]/95 px-2.5 py-1.5 flex items-center gap-1.5">
                <img src="/assets/images/ui/icon_clock.webp" alt="" class="w-4 h-4 shrink-0">
                <div class="flex-1 h-2.5 rounded-full bg-[#F0E4D2] border border-[#3A2E34] overflow-hidden">
                    <div id="floor-patience-bar" class="h-full bg-[#81B29A]" style="width: 100%"></div>
                </div>
                <span id="floor-patience-pct" class="text-[11px] font-black w-9 text-right">100%</span>
            </div>
        </div>

        <div class="flex items-center gap-1.5">
            <span class="cozy-pill bg-[#FFFDF8]/95">
                <img src="/assets/images/ui/icon_coin.webp" alt="Coins" class="w-4 h-4">
                <span id="floor-coins">55</span>
            </span>
            <span class="cozy-pill bg-[#FFFDF8]/95">
                <img src="/assets/images/ui/icon_gem.webp" alt="Gems" class="w-4 h-4">
                <span id="floor-gems">3</span>
            </span>
            <button id="btn-floor-delivery" type="button" class="hidden cozy-btn cozy-btn-compact cozy-btn-butter px-4 py-1.5 text-xs sm:text-sm">
                <img src="/assets/images/ui/icon_pizza.webp" alt="" class="w-4 h-4">
                <span>Delivery</span>
            </button>
            <button id="btn-floor-quests" type="button" class="relative cozy-btn cozy-btn-compact cozy-btn-cream px-4 py-1.5 text-sm">
                <img src="/assets/images/ui/icon_star.webp" alt="" class="w-4 h-4">
                <span>Quests</span>
                <span id="floor-quest-badge" class="hidden absolute -top-1.5 -right-1.5 px-1.5 rounded-full bg-[#E07A5F] text-white border border-[#3A2E34] text-[10px] font-black">1</span>
            </button>
            <button id="btn-floor-manual" type="button" class="cozy-btn cozy-btn-compact cozy-btn-cream px-2.5 py-1.5 text-sm font-black" title="Player Manual" aria-label="Player Manual">?</button>
            <button type="button" data-fullscreen-toggle class="cozy-btn cozy-btn-compact cozy-btn-cream px-3 py-1.5 text-xs" aria-label="Fullscreen"></button>
            <button id="btn-floor-pause" type="button" class="cozy-btn cozy-btn-compact cozy-btn-cream px-3 py-1.5 text-xs" aria-label="Pause">
                <img src="/assets/images/ui/icon_pause.webp" alt="Pause" class="w-5 h-5">
            </button>
        </div>
    </header>

    <div id="floor-bubble" class="pointer-events-none z-20 p-1">
        <div id="floor-dialogue-card"
             class="pointer-events-auto cozy-card bg-[#FFFDF8]/96 max-w-2xl w-full p-3.5 sm:p-4 space-y-2.5 cursor-pointer">
            <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-2 min-w-0 flex-wrap">
                    <span id="floor-speaker-badge"
                          class="px-2.5 py-0.5 rounded-lg bg-[#E07A5F] text-white border border-[#3A2E34] text-xs sm:text-sm font-black shrink-0">
                        Bruno
                    </span>
                    <span id="floor-speaker-role" class="text-[11px] font-extrabold text-[#4B4756] bg-[#F0E4D2] px-2 py-0.5 rounded-md truncate">
                        Retired Baker
                    </span>
                    <span id="floor-special-tags" class="hidden inline-flex items-center gap-1 flex-wrap"></span>
                </div>
                <span id="floor-dialogue-hint" class="text-[11px] font-extrabold text-[#A76A36] shrink-0">Tap to continue</span>
            </div>

            <div id="floor-dialogue-body" class="space-y-2.5">
                <div id="floor-grade-bar-wrap" class="hidden cozy-card-flat bg-[#FFF8E7] px-3 py-2 space-y-1.5">
                    <div class="flex items-center justify-between gap-2 flex-wrap">
                        <div class="flex items-center gap-2">
                            <span id="floor-grade-label" class="text-xs font-black text-[#2D5940]">Perfect!</span>
                            <span id="floor-grade-pct" class="px-2 py-0.5 rounded-md bg-white border border-[#3A2E34] text-xs font-black text-[#3A2E34]">100%</span>
                        </div>
                        <div id="floor-grade-payout" class="flex items-center gap-1.5 text-xs sm:text-sm font-black"></div>
                    </div>
                    <div class="w-full h-3 rounded-full bg-[#F0E4D2] border border-[#3A2E34] overflow-hidden">
                        <div id="floor-grade-fill" class="h-full bg-[#568971] transition-all duration-300" style="width: 100%"></div>
                    </div>
                </div>

                <p id="floor-dialogue-text" class="font-extrabold text-[#3A2E34] min-h-[2.4em]"></p>
                <div id="floor-dialogue-actions" class="flex items-center justify-end gap-2 flex-wrap"></div>
            </div>
        </div>
    </div>
</section>
