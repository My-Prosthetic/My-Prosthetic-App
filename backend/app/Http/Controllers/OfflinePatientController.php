<?php

namespace App\Http\Controllers;

use App\Enums\SpecialistNoteType;
use App\Enums\UserRole;
use App\Http\Requests\ImportOfflinePatientRequest;
use App\Http\Requests\ListSpecialistNotesRequest;
use App\Http\Requests\SavePrivatePatientNoteRequest;
use App\Http\Requests\SharedPatientsRequest;
use App\Http\Requests\StoreSpecialistNoteRequest;
use App\Http\Resources\OfflineRecommendationResource;
use App\Models\OfflinePatient;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class OfflinePatientController extends Controller
{
    public function store(ImportOfflinePatientRequest $request): JsonResponse
    {
        $report = $request->report();
        $name = $report->name() ?: 'Pacjent offline';

        try {
            $patient = OfflinePatient::query()->firstOrCreate([
                'specialist_id' => $request->specialist()->id,
                'report_digest' => $report->digest(),
            ], [
                'name' => $name,
                'search_name' => User::searchNameFrom($name),
                'report' => $report->document,
            ]);
        } catch (QueryException) {
            abort(Response::HTTP_INTERNAL_SERVER_ERROR, 'Could not save the patient report.');
        }

        abort_if($patient->archived_at !== null, Response::HTTP_CONFLICT, 'The same report is already archived.');

        return $this->response([
            'id' => $patient->id,
            'kind' => 'offline',
            'created' => $patient->wasRecentlyCreated,
        ], $patient->wasRecentlyCreated ? Response::HTTP_CREATED : Response::HTTP_OK);
    }

    public function show(SharedPatientsRequest $request, string $patient): JsonResponse
    {
        $record = $this->owned($request, $patient);
        $report = $record->export();
        $prostheses = $report->prostheses();

        return $this->response([
            'id' => $record->id,
            'display_id' => $record->displayId(),
            'kind' => 'offline',
            'name' => $record->name,
            'access_since' => $record->created_at?->toISOString(),
            'amputations' => $prostheses,
            'can_view_amputations' => true,
            'can_view_medical_history' => true,
            'medical_profile' => $report->medicalProfile(),
            'report' => $report->document,
        ]);
    }

    public function privateNote(SharedPatientsRequest $request, string $patient): JsonResponse
    {
        return $this->response(['content' => $this->owned($request, $patient)->private_note]);
    }

    public function savePrivateNote(SavePrivatePatientNoteRequest $request, string $patient): JsonResponse
    {
        return DB::transaction(function () use ($request, $patient): JsonResponse {
            $record = $this->owned($request, $patient, lock: true);
            $record->private_note = $request->validated('content') ?? '';
            $record->save();

            return $this->response(['content' => $record->private_note]);
        });
    }

    public function recommendations(ListSpecialistNotesRequest $request, string $patient): JsonResponse
    {
        $entries = $this->owned($request, $patient)->recommendations()
            ->when(
                $request->validated('type') === SpecialistNoteType::TECHNICAL_NOTE->value,
                fn (Builder $query) => $query->whereKey([]),
            )
            ->with('author')
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->cursorPaginate($request->integer('per_page', 20))
            ->withQueryString();

        return OfflineRecommendationResource::collection($entries)->response()
            ->header('Cache-Control', 'private, no-store');
    }

    public function saveRecommendation(StoreSpecialistNoteRequest $request, string $patient): JsonResponse
    {
        return DB::transaction(function () use ($request, $patient): JsonResponse {
            $record = $this->owned($request, $patient, lock: true);
            if ($request->validated('type') !== SpecialistNoteType::RECOMMENDATION->value) {
                throw ValidationException::withMessages(['type' => 'Only recommendations can be saved here.']);
            }
            $entry = $record->recommendations()->make(['content' => $request->validated('content')]);
            $entry->author()->associate($request->user());
            $entry->save();

            return OfflineRecommendationResource::make($entry)->response()
                ->setStatusCode(Response::HTTP_CREATED)
                ->header('Cache-Control', 'private, no-store');
        });
    }

    public function archive(SharedPatientsRequest $request, string $patient): Response
    {
        DB::transaction(function () use ($request, $patient): void {
            $record = $this->owned($request, $patient, lock: true);
            $record->archived_at = now();
            $record->save();
        });

        return response()->noContent();
    }

    private function owned(Request $request, string $id, bool $lock = false): OfflinePatient
    {
        $specialist = $request->user();
        abort_unless($specialist instanceof User && $specialist->role === UserRole::PROSTHETIST, Response::HTTP_FORBIDDEN);
        $query = OfflinePatient::query()->activeFor($specialist)->whereKey($id);
        $record = $lock ? $query->lockForUpdate()->first() : $query->first();
        abort_if($record === null, Response::HTTP_FORBIDDEN);

        return $record;
    }

    private function response(array $data, int $status = Response::HTTP_OK): JsonResponse
    {
        return response()->json(['data' => $data], $status)->header('Cache-Control', 'private, no-store');
    }
}
