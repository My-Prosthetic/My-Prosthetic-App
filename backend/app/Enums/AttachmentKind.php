<?php

namespace App\Enums;

use App\Enums\Concerns\HasValues;

enum AttachmentKind: string
{
    use HasValues;

    case FILE = 'file';
    case FOLDER = 'folder';
}
