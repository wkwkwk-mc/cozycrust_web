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
    <div id="cozy-sync-pill" class="hidden pointer-events-none absolute bottom-3 left-3 z-[750] cozy-pill bg-[#FFF6DE] border-[#C0583D] text-[#7A3920] text-xs shadow"></div>
    <div id="cozy-toast-stack" class="pointer-events-none absolute top-3 right-3 z-[800] flex flex-col gap-2 max-w-xs w-full"></div>
</div>
@endsection