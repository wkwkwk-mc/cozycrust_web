<section id="screen-kitchen" class="cozy-screen hidden absolute inset-0 z-30 overflow-hidden bg-[#FAF4EA]">
    <canvas id="kitchen-bg-canvas" class="pointer-events-none absolute inset-0 w-full h-full z-0"></canvas>

    <div id="kitchen-workspace" class="relative z-10 w-full h-full flex flex-col p-2.5 gap-1.5 overflow-hidden">
        <header class="relative z-20 flex items-center justify-between gap-1.5 flex-nowrap shrink-0">
            <div class="flex items-center gap-1.5 flex-nowrap">
                <span id="kitchen-pie-badge" class="cozy-pill bg-[#FFFDF8]/95 tabular-nums min-w-[5.1rem] justify-center">
                    Pizza 1/1
                </span>
                <span id="kitchen-clock" class="cozy-pill text-sm tabular-nums min-w-[5.9rem] justify-center">9:00 AM</span>
                <button type="button" data-pantry class="cozy-btn cozy-btn-compact cozy-btn-sage px-3 text-sm tabular-nums min-w-[6.9rem] justify-center">Pantry 100%</button>
                <button id="btn-kitchen-ticket" type="button" class="cozy-btn cozy-btn-compact cozy-btn-butter px-3.5 text-sm">
                    <img src="/assets/images/ui/icon_book.webp" alt="" class="w-5 h-5">
                    <span>Order</span>
                </button>
                <button id="btn-kitchen-recipes" type="button" class="cozy-btn cozy-btn-compact cozy-btn-cream px-3 text-sm">
                    <img src="/assets/images/ui/icon_pizza.webp" alt="" class="w-5 h-5">
                    <span>Recipes</span>
                </button>
                <button id="btn-kitchen-toss" type="button" class="cozy-btn cozy-btn-compact cozy-btn-cream px-3 text-sm" title="Trash Pizza">
                    <img src="/assets/images/ui/icon_trash.webp" alt="" class="w-5 h-5">
                    <span>Trash</span>
                </button>
                <button id="btn-kitchen-manual" type="button" class="cozy-btn cozy-btn-compact cozy-btn-cream px-2.5 text-sm font-black" title="Kitchen Guide & Manual" aria-label="Kitchen Guide & Manual">?</button>
                <span id="kitchen-special-pill" class="hidden cozy-pill bg-[#EAF4EE] text-xs font-black"></span>
                <span id="kitchen-fever-pill" class="hidden cozy-pill bg-[#F3CC8B] text-xs">
                    <img src="/assets/images/ui/icon_fever.webp" alt="" class="w-4 h-4">
                    <span>HOT STREAK</span>
                </span>
            </div>

            <div class="flex items-center gap-1.5 flex-nowrap">
                <div class="flex items-center gap-1 bg-[#FFFDF8]/90 border-2 border-[#3A2E34] rounded-xl p-0.5">
                    <button data-kitchen-stage="prep" type="button" class="kitchen-stage-tab cozy-btn cozy-btn-compact cozy-btn-terracotta px-3 text-sm">Prep</button>
                    <button data-kitchen-stage="oven" type="button" class="kitchen-stage-tab cozy-btn cozy-btn-compact cozy-btn-cream px-3 text-sm">Oven</button>
                    <button data-kitchen-stage="sliceAndBox" type="button" class="kitchen-stage-tab cozy-btn cozy-btn-compact cozy-btn-cream px-3 text-sm">Slice</button>
                </div>

                <div class="cozy-card-flat bg-[#FFFDF8]/95 px-2.5 py-1.5 flex items-center gap-1.5 w-40">
                    <img src="/assets/images/ui/icon_clock.webp" alt="" class="w-4 h-4 shrink-0">
                    <div class="flex-1 h-2.5 rounded-full bg-[#F0E4D2] border border-[#3A2E34] overflow-hidden">
                        <div id="kitchen-patience-bar" class="h-full bg-[#81B29A]" style="width: 100%"></div>
                    </div>
                    <span id="kitchen-patience-pct" class="text-xs font-black tabular-nums min-w-[2.6rem] text-right">100%</span>
                </div>

                <button type="button" data-fullscreen-toggle class="cozy-btn cozy-btn-compact cozy-btn-cream px-2.5 text-sm" aria-label="Toggle Fullscreen" title="Toggle Fullscreen">
                    <span data-fs-icon aria-hidden="true">&#x26F6;</span>
                </button>

                <button id="btn-kitchen-pause" type="button" class="cozy-btn cozy-btn-compact cozy-btn-cream px-3" aria-label="Pause">
                    <img src="/assets/images/ui/icon_pause.webp" alt="Pause" class="w-5 h-5">
                </button>
            </div>
        </header>

        <div id="kitchen-prep-layout" class="kitchen-prep-layout relative z-10">
            <div id="kitchen-top-bins-bar" class="kitchen-top-strip-wrap">
                <button id="btn-kitchen-strip-left" type="button" class="cozy-btn cozy-btn-compact cozy-btn-cream kitchen-strip-arrow" aria-label="Swipe ingredients left">&lsaquo;</button>
                <div id="kitchen-top-strip" class="kitchen-top-strip" role="region" aria-label="Dough, Sauces, Cheese, and Toppings"></div>
                <button id="btn-kitchen-strip-right" type="button" class="cozy-btn cozy-btn-compact cozy-btn-cream kitchen-strip-arrow" aria-label="Swipe ingredients right">&rsaquo;</button>
            </div>

            <div class="kitchen-stage-area">
                <div id="kitchen-base-meters" class="flex items-center gap-2 max-w-2xl mx-auto w-full shrink-0">
                    <div class="flex-1 cozy-card-flat bg-[#FFFDF8]/92 px-2.5 py-1">
                        <div class="flex justify-between text-[11px] font-black mb-0.5">
                            <span>Sauce</span>
                            <span id="kitchen-sauce-pct" class="tabular-nums">0%</span>
                        </div>
                        <div class="w-full h-2.5 rounded-full bg-[#F0E4D2] border border-[#3A2E34] overflow-hidden">
                            <div id="kitchen-sauce-bar" class="h-full bg-[#E07A5F]" style="width: 0%"></div>
                        </div>
                    </div>
                    <div class="flex-1 cozy-card-flat bg-[#FFFDF8]/92 px-2.5 py-1">
                        <div class="flex justify-between text-[11px] font-black mb-0.5">
                            <span>Cheese</span>
                            <span id="kitchen-cheese-pct" class="tabular-nums">0%</span>
                        </div>
                        <div class="w-full h-2.5 rounded-full bg-[#F0E4D2] border border-[#3A2E34] overflow-hidden">
                            <div id="kitchen-cheese-bar" class="h-full bg-[#F3CC8B]" style="width: 0%"></div>
                        </div>
                    </div>
                    <span id="kitchen-active-tool-pill" class="inline-flex cozy-pill bg-[#FFF8DC]/95 text-xs shrink-0">
                        Tomato Sauce
                    </span>
                </div>

                <div id="kitchen-topping-checklist" class="hidden max-w-2xl mx-auto w-full cozy-card-flat bg-[#EAF4EE]/95 px-3 py-1 text-xs font-black text-center shrink-0"></div>

                <div id="kitchen-oven-meter" class="hidden max-w-xl mx-auto w-full shrink-0">
                    <div class="cozy-card-flat bg-[#FFFDF8]/95 px-3 py-2 space-y-1.5">
                        <div class="flex items-center justify-between gap-2 text-xs sm:text-sm font-black">
                            <span id="kitchen-doneness-label">Raw Dough</span>
                            <div class="flex items-center gap-2">
                                <span id="kitchen-pull-badge" class="hidden px-2.5 py-0.5 rounded-lg bg-[#81B29A] text-white border border-[#3A2E34] text-[11px] font-black">READY!</span>
                                <span id="kitchen-bake-target-label" class="text-[#568971]">Goal: Golden</span>
                            </div>
                        </div>
                        <canvas id="kitchen-heat-gauge-canvas" width="360" height="32" class="w-full h-7"></canvas>
                        <div class="flex items-center justify-between gap-2 flex-wrap">
                            <span class="text-[11px] font-bold text-[#A76A36]">Tap or swipe up on the pizza to bake inside the hearth, then tap or swipe down to take it out.</span>
                            <div class="flex items-center gap-1.5">
                                <span id="kitchen-hearth-temp" class="px-2 py-0.5 rounded-lg border border-[#3A2E34] bg-[#FFF6DE] text-[11px] font-black text-[#7A3920] tabular-nums">Hearth 470°F</span>
                                <button id="btn-kitchen-stoke" type="button" class="cozy-btn cozy-btn-compact cozy-btn-butter px-2.5 py-0.5 text-[11px]">Stoke Wood</button>
                                <span id="kitchen-oven-guard-pill" class="hidden px-2 py-0.5 rounded-lg border border-[#3A2E34] bg-[#EAF4EE] text-[11px] font-black text-[#2D5940]">Gino Oven Guard Active</span>
                            </div>
                        </div>
                    </div>
                </div>

                <div id="kitchen-slice-banner" class="hidden max-w-xl mx-auto w-full cozy-card-flat bg-[#FFFDF8]/95 px-3.5 py-2 flex items-center justify-between gap-2 shrink-0">
                    <div class="flex items-center gap-2 min-w-0">
                        <img src="/assets/images/ingredients/tool_cutter.webp" alt="" class="w-6 h-6 shrink-0">
                        <span id="kitchen-slice-hint" class="text-sm font-black text-[#3A2E34]">Swipe straight across the center to slice.</span>
                    </div>
                    <div class="flex items-center gap-1.5 text-base font-black shrink-0 tabular-nums">
                        <span class="text-[#4B4756]">Slices:</span>
                        <span id="kitchen-slice-count" class="text-[#C0583D]">1 / 6</span>
                    </div>
                </div>

                <div id="kitchen-side-tray" class="hidden max-w-2xl mx-auto w-full cozy-card-flat bg-[#FFFDF8]/95 px-3 py-1.5 flex items-center gap-2 shrink-0 overflow-x-auto"></div>

                <div class="kitchen-board-row">
                    <div id="kitchen-board-stage" class="relative w-full h-full min-w-0 min-h-0 flex items-center justify-center">
                        <canvas id="kitchen-board-canvas" class="touch-canvas max-w-full max-h-full"></canvas>

                        <div id="kitchen-hand-guide" class="hidden pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 cozy-pill bg-[#FFF8DC] px-3.5 py-1.5 text-sm font-black shadow">
                            <img src="/assets/images/ui/icon_hand_pointer.webp" alt="" class="w-5 h-5">
                            <span id="kitchen-hand-label">Drag to spread sauce!</span>
                        </div>
                    </div>

                    <div id="kitchen-actions-stack" class="kitchen-actions-stack"></div>
                </div>
            </div>
        </div>

        <div id="kitchen-ticket-drawer"
             class="hidden absolute top-16 left-2.5 z-30 cozy-card bg-[#FFFDF8] p-3.5 max-w-sm w-[calc(100%-1.25rem)] space-y-2 shadow-lg">
            <div class="flex items-center justify-between">
                <span class="text-xs sm:text-sm font-black text-[#C0583D]">ORDER TICKET</span>
                <button id="btn-kitchen-ticket-close" type="button" class="cozy-btn cozy-btn-compact cozy-btn-cream px-3 text-xs sm:text-sm">Close</button>
            </div>
            <div id="kitchen-ticket-customer" class="text-sm font-black text-[#3A2E34]">Bruno</div>
            <p id="kitchen-ticket-text" class="text-xs sm:text-sm font-bold text-[#4B4756] leading-snug"></p>
            <div id="kitchen-ticket-specs" class="text-xs font-extrabold text-[#568971] bg-[#EAF4EE] rounded-lg p-2.5 border border-[#3A2E34]"></div>
        </div>
    </div>
</section>
