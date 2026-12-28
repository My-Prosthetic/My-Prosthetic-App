<?php

namespace Tests\Feature;

use App\Enums\KLevel;
use App\Models\Condition;
use App\Models\Incident;
use App\Models\MedicalProfile;
use App\Models\Medication;
use App\Models\PrivatePatientNote;
use App\Models\Prosthesis;
use App\Models\User;
use App\Models\UserShare;
use App\ValueObjects\SharePermissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Tests\TestCase;

class PatientCardTest extends TestCase
{
    use RefreshDatabase;

    public function test_card_respects_each_permission_and_shows_only_current_medication(): void
    {
        $patient = User::factory()->create();
        $specialist = User::factory()->prosthetist()->create();
        $profile = MedicalProfile::factory()->for($patient, 'patient')->create(['k_level' => KLevel::K3]);
        $condition = Condition::factory()->for($profile)->create();
        $active = Medication::factory()->for($profile)->create();
        Medication::factory()->for($profile)->create()->delete();
        $shared = Prosthesis::factory()->for($patient)->create();
        Prosthesis::factory()->for($patient)->create();
        $grant = $this->grant($patient, $specialist, new SharePermissions(true, [$shared->id]));
        $path = "/api/patients/{$patient->id}/card";

        $this->as($specialist)->getJson($path)->assertOk()
            ->assertJsonPath('data.name', $patient->name)
            ->assertJsonPath('data.display_id', '#MP-'.Str::upper($patient->id))
            ->assertJsonPath('data.access_since', $grant->created_at->toISOString())
            ->assertJsonPath('data.email', $patient->email)
            ->assertJsonMissingPath('data.age')
            ->assertJsonMissingPath('data.phone')
            ->assertJsonPath('data.medical_profile.k_level', 'K3')
            ->assertJsonPath('data.medical_profile.conditions.0.name', $condition->name)
            ->assertJsonPath('data.medical_profile.medications.*.id', [$active->id])
            ->assertJsonPath('data.medical_profile.medications.0.usage', $active->usage)
            ->assertJsonPath('data.amputations.*.id', [$shared->id])
            ->assertJsonMissingPath('data.private_note');

        $this->as($patient)->putJson("/api/shares/{$specialist->id}", [
            'permissions' => ['medical_history' => false, 'prostheses' => [$shared->id]],
        ])->assertOk();
        $this->as($specialist)->getJson($path)->assertOk()
            ->assertJsonPath('data.can_view_medical_history', false)
            ->assertJsonPath('data.medical_profile', null)
            ->assertJsonPath('data.email', null)
            ->assertJsonPath('data.amputations.*.id', [$shared->id]);
    }

    public function test_card_and_private_note_require_a_current_grant_to_a_prosthetist(): void
    {
        $patient = User::factory()->create();
        $specialist = User::factory()->prosthetist()->create();
        $otherPatient = User::factory()->create();
        $path = "/api/patients/{$patient->id}";
        $other = "/api/patients/{$otherPatient->id}";
        $this->getJson("$path/card")->assertUnauthorized();
        $this->getJson("$path/private-note")->assertUnauthorized();
        $this->postJson("$path/private-note", ['content' => 'Notatka'])->assertUnauthorized();
        $this->as($patient)->getJson("$path/card")->assertForbidden();
        $this->getJson("$path/private-note")->assertForbidden();
        $this->postJson("$path/private-note", [])->assertForbidden();

        $this->grant($patient, $specialist, new SharePermissions(medicalHistory: true));
        $this->as($specialist)->getJson("$path/card")->assertOk()
            ->assertJsonPath('data.can_view_medical_history', true)
            ->assertJsonPath('data.medical_profile', null)
            ->assertJsonPath('data.can_view_amputations', false);
        $this->getJson("$other/card")->assertForbidden();
        $this->getJson("$other/private-note")->assertForbidden();
        $this->postJson("$other/private-note", ['content' => 'Notatka'])->assertForbidden();
        $this->getJson('/api/patients/'.Str::uuid().'/card')->assertForbidden();
        $this->getJson('/api/patients/invalid/card')->assertNotFound();

        $this->as($patient)->deleteJson("/api/shares/{$specialist->id}")->assertNoContent();
        $this->as($specialist)->getJson("$path/card")->assertForbidden();
        $this->getJson("$path/private-note")->assertForbidden();
        $this->postJson("$path/private-note", ['content' => 'Notatka'])->assertForbidden();
        $this->postJson("$path/notes", ['content' => 'Zalecenie', 'type' => 'recommendation'])->assertForbidden();
    }

