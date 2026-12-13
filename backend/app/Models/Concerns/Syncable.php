<?php

namespace App\Models\Concerns;

trait Syncable
{
    public function initializeSyncable(): void
    {
        $this->mergeCasts(['sync_version' => 'integer']);
    }

    public function getDateFormat(): string
    {
        return 'Y-m-d H:i:s.v';
    }
}
