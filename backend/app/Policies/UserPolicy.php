<?php

namespace App\Policies;

use App\Enums\UserRole;
use App\Models\User;

class UserPolicy
{
    /**
     * Whether the actor may see this patient's records at all; record policies decide
     * which ones. A grant that selects nothing still lets the relationship be seen.
     */
    public function viewRecords(User $actor, User $patient): bool
    {
        if ($patient->role !== UserRole::PATIENT) {
            return false;
        }

        return $actor->is($patient)
            || ($actor->role === UserRole::PROSTHETIST && $actor->receivedShareFrom($patient) !== null);
    }

    private function hasMedicalHistoryAccess(User $actor, User $patient): bool
    {
        if ($patient->role !== UserRole::PATIENT) {
            return false;
        }

        return $actor->is($patient)
            || ($actor->role === UserRole::PROSTHETIST
                && $actor->receivedShareFrom($patient)?->permissions->medicalHistory === true);
    }

    public function viewMedicalProfile(User $actor, User $patient): bool
    {
        return $this->hasMedicalHistoryAccess($actor, $patient);
    }

    public function viewMeasurements(User $actor, User $patient): bool
    {
        return $this->hasMedicalHistoryAccess($actor, $patient);
    }

    public function viewIncidents(User $actor, User $patient): bool
    {
        if ($patient->role !== UserRole::PATIENT) {
            return false;
        }
        if ($actor->is($patient)) {
            return true;
        }

        return $actor->role === UserRole::PROSTHETIST
            && ($actor->receivedShareFrom($patient)?->permissions->incidents ?? []) !== [];
    }
}
