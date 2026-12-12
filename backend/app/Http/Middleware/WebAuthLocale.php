<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class WebAuthLocale
{
    public function handle(Request $request, Closure $next): Response
    {
        $locale = app()->getLocale();
        app()->setLocale($request->getPreferredLanguage(['pl', 'en']) ?? 'pl');
        try {
            return $next($request);
        } finally {
            app()->setLocale($locale);
        }
    }
}
