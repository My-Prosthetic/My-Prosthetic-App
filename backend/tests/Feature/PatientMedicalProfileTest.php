<?php

namespace Tests\Feature;

use App\Enums\KLevel;
use App\Models\Condition;
use App\Models\MedicalProfile;
use App\Models\Medication;
use App\Models\User;
use App\Models\UserShare;
use App\ValueObjects\SharePermissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class PatientMedicalProfileTest extends TestCase
{
    use RefreshDatabase;

    private User $patient;

    private User $prosthetist;

    private MedicalProfile $profile;

    private string $url;

    protected function setUp(): void
    {
        parent::setUp();

        $this->patient = User::factory()->create();
        $this->prosthetist = User::factory()->prosthetist()->create();

        $this->profile = MedicalProfile::factory()
            ->for($this->patient, 'patient')
            ->create(['k_level' => KLevel::K3]);

        Condition::factory()->for($this->profile)->create(['name' => 'Type 2 diabetes']);
        Medication::factory()->for($this->profile)->create([
            'name' => 'Metformin 500 mg',
            'usage' => 'Type 2 diabetes',
        ]);

        $this->url = "/api/patients/{$this->patient->id}/medical-profile";
    }

    private function share(User $patient, User $specialist, bool $medicalHistory = true): UserShare
    {
        return UserShare::query()->forceCreate([
            'patient_id' => $patient->id,
            'specialist_id' => $specialist->id,
            'permissions' => new SharePermissions(medicalHistory: $medicalHistory),
        ]);
    }

    private function actAsSharedProsthetist(): void
    {
        $this->share($this->patient, $this->prosthetist);
        Sanctum::actingAs($this->prosthetist);
    }

    // Authorization

    public function test_unauthenticated_request_returns_401(): void
    {
        $this->getJson($this->url)->assertUnauthorized();
    }

    public function test_prosthetist_without_share_gets_403(): void
    {
        Sanctum::actingAs($this->prosthetist);

        $this->getJson($this->url)->assertForbidden();
    }

    public function test_share_without_medical_history_gets_403(): void
    {
        $this->share($this->patient, $this->prosthetist, medicalHistory: false);
        Sanctum::actingAs($this->prosthetist);

        $this->getJson($this->url)->assertForbidden();
    }

    public function test_share_granted_to_another_prosthetist_gets_403(): void
    {
        $this->share($this->patient, User::factory()->prosthetist()->create());
        Sanctum::actingAs($this->prosthetist);

        $this->getJson($this->url)->assertForbidden();
    }

    public function test_revoked_share_gets_403(): void
    {
        $share = $this->share($this->patient, $this->prosthetist);
        Sanctum::actingAs($this->prosthetist);
        $this->getJson($this->url)->assertOk();

        $share->delete();

        $this->getJson($this->url)->assertForbidden();
    }

    public function test_unknown_patient_id_gets_403_not_404(): void
    {
        Sanctum::actingAs($this->prosthetist);

        $this->getJson('/api/patients/'.Str::uuid().'/medical-profile')->assertForbidden();
    }

    public function test_other_patient_gets_403(): void
    {
        Sanctum::actingAs(User::factory()->create());

        $this->getJson($this->url)->assertForbidden();
    }

    public function test_admin_gets_403(): void
    {
        Sanctum::actingAs(User::factory()->admin()->create());

        $this->getJson($this->url)->assertForbidden();
    }

    public function test_share_does_not_expose_a_different_patient(): void
    {
        $other = User::factory()->create();
        MedicalProfile::factory()->for($other, 'patient')->create();
        $this->share($this->patient, $this->prosthetist);
        Sanctum::actingAs($this->prosthetist);

        $this->getJson("/api/patients/{$other->id}/medical-profile")->assertForbidden();
    }

    // Response

    public function test_returns_expected_json_structure(): void
    {
        $this->actAsSharedProsthetist();

        $this->getJson($this->url)
            ->assertOk()
            ->assertJsonPath('data.id', $this->profile->id)
            ->assertJsonPath('data.k_level', 'K3')
            ->assertJsonPath('data.conditions.0.name', 'Type 2 diabetes')
            ->assertJsonPath('data.medications.0.usage', 'Type 2 diabetes')
            ->assertJsonStructure([
                'data' => [
                    'id', 'k_level', 'updated_at',
                    'conditions' => [['id', 'name']],
                    'medications' => [['id', 'name', 'usage']],
                ],
            ]);
    }

    public function test_does_not_leak_internal_fields(): void
    {
        $this->actAsSharedProsthetist();

        $response = $this->getJson($this->url)->assertOk();

        foreach (['user_id', 'created_at', 'deleted_at', 'is_dirty'] as $field) {
            $response->assertJsonMissingPath("data.$field");
        }
        foreach (['medical_profile_id', 'created_at', 'deleted_at'] as $field) {
            $response->assertJsonMissingPath("data.conditions.0.$field");
            $response->assertJsonMissingPath("data.medications.0.$field");
        }
    }

    public function test_soft_deleted_conditions_and_medications_are_omitted(): void
    {
        Condition::factory()->for($this->profile)->create(['name' => 'Latex allergy'])->delete();
        Medication::factory()->for($this->profile)->create()->delete();
        $this->actAsSharedProsthetist();

        $this->getJson($this->url)
            ->assertOk()
            ->assertJsonCount(1, 'data.conditions')
            ->assertJsonCount(1, 'data.medications');
    }

    public function test_null_k_level_is_returned_as_null(): void
    {
        $this->profile->update(['k_level' => null]);
        $this->actAsSharedProsthetist();

        $this->getJson($this->url)->assertOk()->assertJsonPath('data.k_level', null);
    }

    public function test_patient_without_profile_gets_404(): void
    {
        $this->profile->delete();
        $this->actAsSharedProsthetist();

        $this->getJson($this->url)->assertNotFound();
    }

    public function test_patient_can_read_own_profile(): void
    {
        Sanctum::actingAs($this->patient);

        $this->getJson($this->url)->assertOk()->assertJsonPath('data.k_level', 'K3');
    }

    // Authorization: one condition fails at a time

    public function test_share_on_a_non_patient_target_gets_403(): void
    {
        // The share is valid and includes medical history, so the only failing
        // condition is that the target user is a prosthetist, not a patient.
        $otherProsthetist = User::factory()->prosthetist()->create();
        MedicalProfile::factory()->for($otherProsthetist, 'patient')->create();
        $this->share($otherProsthetist, $this->prosthetist);
        Sanctum::actingAs($this->prosthetist);

        $this->getJson("/api/patients/{$otherProsthetist->id}/medical-profile")
            ->assertForbidden();
    }

    public function test_narrowing_a_share_takes_effect_on_the_next_request(): void
    {
        $share = $this->share($this->patient, $this->prosthetist);
        Sanctum::actingAs($this->prosthetist);
        $this->getJson($this->url)->assertOk();

        $share->update(['permissions' => new SharePermissions(medicalHistory: false)]);

        $this->getJson($this->url)->assertForbidden();
    }

    // Data: isolation and empty states

    public function test_response_contains_only_the_requested_patients_data(): void
    {
        $other = User::factory()->create();
        $otherProfile = MedicalProfile::factory()
            ->for($other, 'patient')
            ->create(['k_level' => KLevel::K1]);
        Condition::factory()->for($otherProfile)->create(['name' => 'Penicillin allergy']);
        Medication::factory()->for($otherProfile)->create([
            'name' => 'Ramipril 5 mg',
            'usage' => 'Hypertension',
        ]);

        // Shared with the same prosthetist, so only the query scoping separates them.
        $this->share($other, $this->prosthetist);
        $this->actAsSharedProsthetist();

        $this->getJson($this->url)
            ->assertOk()
            ->assertJsonPath('data.id', $this->profile->id)
            ->assertJsonPath('data.k_level', 'K3')
            ->assertJsonCount(1, 'data.conditions')
            ->assertJsonCount(1, 'data.medications')
            ->assertJsonMissing(['name' => 'Penicillin allergy'])
            ->assertJsonMissing(['name' => 'Ramipril 5 mg']);
    }

    public function test_profile_without_conditions_or_medications_returns_empty_lists(): void
    {
        $empty = User::factory()->create();
        MedicalProfile::factory()->for($empty, 'patient')->create(['k_level' => KLevel::K2]);
        $this->share($empty, $this->prosthetist);
        Sanctum::actingAs($this->prosthetist);

        $this->getJson("/api/patients/{$empty->id}/medical-profile")
            ->assertOk()
            ->assertJsonPath('data.conditions', [])
            ->assertJsonPath('data.medications', []);
    }
}
