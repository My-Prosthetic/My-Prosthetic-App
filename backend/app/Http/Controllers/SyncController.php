<?php

namespace App\Http\Controllers;

use App\Http\Requests\SyncRequest;
use App\Sync\SyncService;
use Illuminate\Http\JsonResponse;

class SyncController extends Controller
{
    public function __invoke(SyncRequest $request, SyncService $sync): JsonResponse
    {
        return response()->json([
            'data' => $sync->sync($request->patient(), $request->cursor(), $request->changes()),
        ]);
    }
}