    public function test_private_note_is_an_encrypted_upsert_scoped_to_author_and_patient(): void
    {
        $patient = User::factory()->create();
        $first = User::factory()->prosthetist()->create();
        $second = User::factory()->prosthetist()->create();
        $grant = new SharePermissions(medicalHistory: true);
        $this->grant($patient, $first, $grant);
        $this->grant($patient, $second, $grant);
        $path = "/api/patients/{$patient->id}/private-note";

        $this->as($first)->getJson($path)->assertOk()->assertJsonPath('data.content', null);
        $this->postJson($path, [])->assertUnprocessable()->assertJsonValidationErrors('content');
        $this->postJson($path, ['content' => str_repeat('a', 5001)])->assertUnprocessable();
        $this->postJson($path, ['content' => 'Pierwsza wersja'])->assertOk();
        $this->postJson($path, ['content' => 'Po zmianie', 'specialist_id' => $second->id])
            ->assertOk()->assertJsonPath('data.content', 'Po zmianie');
        $this->assertDatabaseCount('private_patient_notes', 1);
        $note = PrivatePatientNote::query()->sole();
        $this->assertSame($first->id, $note->specialist_id);
        $this->assertNotSame('Po zmianie', $note->getRawOriginal('content'));

        $this->as($second)->getJson($path)->assertOk()->assertJsonPath('data.content', null);
        $this->postJson($path, ['content' => 'Druga notatka'])->assertOk();
        $this->as($first)->getJson($path)->assertOk()->assertJsonPath('data.content', 'Po zmianie');
        $this->as($second)->getJson($path)->assertOk()->assertJsonPath('data.content', 'Druga notatka');
        $this->getJson("/api/patients/{$patient->id}/notes")->assertOk()->assertJsonCount(0, 'data');
        $this->as($patient)->getJson("/api/patients/{$patient->id}/notes")->assertOk()->assertJsonCount(0, 'data');
        $this->as($first)->postJson($path, ['content' => ''])->assertOk()->assertJsonPath('data.content', '');
    }

    public function test_recommendations_have_authenticated_authors_and_are_paged_for_the_patient(): void
    {
        $patient = User::factory()->create();
        $specialist = User::factory()->prosthetist()->create();
        $colleague = User::factory()->prosthetist()->create();
        $this->grant($patient, $specialist, SharePermissions::none());
        $path = "/api/patients/{$patient->id}/notes";
        $this->as($specialist)->postJson($path, ['type' => 'recommendation', 'content' => ' '])
            ->assertUnprocessable()->assertJsonValidationErrors('content');

        $ids = [];
        $start = now()->startOfMinute();
        for ($number = 1; $number <= 4; $number++) {
            $date = $start->copy()->addMinutes($number);
            $this->travelTo($date);
            $ids[] = $this->postJson($path, [
                'type' => 'recommendation',
                'content' => "Zalecenie $number",
                'author_id' => $colleague->id,
            ])->assertCreated()
                ->assertHeader('Cache-Control', 'no-store, private')
                ->assertJsonPath('data.author.id', $specialist->id)
                ->assertJsonPath('data.created_at', $date->utc()->toISOString())
                ->json('data.id');
        }

        $this->as($specialist)->getJson("$path?type=recommendation&per_page=3")
            ->assertOk()->assertJsonPath('data.*.id', array_reverse(array_slice($ids, 1)));
        $first = $this->as($patient)->getJson("$path?type=recommendation&per_page=3")
            ->assertOk()->assertHeader('Cache-Control', 'no-store, private')
            ->assertJsonPath('data.*.id', array_reverse(array_slice($ids, 1)));
        $this->getJson($path.'?type=recommendation&per_page=3&cursor='.urlencode($first->json('meta.next_cursor')))
            ->assertOk()->assertJsonPath('data.*.id', [$ids[0]]);
        $this->getJson("$path?per_page=21")->assertUnprocessable()->assertJsonValidationErrors('per_page');
        $this->travelBack();
    }

