<?php

namespace App\Http\Controllers;

use App\Http\Requests\ListIncidentsRequest;
use App\Http\Resources\IncidentResource;
use App\Models\Incident;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Http\Response;

/**
 * A patient's incidents as the caller may see them. The route authorizes every
 * request; which incidents are visible is decided by Incident::visibleTo().
 */
class IncidentController extends Controller
{
    public function index(ListIncidentsRequest $request, User $patient): AnonymousResourceCollection
    {
        $incidents = Incident::query()
            ->visibleTo($this->actor($request), $patient)
            ->when($request->validated('from'), fn (Builder $query, string $date) => $query->occurredFrom($date))
            ->when($request->validated('to'), fn (Builder $query, string $date) => $query->occurredTo($date))
            ->when($request->validated('type'), fn (Builder $query, string $type) => $query->ofType($type))
            ->orderByDesc('occurred_at')
            ->orderByDesc('id')
            ->cursorPaginate(20)
            ->withQueryString();

        return IncidentResource::collection($incidents);
    }

    private function actor(Request $request): User
    {
        $user = $request->user();

        abort_unless($user instanceof User, Response::HTTP_UNAUTHORIZED);

        return $user;
    }
}
