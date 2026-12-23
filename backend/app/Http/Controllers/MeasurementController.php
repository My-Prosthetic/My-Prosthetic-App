<?php

namespace App\Http\Controllers;

use App\Http\Requests\DateRangeRequest;
use App\Http\Resources\MeasurementResource;
use App\Models\Measurement;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Http\Response;

/**
 * A patient's measurements as the caller may see them. The route authorizes every
 * request; which measurements are visible is decided by Measurement::visibleTo().
 */
class MeasurementController extends Controller
{
    public function index(DateRangeRequest $request, User $patient): AnonymousResourceCollection
    {
        $measurements = Measurement::query()
            ->visibleTo($this->actor($request), $patient)
            ->when($request->validated('from'), fn (Builder $query, string $date) => $query->measuredFrom($date))
            ->when($request->validated('to'), fn (Builder $query, string $date) => $query->measuredTo($date))
            ->with('levels')
            ->orderByDesc('measured_at')
            ->orderByDesc('id')
            ->cursorPaginate(20)
            ->withQueryString();

        return MeasurementResource::collection($measurements);
    }

    private function actor(Request $request): User
    {
        $user = $request->user();

        abort_unless($user instanceof User, Response::HTTP_UNAUTHORIZED);

        return $user;
    }
}
