<?php

namespace App\Sync;

use Carbon\CarbonInterface;

final class LastWriteWins
{
    /**
     * The moment to store the device's change with, or null when the cloud keeps its version.
     */
    public static function timeToStore(?CarbonInterface $stored, CarbonInterface $device, CarbonInterface $now): ?CarbonInterface
    {
        $device = $device->greaterThan($now) ? $now : $device;

        if ($stored === null || $device->greaterThan($stored)) {
            return $device;
        }

        return null;
    }
}
