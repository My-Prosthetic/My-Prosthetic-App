<?php

namespace Tests;

use Illuminate\Foundation\Application;
use Illuminate\Foundation\Testing\TestCase as BaseTestCase;
use Tests\Support\TestDatabaseSafety;

abstract class TestCase extends BaseTestCase
{
    public function createApplication(): Application
    {
        $app = parent::createApplication();
        $connection = $app['config']->get('database.default');
        $database = (string) $app['config']->get('database.connections.'.$connection.'.database');
        TestDatabaseSafety::assertSafe($app->environment(), $database);
        if ($app['config']->get('database.connections.'.$connection.'.driver') === 'pgsql') {
            $connectedDatabase = $app['db']->connection($connection)->selectOne('SELECT current_database() AS database_name')->database_name;
            TestDatabaseSafety::assertSafe($app->environment(), $database, $connectedDatabase);
        }

        return $app;
    }

    /**
     * Drop users cached by auth guards, which persist across requests in one test.
     */
    protected function forgetAuthenticatedUser(): void
    {
        $this->app['auth']->forgetGuards();
    }
}