    public function test_dashboard_search_pagination_incident_read_and_share_removal(): void
    {
        $specialist = User::factory()->prosthetist()->create();
        $patient = User::factory()->create(['name' => 'Łucja Żółć']);
        $prosthesis = Prosthesis::factory()->for($patient)->create();
        $incident = Incident::factory()->for($prosthesis)->create();
        $this->grant($patient, $specialist, new SharePermissions(incidentLog: true));
        foreach (User::factory()->count(5)->create() as $other) {
            $this->grant($other, $specialist, SharePermissions::none());
        }
        $path = '/api/shared-patients';
        $this->as($specialist)->getJson("$path?page=2")->assertOk()
            ->assertJsonCount(1, 'data')->assertJsonPath('meta.last_page', 2)
            ->assertJsonPath('counts', ['all' => 6, 'attention' => 1]);
        $this->getJson("$path?filter=attention&q=zolc%20lucja&page=2")->assertOk()
            ->assertJsonPath('meta.current_page', 1)
            ->assertJsonPath('data.0.has_new_incident', true)
            ->assertJsonPath('data.0.id', $patient->id);
        $this->postJson("$path/{$patient->id}/incidents/read", ['incident_ids' => [$incident->id]])
            ->assertNoContent();
        $this->getJson("$path?filter=attention")->assertOk()
            ->assertJsonPath('counts.attention', 0)->assertJsonCount(0, 'data');
        $this->deleteJson("$path/{$patient->id}")->assertNoContent();
        $this->getJson("/api/patients/{$patient->id}/card")->assertForbidden();
        $this->assertModelExists($patient);
        $this->assertModelExists($prosthesis);
        $this->assertModelExists($incident);
    }

    public function test_revocation_preserves_private_notes_and_the_recommendation_history(): void
    {
        $patient = User::factory()->create();
        [$first, $second, $third] = User::factory()->prosthetist()->count(3)->create()->all();
        $path = "/api/patients/{$patient->id}";
        $history = new SharePermissions(medicalHistory: true);
        $this->grant($patient, $first, $history);
        $this->as($first)->postJson("$path/private-note", ['content' => 'Prywatna notatka A'])->assertOk();
        $firstId = $this->postJson("$path/notes", ['type' => 'recommendation', 'content' => 'Zalecenie A'])
            ->assertCreated()->json('data.id');

        $this->grant($patient, $second, SharePermissions::none());
        $this->as($second)->getJson("$path/notes?type=recommendation")->assertOk()->assertJsonCount(0, 'data');
        $this->as($patient)->putJson("/api/shares/{$second->id}", ['permissions' => $history->toArray()])->assertOk();
        $this->as($second)->getJson("$path/notes?type=recommendation")->assertOk()
            ->assertJsonPath('data.0.id', $firstId);
        $this->travel(1)->minute();
        $secondId = $this->postJson("$path/notes", ['type' => 'recommendation', 'content' => 'Zalecenie B'])
            ->assertCreated()->json('data.id');
        $this->putJson("$path/notes/$firstId", ['content' => 'Cudza korekta'])->assertForbidden();

        $this->as($patient)->deleteJson("/api/shares/{$first->id}")->assertNoContent();
        $this->as($first)->getJson("$path/private-note")->assertForbidden();
        $this->postJson("$path/private-note", ['content' => 'Zmieniona treść'])->assertForbidden();
        $this->getJson("$path/notes?type=recommendation")->assertForbidden();
        $this->assertDatabaseCount('private_patient_notes', 1);

        $this->grant($patient, $third, $history);
        $this->as($third)->getJson("$path/notes?type=recommendation")->assertOk()
            ->assertJsonPath('data.*.id', [$secondId, $firstId]);
        $this->getJson("$path/private-note")->assertOk()->assertJsonPath('data.content', null);
        $this->as($patient)->getJson("$path/notes?type=recommendation")->assertOk()->assertJsonCount(2, 'data');
        $this->grant($patient, $first, $history);
        $this->as($first)->getJson("$path/private-note")->assertOk()->assertJsonPath('data.content', 'Prywatna notatka A');
    }

    private function grant(User $patient, User $specialist, SharePermissions $permissions): UserShare
    {
        $patient->sharedSpecialists()->attach($specialist->id, ['permissions' => $permissions]);

        return $specialist->receivedShares()->where('patient_id', $patient->id)->sole();
    }

    private function as(User $user): static
    {
        $this->forgetAuthenticatedUser();

        return $this->withToken($user->createToken('patient-card-test')->plainTextToken);
    }
}
