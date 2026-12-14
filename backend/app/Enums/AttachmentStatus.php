<?php

namespace App\Enums;

use App\Enums\Concerns\HasValues;

enum AttachmentStatus: string
{
    use HasValues;

    case AWAITING_UPLOAD = 'awaiting_upload';
    case PENDING = 'pending';
    case READY = 'ready';
    case FAILED = 'failed';
}
