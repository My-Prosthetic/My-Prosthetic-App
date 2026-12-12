<?php

namespace App\Sync\Collections;

/**
 * Conditions and Medications always join the patient's profile in the cloud, whichever id the device sent.
 */
abstract class ProfileListCollection extends SyncCollection
{
    protected function corrected(array $record): array
    {
        $profileId = $this->profileOfPatient()->value('id');

        return $profileId === null ? $record : [...$record, 'medical_profile_id' => $profileId];
    }

    protected function checkReferences(array $record, int $index): void
    {
        if (! $this->profileOfPatient()->whereKey($record['medical_profile_id'])->exists()) {
            throw $this->refusal($index, 'medical_profile_id');
        }
    }
}
