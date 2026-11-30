<section id="screen-kitchen" class="cozy-screen hidden absolute inset-0 z-30 overflow-hidden bg-[#FAF4EA]">
    <div class="relative z-10 w-full h-full flex">
        <div id="kitchen-workspace" class="flex-1 min-w-0 h-full flex flex-col p-2 sm:p-3 gap-1.5 relative overflow-hidden">
            <canvas id="kitchen-bg-canvas" class="pointer-events-none absolute inset-0 w-full h-full z-0"></canvas>

            <header class="relative z-10 flex items-center justify-between gap-1.5 flex-wrap">
                <div class="flex items-center gap-1.5 flex-wrap">
                    <span id="kitchen-pie-badge" class="cozy-pill bg-[#FFFDF8]/95">
                        Pizza 1/1
                    </span>
                    <button id="btn-kitchen-ticket" type="button" class="cozy-btn cozy-btn-butter px-3.5 py-1.5 text-xs sm:text-sm">
                        <img src="/assets/images/ui/icon_book.webp" alt="" class="w-4 h-4">
                        <span>Order</span>
                    </button>
                    <button id="btn-kitchen-recipes" type="button" class="cozy-btn cozy-btn-cream px-3.5 py-1.5 text-xs sm:text-sm">
                        <img src="/assets/images/ui/icon_pizza.webp" alt="" class="w-4 h-4">
                        <span class="hidden md:inline">Recipes</span>
                    </button>
                    <button id="btn-kitchen-toss" type="button" class="cozy-btn cozy-btn-cream px-3 py-1.5 text-xs sm:text-sm" title="Trash Pizza">
                        <img src="/assets/images/ui/icon_trash.webp" alt="" class="w-4 h-4">
                        <span class="hidden lg:inline">Trash</span>
                    </button>
                    <span id="kitchen-fever-pill" class="hidden cozy-pill bg-[#F3CC8B] text-[11px]">
                        <img src="/assets/images/ui/icon_fever.webp" alt="" class="w-4 h-4">
                        <span>HOT STREAK</span>
                    </span>
                </div>

                <div class="flex items-center gap-1.5">
                    <div class="cozy-card-flat bg-[#FFFDF8]/95 px-2.5 py-1.5 flex items-center gap-1.5 w-36 sm:w-44">
                        <img src="/assets/images/ui/icon_clock.webp" alt="" class="w-4 h-4 shrink-0">
                        <div class="flex-1 h-2.5 rounded-full bg-[#F0E4D2] border border-[#3A2E34] overflow-hidden">
                            <div id="kitchen-patience-bar" class="h-full bg-[#81B29A]" style="width: 100%"></div>
                        </div>
                        <span id="kitchen-patience-pct" class="text-[11px] font-black">100%</span>
                    </div>
                    <button id="btn-kitchen-pause" type="button" class="cozy-btn cozy-btn-cream px-2.5 py-1.5" aria-label="Pause">
                        <img src="/assets/images/ui/icon_pause.webp" alt="Pause" class="w-4 h-4">
                    </button>
                </div>
            </header>

            <div id="kitchen-base-meters" class="relative z-10 flex items-center gap-2 max-w-lg mx-auto w-full px-2">
                <div class="flex-1 cozy-card-flat bg-[#FFFDF8]/95 px-2.5 py-1">
                    <div class="flex justify-between text-[11px] font-black mb-0.5">
                        <span>Sauce</span>
                        <span id="kitchen-sauce-pct">0%</span>
                    </div>
                    <div class="w-full h-2.5 rounded-full bg-[#F0E4D2] border border-[#3A2E34] overflow-hidden">
                        <div id="kitchen-sauce-bar" class="h-full bg-[#E07A5F]" style="width: 0%"></div>
                    </div>
                </div>
                <div class="flex-1 cozy-card-flat bg-[#FFFDF8]/95 px-2.5 py-1">
                    <div class="flex justify-between text-[11px] font-black mb-0.5">
                        <span>Cheese</span>
                        <span id="kitchen-cheese-pct">0%</span>
                    </div>
                    <div class="w-full h-2.5 rounded-full bg-[#F0E4D2] border border-[#3A2E34] overflow-hidden">
                        <div id="kitchen-cheese-bar" class="h-full bg-[#F3CC8B]" style="width: 0%"></div>
                    </div>
                </div>
            </div>

            <div id="kitchen-oven-meter" class="relative z-10 hidden max-w-lg mx-auto w-full px-2">
                <div class="cozy-card-flat bg-[#FFFDF8]/95 px-2.5 py-1.5 space-y-1">
                    <div class="flex items-center justify-between text-xs font-black">
                        <span id="kitchen-doneness-label">Raw Dough</span>
                        <span id="kitchen-bake-target-label" class="text-[#568971]">Goal: Golden</span>
                    </div>
                    <canvas id="kitchen-heat-gauge-canvas" width="360" height="32" class="w-full h-7"></canvas>
                </div>
            </div>

            <div id="kitchen-board-stage" class="relative z-10 flex-1 min-h-0 flex items-center justify-center">
                <canvas id="kitchen-board-canvas" class="touch-canvas max-w-full max-h-full"></canvas>

                <div id="kitchen-hand-guide" class="hidden pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 cozy-pill bg-[#FFF8DC] px-3.5 py-1.5 text-xs font-black shadow">
                    <img src="/assets/images/ui/icon_hand_pointer.webp" alt="" class="w-5 h-5">
                    <span id="kitchen-hand-label">Drag to spread sauce!</span>
                </div>
            </div>

            <div id="kitchen-ticket-drawer"
                 class="hidden absolute top-14 left-2.5 z-30 cozy-card bg-[#FFFDF8] p-3.5 max-w-sm w-full space-y-2 shadow-lg">
                <div class="flex items-center justify-between">
                    <span class="text-xs font-black text-[#C0583D]">ORDER TICKET</span>
                    <button id="btn-kitchen-ticket-close" type="button" class="cozy-btn cozy-btn-cream px-3 py-1 text-xs">Close</button>
                </div>
                <div id="kitchen-ticket-customer" class="text-xs sm:text-sm font-black text-[#3A2E34]">Bruno</div>
                <p id="kitchen-ticket-text" class="text-xs font-bold text-[#4B4756] leading-snug"></p>
                <div id="kitchen-ticket-specs" class="text-[11px] font-extrabold text-[#568971] bg-[#EAF4EE] rounded-lg p-2 border border-[#3A2E34]"></div>
            </div>
        </div>

        <aside class="kitchen-dock h-full bg-[#FAF4EA]/96 border-l-2 border-[#3A2E34] flex flex-col p-2.5 gap-2">
            <div class="grid grid-cols-4 gap-1.5 shrink-0">
                <button data-kitchen-stage="prep" type="button" class="kitchen-stage-tab cozy-btn cozy-btn-terracotta py-1.5 text-xs">Base</button>
                <button data-kitchen-stage="toppings" type="button" class="kitchen-stage-tab cozy-btn cozy-btn-cream py-1.5 text-xs">Top</button>
                <button data-kitchen-stage="oven" type="button" class="kitchen-stage-tab cozy-btn cozy-btn-cream py-1.5 text-xs">Oven</button>
                <button data-kitchen-stage="sliceAndBox" type="button" class="kitchen-stage-tab cozy-btn cozy-btn-cream py-1.5 text-xs">Slice</button>
            </div>

            <div id="kitchen-dock-body" class="flex-1 min-h-0 cozy-scroll space-y-2 pr-0.5"></div>

            <div id="kitchen-dock-footer" class="pt-1.5 border-t border-[#D9C5A8] flex flex-col gap-1.5 shrink-0"></div>
        </aside>
    </div>
</section>