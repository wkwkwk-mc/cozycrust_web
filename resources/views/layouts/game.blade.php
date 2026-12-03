<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover">
    <meta name="csrf-token" content="{{ csrf_token() }}">
    <meta name="theme-color" content="#E07A5F">
    <meta name="apple-mobile-web-app-capable" content="yes">
    <meta name="apple-mobile-web-app-title" content="Cozy Crust">
    <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
    <meta name="mobile-web-app-capable" content="yes">
    <title>Cozy Crust</title>
    <link rel="manifest" href="{{ route('manifest') }}">
    <link rel="icon" href="/assets/images/branding/app_icon.webp" type="image/webp">
    <link rel="apple-touch-icon" href="/assets/images/branding/app_icon.webp">
    @vite(['resources/css/app.css', 'resources/js/app.js'])
</head>
<body class="w-full h-dvh overflow-hidden bg-[#FAF4EA] select-none">
    <div id="app-shell" class="relative w-full h-full overflow-hidden">
        @yield('content')
    </div>
    @include('game.partials.device-notice')
</body>
</html>
