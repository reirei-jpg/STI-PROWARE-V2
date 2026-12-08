<?php

/**
 * The router of "php artisan serve" (Laravel uses this file when it exists).
 * On a PC where the antivirus checks local web traffic, 1 in 4 big files
 * lost its last part, because PHP's built-in server closes the connection at
 * once: pages opened without their styles or scripts (8 Dec 2026). So the
 * built files and pictures are sent from here: small (gzip), with the
 * connection held a moment longer, and kept by the browser (their names
 * change whenever they change). Everything else goes to Laravel's own
 * router, held a moment too. A real web server does not use this file.
 */
$holdOpen = function (): void {
    if (ob_get_level() > 0) {
        ob_end_flush();
    }

    flush();
    usleep(40_000);
};

$path = urldecode(parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH) ?? '');
$types = [
    'css' => 'text/css; charset=UTF-8', 'js' => 'text/javascript; charset=UTF-8', 'woff2' => 'font/woff2',
    'jpg' => 'image/jpeg', 'jpeg' => 'image/jpeg', 'png' => 'image/png', 'webp' => 'image/webp', 'gif' => 'image/gif',
];

if (preg_match('#^/(build/assets|storage/products|images)/[\w.\-]+\.(\w+)$#', $path, $parts) === 1
    && isset($types[strtolower($parts[2])])
    && is_file($file = __DIR__.'/public'.$path)) {
    $content = (string) file_get_contents($file);

    header('Content-Type: '.$types[strtolower($parts[2])]);
    header('X-Content-Type-Options: nosniff');
    header('Cache-Control: public, '.($parts[1] === 'images' ? 'max-age=3600' : 'max-age=31536000, immutable'));

    if (in_array($parts[2], ['css', 'js'], true) && function_exists('gzencode') && str_contains($_SERVER['HTTP_ACCEPT_ENCODING'] ?? '', 'gzip')) {
        header('Content-Encoding: gzip');
        header('Vary: Accept-Encoding');
        $content = (string) gzencode($content, 6);
    }

    header('Content-Length: '.strlen($content));
    echo $content;
    $holdOpen();

    return true;
}

$handled = require __DIR__.'/vendor/laravel/framework/src/Illuminate/Foundation/resources/server.php';

if ($handled === false) {
    return false;
}

$holdOpen();

return true;
