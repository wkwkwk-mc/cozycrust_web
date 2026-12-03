@extends('layouts.game')

@section('content')
<script>
    window.__COZY_BOOTSTRAP__ = @json($bootstrap);
</script>

<div id="cozy-root" class="relative w-full h-full overflow-hidden">
    @include('game.partials.auth-gate')
    @include('game.partials.splash')
    @include('game.partials.main-menu')
    @include('game.partials.morning-briefing')
    @include('game.partials.restaurant-floor')
    @include('game.partials.kitchen-prep')
    @include('game.partials.end-of-day')
    @include('game.partials.sub-screens')
    @include('game.partials.modals')
    <div id="cozy-tutorial-layer" class="hidden pointer-events-none absolute inset-0 z-[520] overflow-hidden" aria-live="polite">
        <div id="cozy-tut-ring" class="cozy-tut-ring"></div>
        <div id="cozy-tut-pointer" class="cozy-tut-pointer" data-dir="bottom">
            <img src="/assets/images/ui/icon_hand_pointer.webp" alt="" class="w-9 h-9 object-contain">
        </div>
        <div id="cozy-tut-card" class="cozy-tut-card cozy-card bg-[#FFFDF8] p-2.5 shadow-lg">
            <div class="flex items-center justify-between gap-2 mb-1">
                <span id="cozy-tut-title" class="text-[11px] font-black uppercase tracking-wide text-[#C0583D]">Guide</span>
                <button id="btn-tut-skip" type="button" class="pointer-events-auto cozy-btn cozy-btn-cream px-2 py-0.5 text-[10px]">Skip</button>
            </div>
            <p id="cozy-tut-text" class="text-xs font-extrabold text-[#3A2E34] leading-snug"></p>
        </div>
    </div>
    <div id="cozy-sync-pill" class="hidden pointer-events-none absolute bottom-3 left-3 z-[750] cozy-pill bg-[#FFF6DE] border-[#C0583D] text-[#7A3920] text-xs shadow"></div>
    <div id="cozy-toast-stack" class="pointer-events-none absolute top-3 right-3 z-[800] flex flex-col gap-2 max-w-xs w-full"></div>
</div>
@endsection