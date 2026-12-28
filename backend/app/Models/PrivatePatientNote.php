<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;

#[Fillable(['patient_id', 'specialist_id', 'content'])]
class PrivatePatientNote extends Model
{
    public const MAX_CONTENT_LENGTH = 5000;

    protected function casts(): array
    {
        return ['content' => 'encrypted'];
    }
}
