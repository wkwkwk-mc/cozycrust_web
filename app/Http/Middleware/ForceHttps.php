<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class ForceHttps
{
    public function handle(Request $request, Closure $next): Response
    {
        $appUrl = (string) config('app.url', '');
        $shouldForceHttps = ! app()->environment(['local', 'testing'])
            && (app()->environment('production') || str_starts_with($appUrl, 'https://'));

        if ($shouldForceHttps && ! $request->secure()) {
            return redirect()->secure($request->getRequestUri(), 301);
        }

        $response = $next($request);

        if ($shouldForceHttps && $request->secure()) {
            $response->headers->set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
        }

        return $response;
    }
}