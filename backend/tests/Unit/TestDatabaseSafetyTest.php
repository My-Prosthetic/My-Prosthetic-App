<?php

namespace Tests\Unit;

use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use RuntimeException;
use Tests\Support\TestDatabaseSafety;

class TestDatabaseSafetyTest extends TestCase
{
    #[DataProvider('unsafeConnections')]
    public function test_unsafe_connections_are_rejected_before_refreshing_data(string $environment, string $database, ?string $actual): void
    {
        $this->expectException(RuntimeException::class);
        TestDatabaseSafety::assertSafe($environment, $database, $actual);
    }

    public static function unsafeConnections(): iterable
    {
        yield 'application database' => ['testing', 'app', null];
        yield 'different actual database' => ['testing', 'app_test', 'app'];
        yield 'production environment' => ['production', 'app_test', null];
        yield 'another test database' => ['testing', 'app_web56_test', null];
    }

    #[DataProvider('safeConnections')]
    public function test_dedicated_test_connections_are_allowed(string $database, ?string $actual): void
    {
        TestDatabaseSafety::assertSafe('testing', $database, $actual);
        $this->addToAssertionCount(1);
    }

    public static function safeConnections(): iterable
    {
        yield ['app_test', 'app_test'];
        yield ['app_test', null];
    }
}
