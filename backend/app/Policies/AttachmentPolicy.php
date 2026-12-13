<?php

namespace App\Policies;

use App\Models\Attachment;
use App\Models\User;

class AttachmentPolicy
{
    public function upload(User $actor, Attachment $attachment): bool
    {
        return $attachment->user()->is($actor);
    }

    public function view(User $actor, Attachment $attachment): bool
    {
        return $attachment->user()->is($actor);
    }
}
