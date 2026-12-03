<section id="screen-main-menu" class="cozy-screen hidden absolute inset-0 z-40 overflow-hidden bg-[#FAF4EA]">
    <div id="menu-parallax-bg" class="absolute inset-[-4%] bg-cover bg-center"
         style="background-image: url('/assets/images/restaurant/storefront_bg.webp');"></div>
    <div class="absolute inset-0"
         style="background: linear-gradient(90deg, rgba(250,244,234,0.22) 0%, rgba(250,244,234,0.70) 44%, rgba(250,244,234,0.95) 100%);"></div>

    <div class="menu-layout relative z-10 w-full h-full flex flex-col justify-between">
        <header class="flex items-center justify-between gap-2 flex-wrap">
            <div class="flex items-center gap-2 min-w-0">
                <div class="cozy-card-flat px-3 py-1.5 flex items-center gap-2 min-w-0">
                    <img src="/assets/images/branding/app_icon.webp" alt="Logo" class="w-8 h-8 rounded-lg shrink-0">
                    <div class="min-w-0 leading-tight">
                        <div id="menu-pizzeria-name" class="text-sm sm:text-base font-black text-[#3A2E34] truncate">Cozy Crust</div>
                        <div id="menu-chef-sub" class="text-[11px] font-extrabold text-[#C0583D] truncate">Chef &bull; Slot 1</div>
                    </div>
                </div>

                <div class="flex cozy-card-flat bg-[#FFF6DE] px-3 py-1.5 items-center gap-1.5">
                    <div id="menu-prestige-stars" class="flex items-center gap-0.5"></div>
                    <span id="menu-prestige-title" class="text-xs font-black text-[#3A2E34]">Cozy Corner</span>
                </div>
            </div>

            <div class="flex items-center gap-2 flex-nowrap">
                <span class="cozy-pill">
                    <img src="/assets/images/ui/icon_coin.webp" alt="Coins" class="w-4 h-4">
                    <span id="menu-coins">55</span>
                </span>
                <span class="cozy-pill">
                    <img src="/assets/images/ui/icon_gem.webp" alt="Gems" class="w-4 h-4">
                    <span id="menu-gems">3</span>
                </span>
                <button id="btn-menu-guide" type="button" class="cozy-btn cozy-btn-butter px-3.5 py-2 text-sm">
                    <img src="/assets/images/ui/icon_book.webp" alt="" class="w-4 h-4">
                    <span>How to Play</span>
                </button>
                <button id="btn-menu-slots" type="button" class="cozy-btn cozy-btn-cream px-3.5 py-2 text-sm">
                    <img src="/assets/images/ui/icon_shop.webp" alt="" class="w-4 h-4">
                    <span>Saves</span>
                </button>
                <button id="btn-menu-account" type="button" class="cozy-btn cozy-btn-cream px-3.5 py-2 text-sm">
                    <img src="/assets/images/ui/icon_people.webp" alt="" class="w-4 h-4">
                    <span id="menu-account-label" class="max-w-[120px] truncate">Account</span>
                </button>
                <button id="btn-menu-sound" type="button" class="cozy-btn cozy-btn-compact cozy-btn-cream px-3 py-2 text-xs" aria-label="Toggle Sound">
                    <img id="menu-sound-icon" src="/assets/images/ui/icon_sound_on.webp" alt="Sound" class="w-5 h-5">
                </button>
                <button type="button" data-fullscreen-toggle class="cozy-btn cozy-btn-compact cozy-btn-cream px-3 py-2 text-xs" aria-label="Fullscreen"></button>
            </div>
        </header>

        <div class="menu-columns">
            <div class="menu-owner">
                <button id="btn-menu-chef-tap" type="button" aria-label="Say hello to the chef">
                    <img id="menu-chef-sprite" src="/assets/images/characters/main_chef_placeholder.webp" alt="">
                    <img class="chef-heart" src="/assets/images/ui/icon_heart.webp" alt="">
                </button>
                <button id="btn-menu-rank" class="cozy-btn cozy-btn-cream px-4 py-2" type="button">
                    <img src="/assets/images/ui/icon_chef_rank.webp" alt="" class="w-5 h-5">
                    <span id="menu-chef-rank"></span>
                </button>
            </div>
            <div class="menu-actions">
                <button id="btn-menu-continue" type="button" class="cozy-btn cozy-btn-terracotta menu-entry">
                    <img src="/assets/images/ui/icon_pizza.webp" alt="">
                    <span class="min-w-0">
                        <strong id="menu-continue-label"></strong>
                        <span id="menu-chapter-title" class="block"></span>
                    </span>
                    <span id="menu-day-pill" class="cozy-pill"></span>
                </button>
                <div class="menu-tiles">
                    @foreach ([
                        ['shop', 'shop', 'Decor Shop', 'decor-count', 'butter'],
                        ['staff', 'people', 'Staff', 'staff-count', 'blush'],
                        ['upgrades', 'upgrade', 'Upgrades', 'upgrades-count', 'sage'],
                        ['codex', 'heart', 'Story & Neighbors', 'chapters-count', 'cream'],
                        ['recipes', 'book', 'Recipes', 'recipes-count', 'cream'],
                        ['achievements', 'trophy', 'Achievements', 'goals-label', 'cream'],
                    ] as [$nav, $icon, $label, $count, $color])
                        <button type="button" data-nav="{{ $nav }}" class="cozy-btn cozy-btn-{{ $color }} relative">
                            <img src="/assets/images/ui/icon_{{ $icon }}.webp" alt="">
                            <strong>{{ $label }}</strong>
                            <small id="menu-{{ $count }}"></small>
                            @if ($nav === 'achievements')
                                <span id="menu-ach-badge" class="hidden absolute top-1.5 right-1.5 cozy-pill bg-[#E07A5F] text-white"></span>
                            @endif
                        </button>
                    @endforeach
                </div>
                <footer class="flex items-center justify-between flex-wrap gap-2">
                    <span id="menu-pie-stats" class="cozy-pill"></span>
                    <div class="flex gap-2 flex-wrap">
                        <button id="btn-menu-garden" type="button" class="relative cozy-btn cozy-btn-sage px-3.5 py-2">
                            <img src="/assets/images/ui/garden_basil.webp" alt="" class="w-4 h-4 object-contain">
                            <span>Garden</span>
                            <span id="menu-garden-badge" class="hidden absolute -top-1.5 -right-1.5 px-1.5 rounded-full bg-[#E07A5F] text-white border border-[#3A2E34] text-[10px] font-black">1</span>
                        </button>
                        <button id="btn-menu-challenge" type="button" class="cozy-btn cozy-btn-butter px-3.5 py-2">
                            <img src="/assets/images/ui/icon_trophy.webp" alt="" class="w-4 h-4">
                            <span>Daily Rush</span>
                        </button>
                        <button type="button" data-nav="settings" class="cozy-btn cozy-btn-cream px-4 py-2">
                            <img src="/assets/images/ui/icon_settings.webp" alt="" class="w-4 h-4">
                            <span>Settings</span>
                        </button>
                        <button id="btn-menu-newgame" type="button" class="cozy-btn cozy-btn-cream px-4 py-2">New Game</button>
                    </div>
                </footer>
            </div>
        </div>
    </div>
</section>