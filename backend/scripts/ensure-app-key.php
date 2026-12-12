<?php

use Illuminate\Contracts\Console\Kernel;

require __DIR__.'/../vendor/autoload.php';
$app = require __DIR__.'/../bootstrap/app.php';
$kernel = $app->make(Kernel::class);
$kernel->bootstrap();
if ((string) config('app.key') !== '') {
    echo "Application key already configured; keeping it unchanged.\n";
    exit(0);
}
$status = $kernel->call('key:generate');
echo $kernel->output();
exit($status);
