<?php

namespace Tests\Feature;

use App\Models\Measurement;
use App\Models\MeasurementLevel;
use App\Models\User;
use App\Models\UserShare;
use App\ValueObjects\SharePermissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class PatientMeasurementApiTest extends TestCase
{
    use RefreshDatabase;

    private User $patient;

    private User $prosthetist;

    private string $url;

    protected function setUp(): void
    {
        parent::setUp();

        $this->patient = User::factory()->create();
        $this->prosthetist = User::factory()->prosthetist()->create();
        $this->url = "/api/patients/{$this->patient->id}/measurements";
    }

    public function test_the_patient_and_a_granted_prosthetist_read_the_measurements_newest_first(): void
    {
        $older = $this->measurement('2026-10-01 08:00:00');
        $newer = $this->measurement('2026-10-02 08:00:00');
        $this->measurement('2026-10-03 08:00:00')->delete();
        Measurement::factory()->create();
        $this->share();

        foreach ([$this->patient, $this->prosthetist] as $actor) {
            Sanctum::actingAs($actor);
            $this->getJson($this->url)
                ->assertOk()
                ->assertJsonPath('data.*.id', [$newer->id, $older->id]);
        }
    }

    public function test_a_measurement_has_the_expected_fields_with_ordered_levels(): void
    {
        $this->travelTo(Carbon::parse('2026-10-19 12:00:00'));
        $measurement = Measurement::factory()->for($this->patient)->create([
            'side' => 'left',
            'limb_type' => 'lower',
            'measured_at' => '2026-10-18 08:30:00',
        ]);
        foreach ([[2, 10, 32.5], [1, 15, 35.25]] as [$level, $distance, $circumference]) {
            MeasurementLevel::factory()->for($measurement)->create([
                'level' => $level,
                'distance_cm' => $distance,
                'circumference_cm' => $circumference,
            ]);
        }
        Sanctum::actingAs($this->patient);

        $response = $this->getJson($this->url)->assertOk();

        $this->assertSame([
            'id' => $measurement->id,
            'side' => 'left',
            'limb_type' => 'lower',
            'measured_at' => '2026-10-18T08:30:00.000000Z',
            'levels' => [
                ['level' => 1, 'distance_cm' => 15, 'circumference_cm' => 35.25],
                ['level' => 2, 'distance_cm' => 10, 'circumference_cm' => 32.5],
            ],
            'created_at' => '2026-10-19T12:00:00.000000Z',
            'updated_at' => '2026-10-19T12:00:00.000000Z',
        ], $response->json('data.0'));
    }

    public function test_a_share_without_medical_history_is_refused(): void
    {
        $this->share(medicalHistory: false);
        Sanctum::actingAs($this->prosthetist);

        $this->getJson($this->url)->assertForbidden();
    }

    public function test_revoking_a_share_refuses_the_next_read(): void
    {
        $share = $this->share();
        Sanctum::actingAs($this->prosthetist);
        $this->getJson($this->url)->assertOk()->assertJsonPath('data', []);

        $share->delete();

        $this->getJson($this->url)->assertForbidden();
    }

    public function test_callers_without_a_share_are_refused(): void
    {
        $this->getJson($this->url)->assertUnauthorized();

        foreach ([$this->prosthetist, User::factory()->create(), User::factory()->admin()->create()] as $actor) {
            Sanctum::actingAs($actor);
            $this->getJson($this->url)->assertForbidden();
        }

        $this->getJson('/api/patients/'.Str::uuid().'/measurements')->assertForbidden();
    }

    public function test_the_date_range_is_inclusive(): void
    {
        $this->measurement('2026-10-01 23:59:59');
        $start = $this->measurement('2026-10-02 00:00:00');
        $end = $this->measurement('2026-10-03 23:59:59');
        $this->measurement('2026-10-04 00:00:00');
        Sanctum::actingAs($this->patient);

        $this->getJson($this->url.'?from=2026-10-02&to=2026-10-03')
            ->assertOk()
            ->assertJsonPath('data.*.id', [$end->id, $start->id]);
    }

    public function test_an_invalid_date_range_is_rejected(): void
    {
        Sanctum::actingAs($this->patient);

        $this->getJson($this->url.'?from=2026-10-02&to=2026-10-01')
            ->assertUnprocessable()
            ->assertJsonValidationErrors('to');
    }

    public function test_the_list_is_paginated(): void
    {
        Measurement::factory()->for($this->patient)->count(21)->create(['measured_at' => '2026-10-02 08:00:00']);
        Sanctum::actingAs($this->patient);

        $first = $this->getJson($this->url)->assertOk()->assertJsonCount(20, 'data');
        $second = $this->getJson($first->json('links.next'))->assertOk()->assertJsonCount(1, 'data');

        $this->assertNotContains($second->json('data.0.id'), $first->json('data.*.id'));
    }

    private function measurement(string $measuredAt): Measurement
    {
        return Measurement::factory()->for($this->patient)->create(['measured_at' => $measuredAt]);
    }

    private function share(bool $medicalHistory = true): UserShare
    {
        return UserShare::query()->forceCreate([
            'patient_id' => $this->patient->id,
            'specialist_id' => $this->prosthetist->id,
            'permissions' => new SharePermissions(medicalHistory: $medicalHistory),
        ]);
    }
}
