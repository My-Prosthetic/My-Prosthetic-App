<?php

namespace App\Http\Controllers;

use App\Http\Requests\ReadPatientIncidentsRequest;
use App\Http\Requests\SharedPatientsRequest;
use App\Models\OfflinePatient;
use App\Models\User;
use App\Models\UserShare;
use App\Services\SharedIncidentLog;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Response;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class SharedPatientController extends Controller
{
    public function __construct(private readonly SharedIncidentLog $incidentLog) {}

    public function index(SharedPatientsRequest $request): JsonResponse
    {
        $specialist = $request->specialist();
        $online = $specialist->sharedPatients()->where('users.role', 'patient');
        $offline = OfflinePatient::query()->activeFor($specialist);
        $all = (clone $online)->count() + (clone $offline)->count();
        $unreadPatients = $this->incidentLog->unread($specialist)->select('user_shares.patient_id');
        $requiringAttention = (clone $online)->whereIn('users.id', $unreadPatients);
        $attention = (clone $requiringAttention)->count();
        $attentionOnly = $request->string('filter')->toString() === 'attention';

        $candidates = ($attentionOnly ? $requiringAttention : clone $online)->getQuery()->toBase()
            ->select(['users.id', 'users.name', 'users.search_name'])->selectRaw("'online' AS kind");
        if (! $attentionOnly) {
            $candidates->unionAll((clone $offline)->toBase()
                ->select(['id', 'name', 'search_name'])->selectRaw("'offline' AS kind"));
        }

        $query = DB::query()->fromSub($candidates, 'patients');
        $phrase = trim(User::searchNameFrom($request->string('q')->toString()));

        if ($phrase !== '') {
            $query->where(function (QueryBuilder $match) use ($phrase): void {
                $match->where(function (QueryBuilder $names) use ($phrase): void {
                    foreach (preg_split('/\s+/u', $phrase, -1, PREG_SPLIT_NO_EMPTY) as $word) {
                        $names->whereRaw("search_name LIKE ? ESCAPE '!'", [$this->like($word)]);
                    }
                })->orWhereRaw("LOWER(CAST(id AS TEXT)) LIKE ? ESCAPE '!'", [
                    $this->like(preg_replace('/^(id:\s*)?#?(mp-)?/i', '', $phrase)),
                ]);
            });
        }

        $total = (clone $query)->count();
        $page = min($request->integer('page', 1), max(1, (int) ceil($total / 5)));
        $patients = $query->orderBy('name')->orderBy('id')->orderBy('kind')->paginate(5, ['id', 'kind'], 'page', $page, $total);
        $rows = $patients->getCollection();
        $onlineIds = $rows->where('kind', 'online')->pluck('id');
        $offlineIds = $rows->where('kind', 'offline')->pluck('id');
        $onlineRecords = $online->whereIn('users.id', $onlineIds)->get()->keyBy('id');
        $offlineRecords = $offline->whereKey($offlineIds->all())
            ->get(['id', 'name', 'report', 'updated_at'])->keyBy('id');
        $summaries = $rows->map(function ($row) use ($onlineRecords, $offlineRecords, $specialist): ?array {
            if ($row->kind === 'online') {
                $patient = $onlineRecords->get($row->id);

                return $patient === null ? null : $this->summary($patient, $specialist);
            }
            $patient = $offlineRecords->get($row->id);

            return $patient === null ? null : $this->offlineSummary($patient);
        })->filter()->values();

        return response()->json([
            'data' => $summaries,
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
        ])->header('Cache-Control', 'private, no-store');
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
            'kind' => 'online',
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

    private function offlineSummary(OfflinePatient $patient): array
    {
        return [
            'id' => $patient->id,
            'kind' => 'offline',
            'display_id' => $patient->displayId(),
            'name' => $patient->name,
            'last_updated_at' => $patient->updated_at?->toISOString(),
            'prostheses' => $patient->export()->prostheses(),
            'has_new_incident' => null,
            'can_read_incidents' => false,
            'unread_incident_ids' => [],
        ];
    }

    private function like(string $value): string
    {
        return '%'.strtr($value, ['!' => '!!', '%' => '!%', '_' => '!_']).'%';
    }
}
