<section id="screen-morning" class="cozy-screen hidden absolute inset-0 z-30 overflow-hidden bg-[#FAF4EA]">
    <canvas id="morning-interior-canvas" class="absolute inset-0 w-full h-full"></canvas>

    <div id="morning-ui-layer" class="relative z-10 w-full h-full flex flex-col justify-between p-3 sm:p-4">
        <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2 min-w-0">
                <button id="btn-morning-back" type="button" class="cozy-btn cozy-btn-cream px-4 py-2 text-xs sm:text-sm">
                    &larr; Menu
                </button>
                <div class="cozy-card-flat bg-[#FFFDF8]/95 px-3 py-1.5 text-xs sm:text-sm font-black truncate">
                    <span id="morning-shop-badge">Cozy Crust | Ch.1 (Day 1/6)</span>
                </div>
            </div>
            <div class="flex items-center gap-2">
                <span class="cozy-pill">
                    <img src="/assets/images/ui/icon_coin.webp" alt="Coins" class="w-4 h-4">
                    <span id="morning-coins">55</span>
                </span>
                <span class="cozy-pill">
                    <img src="/assets/images/ui/icon_gem.webp" alt="Gems" class="w-4 h-4">
                    <span id="morning-gems">3</span>
                </span>
                <button id="btn-morning-hide-ui" type="button" class="cozy-btn cozy-btn-compact cozy-btn-cream px-4 py-2 text-xs sm:text-sm">
                    Hide UI
                </button>
                <button id="btn-morning-manual" type="button" class="cozy-btn cozy-btn-compact cozy-btn-cream px-3 py-2 text-xs sm:text-sm font-black" title="Player Manual" aria-label="Player Manual">?</button>
                <button type="button" data-fullscreen-toggle class="cozy-btn cozy-btn-compact cozy-btn-cream px-3 py-2 text-xs" aria-label="Fullscreen"></button>
            </div>
        </div>

        <div class="flex-1 min-h-0 flex items-start justify-between gap-3 pt-2.5 pb-1">
            <div id="morning-news-card" data-minimized="false" class="cozy-card morning-card-panel bg-[#FFFBF3]/96 p-3.5 space-y-2 max-h-full cozy-scroll">
                <div class="flex items-center justify-between gap-1.5">
                    <div class="flex items-center gap-1.5 min-w-0">
                        <span id="morning-chapter-pill" class="px-2.5 py-0.5 rounded-lg bg-[#F3CC8B] border border-[#3A2E34] text-[11px] font-black shrink-0">
                            Chapter 1
                        </span>
                        <span id="morning-weather-badge" class="px-2.5 py-0.5 rounded-lg bg-[#EAF4EE] border border-[#3A2E34] text-[11px] font-black text-[#568971] truncate">
                            +8% Patience
                        </span>
                        <span id="morning-mini-pct" class="hidden px-2 py-0.5 rounded-lg bg-[#FFF6DE] border border-[#3A2E34] text-[11px] font-black text-[#C0583D] shrink-0">
                            0%
                        </span>
                    </div>
                    <button id="btn-morning-card-toggle" type="button" aria-expanded="true"
                            class="cozy-btn cozy-btn-cream px-2.5 py-1 text-[11px] shrink-0">
                        Minimize
                    </button>
                </div>

                <div id="morning-news-content" class="space-y-2">
                    <div>
                        <h2 id="morning-headline" class="text-sm sm:text-base font-black text-[#3A2E34] leading-snug">
                            NEW CORNER PIZZA SHOP OPENS TODAY!
                        </h2>
                        <p id="morning-news-body" class="text-xs font-bold text-[#4B4756] leading-snug mt-0.5">
                            The little brick storefront on Maple Street finally has its warm lights on.
                        </p>
                    </div>

                    <div id="morning-mastery-box" class="cozy-card-flat bg-[#FAF4EA] p-2.5 space-y-1.5">
                        <div class="flex items-center justify-between text-xs font-black">
                            <span id="morning-mastery-title">Chapter 1 Progress</span>
                            <span id="morning-mastery-pct" class="text-[#C0583D]">0%</span>
                        </div>
                        <div class="w-full h-2.5 rounded-full bg-[#F0E4D2] border border-[#3A2E34] overflow-hidden">
                            <div id="morning-mastery-bar" class="h-full bg-[#81B29A]" style="width: 0%"></div>
                        </div>
                        <div class="flex items-center justify-between text-[11px] font-extrabold text-[#4B4756] gap-2">
                            <span id="morning-mastery-breakdown" class="truncate">Choices 0/30 &bull; Story Order 0/35 &bull; Pizzas 0/2</span>
                            <button id="btn-morning-steps" type="button" class="text-[#C0583D] underline font-black shrink-0 py-0.5">Goals &amp; Replay</button>
                        </div>
                    </div>

                    <div id="morning-viral-banner" class="hidden flex items-center gap-2 text-xs font-black bg-[#EAF4EE] text-[#2D5940] border border-[#3A2E34] rounded-xl px-3 py-2">
                        <img src="/assets/images/ui/icon_star.webp" alt="" class="w-4 h-4 shrink-0">
                        <span>VIP Critic Viral Buzz Active — +25% Tips All Day!</span>
                    </div>

                    <div class="flex items-center justify-between gap-2 text-xs font-extrabold bg-[#FFF6DE] border border-[#3A2E34] rounded-xl px-3 py-2">
                        <div class="min-w-0">
                            <div id="morning-weather-title" class="font-black text-[#3A2E34] truncate">Sunny Maple Morning</div>
                            <div id="morning-quests-preview" class="text-[11px] text-[#4B4756] truncate">Daily Quests Ready</div>
                        </div>
                    </div>
                </div>
            </div>

            <div class="flex flex-col items-end justify-end gap-2.5 self-end">
                <div class="flex items-center gap-2 flex-wrap justify-end">
                    <button id="btn-morning-garden" type="button" class="relative cozy-btn cozy-btn-sage px-3.5 py-2.5 text-xs sm:text-sm">
                        <img src="/assets/images/ui/garden_basil.webp" alt="" class="w-4 h-4 object-contain">
                        <span>Garden</span>
                        <span id="morning-garden-badge" class="hidden absolute -top-1.5 -right-1.5 px-1.5 rounded-full bg-[#E07A5F] text-white border border-[#3A2E34] text-[10px] font-black">1</span>
                    </button>
                    <button id="btn-morning-challenge" type="button" class="cozy-btn cozy-btn-butter px-3.5 py-2.5 text-xs sm:text-sm">
                        <img src="/assets/images/ui/icon_trophy.webp" alt="" class="w-4 h-4">
                        <span>Daily Rush</span>
                    </button>
                    <button data-nav="shop" type="button" class="cozy-btn cozy-btn-butter px-4 py-2.5 text-xs sm:text-sm">Decor</button>
                    <button data-nav="staff" type="button" class="cozy-btn cozy-btn-blush px-4 py-2.5 text-xs sm:text-sm">Staff</button>
                    <button data-nav="upgrades" type="button" class="cozy-btn cozy-btn-sage px-4 py-2.5 text-xs sm:text-sm">Upgrades</button>
                </div>
                <button id="btn-morning-open-shop" type="button"
                        class="cozy-btn cozy-btn-terracotta px-7 py-3.5 text-sm sm:text-lg">
                    <img src="/assets/images/ui/icon_flame.webp" alt="" class="w-5 h-5 sm:w-6 sm:h-6">
                    <span>Start Day <span id="morning-open-day-num">1</span></span>
                </button>
            </div>
        </div>
    </div>

    <button id="btn-morning-show-ui" type="button"
            class="hidden absolute top-3 right-3 z-20 cozy-btn cozy-btn-cream px-4 py-2 text-xs sm:text-sm">
        Show UI
    </button>
</section>