#!/bin/sh
set -eu

composer install --no-interaction --prefer-dist
if [ ! -f .env ]; then
    cp .env.example .env
fi
php scripts/ensure-app-key.php
exec php-fpm
