<?php

namespace Tests\Feature;

use App\Models\Incident;
use App\Models\Measurement;
use App\Models\Prosthesis;
use App\Models\User;
use App\Models\UserShare;
use App\ValueObjects\SharePermissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * The query scopes behind the patient record lists, tested without the HTTP layer.
 */
class PatientRecordScopesTest extends TestCase
{
    use RefreshDatabase;

    private const MOMENTS = ['2026-10-01 23:59:59', '2026-10-02 00:00:00', '2026-10-02 23:59:59', '2026-10-03 00:00:00'];

    public function test_incident_date_scopes_include_the_whole_day(): void
    {
        $prosthesis = Prosthesis::factory()->create();
        $ids = array_map(
            fn (string $moment): string => Incident::factory()->for($prosthesis)->create(['occurred_at' => $moment])->id,
            self::MOMENTS,
        );

        $this->assertEqualsCanonicalizing(array_slice($ids, 1), Incident::query()->occurredFrom('2026-10-02')->pluck('id')->all());
        $this->assertEqualsCanonicalizing(array_slice($ids, 0, 3), Incident::query()->occurredTo('2026-10-02')->pluck('id')->all());
    }

    public function test_measurement_date_scopes_include_the_whole_day(): void
    {
        $patient = User::factory()->create();
        $ids = array_map(
            fn (string $moment): string => Measurement::factory()->for($patient)->create(['measured_at' => $moment])->id,
            self::MOMENTS,
        );

        $this->assertEqualsCanonicalizing(array_slice($ids, 1), Measurement::query()->measuredFrom('2026-10-02')->pluck('id')->all());
        $this->assertEqualsCanonicalizing(array_slice($ids, 0, 3), Measurement::query()->measuredTo('2026-10-02')->pluck('id')->all());
    }

    public function test_incident_type_scope_matches_the_exact_type_within_the_query(): void
    {
        $prosthesis = Prosthesis::factory()->create();
        $match = Incident::factory()->for($prosthesis)->create(['type' => 'pain']);
        Incident::factory()->for($prosthesis)->create(['type' => 'phantom_pain']);
        Incident::factory()->create(['type' => 'pain']);

        $query = Incident::query()->where('prosthesis_id', $prosthesis->id);

        $this->assertSame([$match->id], $query->clone()->ofType('pain')->pluck('id')->all());
        $this->assertSame([], $query->clone()->ofType('Pain')->pluck('id')->all());
    }

    public function test_visibility_scopes_follow_the_grant(): void
    {
        $patient = User::factory()->create();
        $prosthetist = User::factory()->prosthetist()->create();
        $prosthesis = Prosthesis::factory()->for($patient)->create();
        [$selected, $unselected] = Incident::factory()->for($prosthesis)->count(2)->create()->all();
        $strangersIncident = Incident::factory()->create();
        $measurement = Measurement::factory()->for($patient)->create();
        Measurement::factory()->create();

        $this->assertEqualsCanonicalizing([$selected->id, $unselected->id], Incident::query()->visibleTo($patient, $patient)->pluck('id')->all());
        $this->assertSame([$measurement->id], Measurement::query()->visibleTo($patient, $patient)->pluck('id')->all());
        $this->assertSame([], Incident::query()->visibleTo($prosthetist, $patient)->pluck('id')->all());
        $this->assertSame([], Measurement::query()->visibleTo($prosthetist, $patient)->pluck('id')->all());

        UserShare::query()->forceCreate([
            'patient_id' => $patient->id,
            'specialist_id' => $prosthetist->id,
            'permissions' => new SharePermissions(medicalHistory: true, incidents: [$selected->id, $strangersIncident->id]),
        ]);

        $this->assertSame([$selected->id], Incident::query()->visibleTo($prosthetist, $patient)->pluck('id')->all());
        $this->assertSame([$measurement->id], Measurement::query()->visibleTo($prosthetist, $patient)->pluck('id')->all());
    }
}
