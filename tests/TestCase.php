<?php

namespace Tests;

use Illuminate\Foundation\Application;
use Illuminate\Foundation\Testing\TestCase as BaseTestCase;
use Laravel\Fortify\Features;
use RuntimeException;

abstract class TestCase extends BaseTestCase
{
    /**
     * Stops before RefreshDatabase runs when the tests are not on SQLite
     * (e.g. a cached config from `php artisan optimize` pointing at the real
     * PostgreSQL database), so a test run can never wipe the real data.
     */
    public function createApplication(): Application
    {
        $app = parent::createApplication();

        if ($app['config']->get('database.default') !== 'sqlite') {
            throw new RuntimeException('Tests must run on SQLite, not ['.$app['config']->get('database.default').']. Run `php artisan optimize:clear`, then run the tests again.');
        }

        return $app;
    }

    protected function skipUnlessFortifyHas(string $feature, ?string $message = null): void
    {
        if (! Features::enabled($feature)) {
            $this->markTestSkipped($message ?? "Fortify feature [{$feature}] is not enabled.");
        }
    }
}
