<?php

namespace Tests\Feature;

use App\Models\OfflinePatient;
use App\Models\OfflinePatientRecommendation;
use App\Models\User;
use App\ValueObjects\SharePermissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

class OfflinePatientTest extends TestCase
{
    use RefreshDatabase;

    public function test_a_guest_report_creates_an_isolated_card_without_a_user_or_grant(): void
    {
        $specialist = User::factory()->prosthetist()->create();
        $otherSpecialist = User::factory()->prosthetist()->create();
        $patient = User::factory()->create();
        $report = $this->report();

        $id = $this->as($specialist)->upload($report)->assertCreated()
            ->assertJsonPath('data.kind', 'offline')->json('data.id');
        $card = "/api/offline-patients/$id";
        $this->as($specialist)->getJson("$card/card")->assertOk()
            ->assertHeader('Cache-Control', 'no-store, private')
            ->assertJsonPath('data.name', 'Pacjent offline')
            ->assertJsonPath('data.medical_profile.k_level', 'K3')
            ->assertJsonPath('data.medical_profile.conditions.0.name', 'Alergia testowa')
            ->assertJsonPath('data.medical_profile.medications.0.usage', 'Zastosowanie testowe')
            ->assertJsonPath('data.amputations.0.amputation_label', 'Prawa Noga — Udo');
        $this->getJson('/api/shared-patients')->assertOk()
            ->assertJsonPath('data.0.kind', 'offline')
            ->assertJsonPath('data.0.has_new_incident', null);
        $this->getJson("/api/patients/$id/card")->assertForbidden();
        $this->assertDatabaseCount('users', 3);
        $this->assertDatabaseCount('user_shares', 0);
        $record = OfflinePatient::query()->sole();
        $this->assertStringNotContainsString('Alergia testowa', $record->getRawOriginal('report'));

        $this->as($otherSpecialist)->getJson("$card/card")->assertForbidden();
        $this->getJson("$card/private-note")->assertForbidden();
        $this->postJson("$card/private-note", ['content' => 'Treść'])->assertForbidden();
        $this->getJson("$card/notes")->assertForbidden();
        $this->postJson("$card/notes", ['content' => 'Treść', 'type' => 'recommendation'])->assertForbidden();
        $this->deleteJson($card)->assertForbidden();
        $this->as($patient)->getJson("$card/card")->assertForbidden();

        $copy = $this->as($otherSpecialist)->upload($report)->assertCreated()->json('data.id');
        $this->assertNotSame($id, $copy);
        $this->as($specialist)->getJson("/api/offline-patients/$copy/card")->assertForbidden();
    }

    public function test_repeated_import_preserves_notes_and_archiving_retains_the_history(): void
    {
        $specialist = User::factory()->prosthetist()->create();
        $colleague = User::factory()->prosthetist()->create();
        $report = $this->report('Anna Offline');
        $id = $this->as($specialist)->upload($report)->assertCreated()->json('data.id');
        $card = "/api/offline-patients/$id";

        $this->postJson("$card/private-note", ['content' => 'Prywatna treść'])->assertOk();
        $this->postJson("$card/private-note", ['content' => 'Nowa prywatna treść'])->assertOk();
        $this->postJson("$card/notes", ['content' => ' ', 'type' => 'recommendation'])->assertUnprocessable();
        $this->postJson("$card/notes", ['content' => 'Tekst zalecenia', 'type' => 'technical_note'])->assertUnprocessable();
        $this->postJson("$card/notes", [
            'content' => 'Tekst zalecenia',
            'type' => 'recommendation',
            'author_id' => $colleague->id,
        ])->assertCreated()->assertJsonPath('data.author.id', $specialist->id);

        $report['metadata'][0]['value'] = '28.12.2026, 12:05';
        $this->upload($report)->assertOk()->assertJsonPath('data.created', false)->assertJsonPath('data.id', $id);
        $this->assertDatabaseCount('offline_patients', 1);
        $this->as($specialist)->getJson("$card/private-note")->assertOk()->assertJsonPath('data.content', 'Nowa prywatna treść');
        $this->getJson("$card/notes?per_page=1")->assertOk()->assertJsonPath('data.0.content', 'Tekst zalecenia');
        $this->getJson("$card/notes?type=technical_note")->assertOk()->assertJsonCount(0, 'data');
        $this->getJson('/api/shared-patients?filter=attention')->assertOk()->assertJsonCount(0, 'data');
        $this->deleteJson($card)->assertNoContent();
        $this->getJson("$card/card")->assertForbidden();
        $this->postJson("$card/private-note", ['content' => 'Niedozwolony zapis'])->assertForbidden();
        $this->getJson('/api/shared-patients')->assertOk()->assertJsonPath('counts.all', 0);
        $this->upload($report)->assertConflict();

        $archived = OfflinePatient::query()->sole();
        $this->assertNotNull($archived->archived_at);
        $this->assertSame('Nowa prywatna treść', $archived->private_note);
        $this->assertNotSame('Nowa prywatna treść', $archived->getRawOriginal('private_note'));
        $saved = OfflinePatientRecommendation::query()->sole();
        $this->assertSame('Tekst zalecenia', $saved->content);
        $this->assertNotSame('Tekst zalecenia', $saved->getRawOriginal('content'));
    }

