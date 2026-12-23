<?php

namespace Tests\Feature;

use App\Enums\SocketView;
use App\Models\Incident;
use App\Models\Prosthesis;
use App\Models\User;
use App\Models\UserShare;
use App\ValueObjects\PainPoint;
use App\ValueObjects\SharePermissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class PatientIncidentApiTest extends TestCase
{
    use RefreshDatabase;

    private User $patient;

    private User $prosthetist;

    private Prosthesis $prosthesis;

    private string $url;

    protected function setUp(): void
    {
        parent::setUp();

        $this->patient = User::factory()->create();
        $this->prosthetist = User::factory()->prosthetist()->create();
        $this->prosthesis = Prosthesis::factory()->for($this->patient)->create();
        $this->url = "/api/patients/{$this->patient->id}/incidents";
    }

    public function test_the_patient_reads_all_their_incidents_newest_first(): void
    {
        $older = $this->incident('2026-10-01 08:00:00');
        $newer = $this->incident('2026-10-02 08:00:00');
        $this->incident('2026-10-03 08:00:00')->delete();
        Incident::factory()->create();
        Sanctum::actingAs($this->patient);

        $this->getJson($this->url)
            ->assertOk()
            ->assertJsonPath('data.*.id', [$newer->id, $older->id]);
    }

    public function test_an_incident_has_the_expected_fields(): void
    {
        $this->travelTo(Carbon::parse('2026-10-19 12:00:00'));
        $incident = Incident::factory()->for($this->prosthesis)->create([
            'type' => 'pain',
            'activity' => 'walking',
            'intensity' => 7,
            'description' => 'Sharp pain',
            'pain_point' => new PainPoint(0.25, 0.75, SocketView::cases()[0]),
            'occurred_at' => '2026-10-18 08:30:00',
        ]);
        Sanctum::actingAs($this->patient);

        $response = $this->getJson($this->url)->assertOk();

        $this->assertSame([
            'id' => $incident->id,
            'prosthesis_id' => $this->prosthesis->id,
            'component_id' => null,
            'type' => 'pain',
            'activity' => 'walking',
            'intensity' => 7,
            'description' => 'Sharp pain',
            'pain_point' => ['x' => 0.25, 'y' => 0.75, 'view' => SocketView::cases()[0]->value],
            'occurred_at' => '2026-10-18T08:30:00.000000Z',
            'created_at' => '2026-10-19T12:00:00.000000Z',
            'updated_at' => '2026-10-19T12:00:00.000000Z',
        ], $response->json('data.0'));
    }

    public function test_a_prosthetist_sees_only_the_selected_incidents(): void
    {
        $selected = $this->incident('2026-10-01 08:00:00');
        $this->incident('2026-10-02 08:00:00');
        $strangers = Incident::factory()->create();
        $this->share([$selected->id, $strangers->id]);
        Sanctum::actingAs($this->prosthetist);

        $this->getJson($this->url)->assertOk()->assertJsonPath('data.*.id', [$selected->id]);
    }

    public function test_incidents_of_a_deleted_prosthesis_are_hidden(): void
    {
        $incident = $this->incident('2026-10-01 08:00:00');
        $this->share([$incident->id]);
        $this->prosthesis->delete();
        Sanctum::actingAs($this->prosthetist);

        $this->getJson($this->url)->assertOk()->assertJsonPath('data', []);
    }

    public function test_other_sections_of_a_share_do_not_open_incidents(): void
    {
        $this->incident('2026-10-01 08:00:00');
        UserShare::query()->forceCreate([
            'patient_id' => $this->patient->id,
            'specialist_id' => $this->prosthetist->id,
            'permissions' => new SharePermissions(medicalHistory: true, prostheses: [$this->prosthesis->id]),
        ]);
        Sanctum::actingAs($this->prosthetist);

        $this->getJson($this->url)->assertForbidden();
    }

    public function test_revoking_a_share_refuses_the_next_read(): void
    {
        $share = $this->share([$this->incident('2026-10-01 08:00:00')->id]);
        Sanctum::actingAs($this->prosthetist);
        $this->getJson($this->url)->assertOk();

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

        $this->getJson('/api/patients/'.Str::uuid().'/incidents')->assertForbidden();
    }

    /**
     * @param  list<int>  $expected
     */
    #[DataProvider('dateRanges')]
    public function test_the_date_range_is_inclusive(string $query, array $expected): void
    {
        $incidents = [
            $this->incident('2026-10-01 23:59:59'),
            $this->incident('2026-10-02 00:00:00'),
            $this->incident('2026-10-03 23:59:59'),
            $this->incident('2026-10-04 00:00:00'),
        ];
        Sanctum::actingAs($this->patient);

        $this->getJson($this->url.$query)
            ->assertOk()
            ->assertJsonPath('data.*.id', array_map(fn (int $index): string => $incidents[$index]->id, $expected));
    }

    public static function dateRanges(): iterable
    {
        yield 'both ends' => ['?from=2026-10-02&to=2026-10-03', [2, 1]];
        yield 'from only' => ['?from=2026-10-02', [3, 2, 1]];
        yield 'to only' => ['?to=2026-10-03', [2, 1, 0]];
        yield 'a single day' => ['?from=2026-10-02&to=2026-10-02', [1]];
    }

    #[DataProvider('invalidFilters')]
    public function test_an_invalid_filter_is_rejected(string $query, string $field): void
    {
        Sanctum::actingAs($this->patient);

        $this->getJson($this->url.$query)->assertUnprocessable()->assertJsonValidationErrors($field);
    }

    public static function invalidFilters(): iterable
    {
        yield 'malformed from' => ['?from=01.10.2026', 'from'];
        yield 'impossible to' => ['?to=2026-02-30', 'to'];
        yield 'empty from' => ['?from=', 'from'];
        yield 'list instead of a date' => ['?from[]=2026-10-01', 'from'];
        yield 'empty type' => ['?type=', 'type'];
        yield 'list instead of a type' => ['?type[]=pain', 'type'];
        yield 'too long type' => ['?type='.str_repeat('a', 256), 'type'];
        yield 'to before from' => ['?from=2026-10-02&to=2026-10-01', 'to'];
    }

    public function test_the_type_filter_combines_with_the_date_range(): void
    {
        $this->incident('2026-10-01 08:00:00', 'pain');
        $match = $this->incident('2026-10-02 08:00:00', 'pain');
        $this->incident('2026-10-02 09:00:00', 'phantom_pain');
        Sanctum::actingAs($this->patient);

        $this->getJson($this->url.'?type=pain&from=2026-10-02')
            ->assertOk()
            ->assertJsonPath('data.*.id', [$match->id]);
        $this->getJson($this->url.'?type=unknown')->assertOk()->assertJsonPath('data', []);
    }

    public function test_the_type_filter_does_not_reveal_unselected_incidents(): void
    {
        $selected = $this->incident('2026-10-01 08:00:00', 'pain');
        $this->incident('2026-10-02 08:00:00', 'pain');
        $this->incident('2026-10-03 08:00:00', 'abrasion');
        $this->share([$selected->id]);
        Sanctum::actingAs($this->prosthetist);

        $this->getJson($this->url.'?type=pain')->assertOk()->assertJsonPath('data.*.id', [$selected->id]);
        $this->getJson($this->url.'?type=abrasion')->assertOk()->assertJsonPath('data', []);
    }

    public function test_the_type_filter_is_kept_across_pages(): void
    {
        Incident::factory()->for($this->prosthesis)->count(21)->create(['type' => 'pain']);
        Incident::factory()->for($this->prosthesis)->count(3)->create(['type' => 'abrasion']);
        Sanctum::actingAs($this->patient);

        $first = $this->getJson($this->url.'?type=pain')->assertOk()->assertJsonCount(20, 'data');
        $second = $this->getJson($first->json('links.next'))
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('links.next', null);

        $this->assertSame(['pain'], array_values(array_unique([
            ...$first->json('data.*.type'),
            ...$second->json('data.*.type'),
        ])));
    }

    public function test_the_list_is_paginated_and_keeps_the_filter(): void
    {
        Incident::factory()->for($this->prosthesis)->count(21)->create(['occurred_at' => '2026-10-02 08:00:00']);
        $this->incident('2026-10-01 08:00:00');
        Sanctum::actingAs($this->patient);

        $first = $this->getJson($this->url.'?from=2026-10-02')->assertOk()->assertJsonCount(20, 'data');
        $second = $this->getJson($first->json('links.next'))
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('links.next', null);

        $this->assertNotContains($second->json('data.0.id'), $first->json('data.*.id'));
    }

    private function incident(string $occurredAt, string $type = 'pain'): Incident
    {
        return Incident::factory()->for($this->prosthesis)->create(['occurred_at' => $occurredAt, 'type' => $type]);
    }

    /**
     * Stored directly because the sharing API does not accept incidents yet.
     *
     * @param  list<string>  $incidents
     */
    private function share(array $incidents): UserShare
    {
        return UserShare::query()->forceCreate([
            'patient_id' => $this->patient->id,
            'specialist_id' => $this->prosthetist->id,
            'permissions' => new SharePermissions(incidents: $incidents),
        ]);
    }
}
