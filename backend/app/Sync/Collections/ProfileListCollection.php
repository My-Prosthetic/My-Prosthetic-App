<?php

namespace App\Sync\Collections;

/**
 * Conditions and Medications always join the patient's profile in the cloud, whichever id the device sent.
 */
abstract class ProfileListCollection extends SyncCollection
{
    protected function withReferences(array $record, int $index): array
    {
        $profileId = $this->profileOfPatient()->value('id');

        if ($profileId === null) {
            throw $this->refusal($index, 'medical_profile_id');
        }

        return [...$record, 'medical_profile_id' => $profileId];
    }
}
