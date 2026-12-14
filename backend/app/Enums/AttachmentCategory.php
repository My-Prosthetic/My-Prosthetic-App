<?php

namespace App\Enums;

use App\Enums\Concerns\HasValues;

enum AttachmentCategory: string
{
    use HasValues;

    case IMAGE = 'image';
    case VIDEO = 'video';
    case PDF = 'pdf';
    case MODEL = 'model';
    case AUDIO = 'audio';
    case DOCUMENT = 'document';
}
