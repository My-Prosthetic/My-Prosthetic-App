<?php

namespace App\Sync;

use App\Models\User;
use Carbon\CarbonImmutable;

final class SyncRun
{
    public bool $wrote = false;

    public function __construct(
        public readonly User $patient,
        public readonly CarbonImmutable $now,
        public readonly int $version,
    ) {}
}