    public function test_import_rejects_malformed_oversized_and_foreign_documents_before_persisting(): void
    {
        $patient = User::factory()->create();
        $specialist = User::factory()->prosthetist()->create();
        $this->upload($this->report())->assertUnauthorized();
        $this->as($patient)->upload($this->report())->assertForbidden();
        $this->as($specialist)->upload($this->report(), confirmed: '0')
            ->assertUnprocessable()->assertJsonValidationErrors('offline_confirmed');
        $this->upload([...$this->report(), 'patient_id' => $patient->id])
            ->assertUnprocessable()->assertJsonValidationErrors('file');
        $incomplete = $this->report();
        unset($incomplete['sections'][0]['sections']);
        $this->upload($incomplete)->assertUnprocessable()->assertJsonValidationErrors('file');
        $notAnArray = $this->report();
        $notAnArray['patient'] = new \stdClass;
        $this->upload($notAnArray)->assertUnprocessable()->assertJsonValidationErrors('file');
        $this->upload('{broken')->assertUnprocessable()->assertJsonValidationErrors('file');
        $this->upload(UploadedFile::fake()->create('oversized.json', 5121))
            ->assertUnprocessable()->assertJsonValidationErrors('file');
        $this->assertDatabaseCount('offline_patients', 0);
        $this->assertDatabaseCount('user_shares', 0);
    }

    public function test_the_shared_list_searches_and_pages_both_patient_types_together(): void
    {
        $specialist = User::factory()->prosthetist()->create();
        foreach (['Adam Jeden', 'Bartek Dwa', 'Celina Trzy', 'Daniel Cztery', 'Ewa Pięć'] as $name) {
            $patient = User::factory()->create(['name' => $name]);
            $patient->sharedSpecialists()->attach($specialist->id, ['permissions' => SharePermissions::none()]);
        }
        $this->as($specialist)->upload($this->report('Agnieszka Łabędź'))->assertCreated();
        $offline = $this->upload($this->report('Zofia Żółć'))->assertCreated()->json('data.id');
        $this->getJson('/api/shared-patients')->assertOk()
            ->assertJsonPath('counts.all', 7)->assertJsonCount(5, 'data')
            ->assertJsonPath('data.*.kind', ['online', 'offline', 'online', 'online', 'online']);
        $this->getJson('/api/shared-patients?page=2')->assertOk()
            ->assertJsonPath('meta.last_page', 2)
            ->assertJsonPath('data.*.kind', ['online', 'offline']);
        $this->getJson('/api/shared-patients?q=zolc%20zofia')->assertOk()->assertJsonPath('data.*.id', [$offline]);
        $this->getJson('/api/shared-patients?q=%23MP-'.$offline)->assertOk()->assertJsonPath('data.*.id', [$offline]);
    }

    private function upload(array|string|UploadedFile $report, string $confirmed = '1'): TestResponse
    {
        $file = $report instanceof UploadedFile ? $report : UploadedFile::fake()->createWithContent(
            'mobile-export.json',
            is_array($report) ? json_encode($report, JSON_THROW_ON_ERROR) : $report,
        );

        return $this->post('/api/offline-patients/import', [
            'file' => $file,
            'offline_confirmed' => $confirmed,
        ], ['Accept' => 'application/json']);
    }

    private function report(?string $name = null): array
    {
        $field = fn (string $key, string $value): array => ['key' => $key, 'label' => $key, 'value' => $value];
        $section = fn (string $key, array $records): array => [
            'key' => $key, 'label' => $key, 'noRows' => 'Brak wpisów', 'records' => $records,
        ];

        return [
            'schemaVersion' => 1,
            'source' => 'my-prosthetic-app',
            'title' => 'Raport testowy',
            'patient' => $name === null ? [] : [$field('name', $name)],
            'metadata' => [$field('generatedAt', '28.12.2026, 12:04'), $field('dateRange', '01.12.2026 – 28.12.2026')],
            'sections' => [
                $section('medicalProfile', []) + ['sections' => [
                    $section('profile', [[$field('kLevel', 'K3')]]),
                    $section('conditions', [[$field('name', 'Alergia testowa')]]),
                    $section('medications', [[$field('name', 'Lek testowy'), $field('usage', 'Zastosowanie testowe')]]),
                ]],
                $section('prostheses', []) + ['sections' => [
                    $section('prosthesis', [[$field('name', 'Proteza testowa'), $field('side', 'Prawa'), $field('limbType', 'Noga'), $field('amputationLevel', 'Udo')]])
                        + ['sections' => [$section('components', []), $section('incidents', [])]],
                ]],
            ],
        ];
    }

    private function as(User $user): static
    {
        $this->forgetAuthenticatedUser();

        return $this->withToken($user->createToken('offline-card-test')->plainTextToken);
    }
}
