<?php

namespace App\Http\Controllers;

use App\Enums\UserRole;
use App\Http\Requests\SavePrivatePatientNoteRequest;
use App\Models\Condition;
use App\Models\Medication;
use App\Models\PrivatePatientNote;
use App\Models\Prosthesis;
use App\Models\User;
use App\Models\UserShare;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

class PatientCardController extends Controller
{
    public function show(Request $request, User $patient): JsonResponse
    {
        $grant = $this->grant($request, $patient);
        $permissions = $grant->permissions;
        $profile = $permissions->medicalHistory ? $patient->medicalProfile : null;
        $amputations = $patient->prostheses()->whereKey($permissions->prostheses)
            ->orderBy('name')->orderBy('id')
            ->get(['id', 'side', 'limb_type', 'amputation_level'])
            ->map(fn (Prosthesis $prosthesis) => [
                'id' => $prosthesis->id,
                'side' => $prosthesis->side->value,
                'limb_type' => $prosthesis->limb_type->value,
                'amputation_level' => $prosthesis->amputation_level,
            ]);

        return $this->response([
            'id' => $patient->id,
            'display_id' => '#MP-'.Str::upper($patient->id),
            'name' => $patient->name,
            'kind' => 'online',
            'email' => $permissions->medicalHistory ? $patient->email : null,
            'access_since' => $grant->created_at?->toISOString(),
            'amputations' => $amputations,
            'can_view_amputations' => $permissions->prostheses !== [],
            'can_view_medical_history' => $permissions->medicalHistory,
            'medical_profile' => $profile === null ? null : [
                'k_level' => $profile->k_level?->value,
                'conditions' => $profile->conditions()->oldest()->orderBy('id')->get()->map(fn (Condition $condition) => [
                    'id' => $condition->id,
                    'name' => $condition->name,
                ]),
                'medications' => $profile->medications()->oldest()->orderBy('id')->get()->map(fn (Medication $medication) => [
                    'id' => $medication->id,
                    'name' => $medication->name,
                    'usage' => $medication->usage,
                ]),
            ],
        ]);
    }

    public function privateNote(Request $request, User $patient): JsonResponse
    {
        $grant = $this->grant($request, $patient);
        $note = PrivatePatientNote::query()->where($this->noteOwner($grant))->first();

        return $this->response(['content' => $note?->content]);
    }

    public function savePrivateNote(SavePrivatePatientNoteRequest $request, User $patient): JsonResponse
    {
        $grant = $this->grant($request, $patient);
        $note = PrivatePatientNote::query()->updateOrCreate(
            $this->noteOwner($grant),
            ['content' => $request->validated('content') ?? ''],
        );

        return $this->response(['content' => $note->content]);
    }

    private function grant(Request $request, User $patient): UserShare
    {
        $specialist = $request->user();
        abort_unless($specialist instanceof User && $specialist->role === UserRole::PROSTHETIST, 403);
        $grant = $specialist->receivedShareFrom($patient);
        abort_if($grant === null, 403);

        return $grant;
    }

    /** @return array{patient_id: string, specialist_id: string} */
    private function noteOwner(UserShare $grant): array
    {
        return ['patient_id' => $grant->patient_id, 'specialist_id' => $grant->specialist_id];
    }

    private function response(array $data): JsonResponse
    {
        return response()->json(['data' => $data])->header('Cache-Control', 'private, no-store');
    }
}
