<?php

namespace App\Http\Controllers;

use App\Http\Resources\MedicalProfileResource;
use App\Models\User;

/**
 * A patient's medical profile as seen by a specialist. Access is decided by the
 * route's `viewMedicalProfile` check, so this only loads and shapes the data.
 */
class PatientMedicalProfileController extends Controller
{
    public function show(User $patient): MedicalProfileResource
    {
        $profile = $patient->medicalProfile()
            ->with([
                'conditions' => fn ($query) => $query->orderBy('created_at'),
                'medications' => fn ($query) => $query->orderBy('created_at'),
            ])
            ->firstOrFail();

        return MedicalProfileResource::make($profile);
    }
}
