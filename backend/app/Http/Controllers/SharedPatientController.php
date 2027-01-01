<?php

namespace App\Http\Controllers;

use App\Http\Requests\ReadPatientIncidentsRequest;
use App\Http\Requests\SharedPatientsRequest;
use App\Models\User;
use App\Models\UserShare;
use App\Services\SharedIncidentLog;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Response;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;

class SharedPatientController extends Controller
{
    public function __construct(private readonly SharedIncidentLog $incidentLog) {}

    public function index(SharedPatientsRequest $request): JsonResponse
    {
        $query = $request->specialist()->sharedPatients()->where('role', 'patient');
        $all = (clone $query)->count();
        $unreadPatients = $this->incidentLog->unread($request->specialist())->select('user_shares.patient_id');
        $attention = (clone $query)->whereIn('users.id', $unreadPatients)->count();
        if ($request->string('filter')->toString() === 'attention') {
            $query->whereIn('users.id', $unreadPatients);
        }
        $phrase = trim(User::searchNameFrom($request->string('q')->toString()));

        if ($phrase !== '') {
            $id = trim(preg_replace('/^(?:id:\s*(?:#?mp-)?|#?mp-)/', '', $phrase, 1, $hasPrefix) ?? '');
            $searchById = preg_match('/\A[0-9a-f-]*[0-9a-f][0-9a-f-]*\z/', $id) === 1
                && ($hasPrefix > 0 || strlen($id) >= 6);

            $query->where(function (Builder $match) use ($phrase, $id, $searchById): void {
                $match->where(function (Builder $names) use ($phrase): void {
                    foreach (preg_split('/\s+/u', $phrase, -1, PREG_SPLIT_NO_EMPTY) as $word) {
                        $names->whereRaw("users.search_name LIKE ? ESCAPE '!'", [$this->like($word)]);
                    }
                });
                if ($searchById) {
                    $match->orWhereRaw("LOWER(CAST(users.id AS TEXT)) LIKE ? ESCAPE '!'", [$this->like($id)]);
                }
            });
        }

        $total = (clone $query)->count();
        $page = min($request->integer('page', 1), max(1, (int) ceil($total / 5)));
        $patients = $query->orderBy('users.name')->orderBy('users.id')->paginate(5, ['users.*'], 'page', $page);

        return response()->json([
            'data' => $patients->getCollection()->map(fn (User $patient): array => $this->summary($patient, $request->specialist())),
            'meta' => [
                'current_page' => $patients->currentPage(),
                'last_page' => $patients->lastPage(),
                'per_page' => 5,
                'from' => $patients->firstItem(),
                'to' => $patients->lastItem(),
                'total' => $patients->total(),
            ],
            'counts' => ['all' => $all, 'attention' => $attention],
            'attention_available' => true,
        ]);
    }

    public function destroy(SharedPatientsRequest $request, string $patient): Response
    {
        $share = $request->specialist()->receivedShares()->where('patient_id', Str::lower($patient))->first();
        abort_if($share === null, Response::HTTP_NOT_FOUND);
        $share->delete();

        return response()->noContent();
    }

    public function readIncidents(ReadPatientIncidentsRequest $request, string $patient): Response
    {
        $this->incidentLog->markRead($request->specialist(), Str::lower($patient), $request->incidentIds());

        return response()->noContent();
    }

    private function summary(User $patient, User $specialist): array
    {
        /** @var UserShare $share */
        $share = $patient->getRelation('share');
        $permissions = $share->permissions;
        $unread = $this->incidentLog->snapshot($specialist, $share);
        $prostheses = $patient->prostheses()->whereKey($permissions->prostheses)->orderBy('name')->orderBy('id')->get();
        $dates = collect([
            $share->updated_at,
            $patient->prostheses()->withTrashed()->whereKey($permissions->prostheses)->max('updated_at'),
            $patient->incidents()->withTrashed()
                ->when(! $permissions->incidentLog, fn (Builder $incidents) => $incidents->whereIn('incidents.id', $permissions->incidents))
                ->max('incidents.updated_at'),
        ]);
        foreach ($prostheses as $prosthesis) {
            $dates->push($prosthesis->components()->withTrashed()->max('updated_at'));
        }
        if ($permissions->medicalHistory && ($profile = $patient->medicalProfile)) {
            $dates->push($profile->updated_at, $profile->conditions()->withTrashed()->max('updated_at'), $profile->medications()->withTrashed()->max('updated_at'));
        }

        return [
            'id' => $patient->id,
            'display_id' => '#MP-'.Str::upper($patient->id),
            'name' => $patient->name,
            'last_updated_at' => $dates->filter()->map(fn ($date) => Carbon::parse($date))->sort()->last()?->toISOString(),
            'prostheses' => $prostheses->map(fn ($prosthesis): array => [
                'id' => $prosthesis->id,
                'name' => $prosthesis->name,
                'side' => $prosthesis->side->value,
                'limb_type' => $prosthesis->limb_type->value,
                'amputation_level' => $prosthesis->amputation_level,
            ]),
            'has_new_incident' => $unread !== [],
            'can_read_incidents' => $permissions->incidentLog || $permissions->incidents !== [],
            'unread_incident_ids' => $unread,
        ];
    }

    private function like(string $value): string
    {
        return '%'.strtr($value, ['!' => '!!', '%' => '!%', '_' => '!_']).'%';
    }
}
