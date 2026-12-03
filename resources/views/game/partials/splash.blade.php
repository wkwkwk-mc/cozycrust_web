<section id="screen-splash" class="cozy-screen hidden absolute inset-0 z-50 flex flex-col items-center justify-center bg-[#FAF4EA] p-4"
         style="background-image: radial-gradient(circle at 50% 42%, rgba(255,253,248,0.88), rgba(240,228,210,0.96));">
    <div class="cozy-card cozy-modal-frame-sm p-5 sm:p-6 flex flex-col items-center text-center gap-3.5">
        <div class="relative w-32 h-32 sm:w-36 sm:h-36 rounded-2xl overflow-hidden border-2 border-[#3A2E34] bg-[#FFFDF8]">
            <img src="/assets/images/branding/splash_art.webp" alt="Cozy Crust" class="w-full h-full object-cover">
        </div>
        <div class="flex items-center gap-2">
            <img src="/assets/images/branding/app_icon.webp" alt="Icon" class="w-8 h-8 rounded-lg border border-[#3A2E34]">
            <h1 class="text-2xl font-black tracking-tight text-[#3A2E34]">Cozy Crust</h1>
        </div>
        <p class="text-xs font-extrabold text-[#4B4756]">
            Maple Street Pizzeria &bull; 45 Chapters &bull; Endless Mode
        </p>

        <div id="splash-progress-wrap" class="w-full space-y-2">
            <div class="flex items-center justify-between text-[11px] font-black text-[#3A2E34]">
                <span id="splash-status-text" class="truncate text-[#A76A36]">Heating the oven...</span>
                <span id="splash-progress-pct" class="shrink-0">0%</span>
            </div>
            <div class="w-full h-3.5 rounded-full bg-[#F0E4D2] border-2 border-[#3A2E34] overflow-hidden">
                <div id="splash-progress-bar" class="h-full bg-[#E07A5F]" style="width: 0%"></div>
            </div>
            <div id="splash-progress-count" class="text-[11px] font-extrabold text-[#4B4756]">
                Loading game files (0 / 0)
            </div>
        </div>

        <button id="btn-splash-enter" type="button"
                class="hidden cozy-btn cozy-btn-terracotta px-7 py-3.5 text-base w-full">
            <img src="/assets/images/ui/icon_flame.webp" alt="" class="w-6 h-6">
            <span>Tap to Play Fullscreen</span>
        </button>
    </div>
</section>