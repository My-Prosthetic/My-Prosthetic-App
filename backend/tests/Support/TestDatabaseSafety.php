<?php

namespace Tests\Support;

use RuntimeException;

final class TestDatabaseSafety
{
    public static function assertSafe(string $environment, string $database, ?string $connectedDatabase = null): void
    {
        if ($environment !== 'testing'
            || $database !== 'app_test'
            || ($connectedDatabase !== null && $connectedDatabase !== $database)) {
            throw new RuntimeException('Refusing to run database tests outside app_test in the testing environment.');
        }
    }
}
