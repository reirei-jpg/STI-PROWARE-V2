<!DOCTYPE html>
<html lang="{{ str_replace('_', '-', app()->getLocale()) }}" style="color-scheme: light">
    <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">

        {{-- STI PROWARE is light mode only for now, like V1 --}}
        <style>
            html {
                background-color: #f3f7fa;
            }
        </style>

        {{-- A page whose styles or scripts did not arrive opens again by itself, up to 3 times, instead of showing broken. --}}
        <script>
            (function () {
                var key = 'proware-reopened';
                var tries = Number(sessionStorage.getItem(key) || 0);
                var reopening = false;
                function reopen() {
                    if (reopening || tries >= 3 || !navigator.onLine) { return; }
                    reopening = true;
                    sessionStorage.setItem(key, String(tries + 1));
                    setTimeout(function () { location.reload(); }, 400);
                }
                function isEmpty() {
                    var app = document.getElementById('app');
                    return !app || app.childElementCount === 0;
                }
                addEventListener('error', function (event) {
                    var file = event.target;
                    if ((file instanceof HTMLLinkElement && file.rel === 'stylesheet') || (file instanceof HTMLScriptElement && file.src && isEmpty())) { reopen(); }
                }, true);
                addEventListener('load', function () {
                    setTimeout(function () {
                        if (isEmpty()) { reopen(); } else if (!reopening) { sessionStorage.removeItem(key); }
                    }, 5000);
                });
            })();
        </script>

        <link rel="icon" href="/favicon.ico" sizes="any">
        <link rel="icon" href="/favicon.svg" type="image/svg+xml">
        <link rel="apple-touch-icon" href="/apple-touch-icon.png">

        @fonts

        @viteReactRefresh
        @vite(['resources/css/app.css', 'resources/js/app.tsx', "resources/js/pages/{$page['component']}.tsx"])
        <x-inertia::head>
            <title>{{ config('app.name', 'Laravel') }}</title>
        </x-inertia::head>
    </head>
    <body class="font-sans antialiased">
        <x-inertia::app />
    </body>
</html>
