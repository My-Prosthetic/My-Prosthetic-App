<?php

namespace App\Services;

use App\Models\User;
use App\Models\UserShare;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

class SharedIncidentLog
{
    public function visible(User $specialist): Builder
    {
        return DB::table('incidents')
            ->join('prostheses', 'prostheses.id', '=', 'incidents.prosthesis_id')
            ->join('user_shares', 'user_shares.patient_id', '=', 'prostheses.user_id')
            ->where('user_shares.specialist_id', $specialist->id)
            ->whereNull('incidents.deleted_at')
            ->whereNull('prostheses.deleted_at')
            ->where(function (Builder $permissions): void {
                $permissions->where('user_shares.permissions->incident_log', true)
                    ->orWhereJsonContains('user_shares.permissions->incidents', DB::raw('to_jsonb(CAST(incidents.id AS text))'));
            });
    }

    public function unread(User $specialist): Builder
    {
        return $this->visible($specialist)->whereNotExists(function (Builder $read): void {
            $read->selectRaw('1')->from('shared_incident_reads')
                ->whereColumn('shared_incident_reads.user_share_id', 'user_shares.id')
                ->whereColumn('shared_incident_reads.incident_id', 'incidents.id');
        });
    }

    /** @return list<string> */
    public function snapshot(User $specialist, UserShare $share): array
    {
        return $this->unread($specialist)->where('user_shares.id', $share->id)
            ->orderBy('incidents.id')->pluck('incidents.id')->all();
    }

    /** @param list<string> $incidentIds */
    public function markRead(User $specialist, string $patientId, array $incidentIds): void
    {
        DB::transaction(function () use ($specialist, $patientId, $incidentIds): void {
            $share = $specialist->receivedShares()->where('patient_id', $patientId)->lockForUpdate()->first();
            abort_unless($share && ($share->permissions->incidentLog || $share->permissions->incidents !== []), 403);

            $visible = $this->visible($specialist)->where('user_shares.id', $share->id)
                ->whereIn('incidents.id', $incidentIds)->pluck('incidents.id')->all();
            if (array_diff($incidentIds, $visible) !== []) {
                abort(403);
            }

            $readAt = now();
            foreach (array_chunk($visible, 500) as $chunk) {
                DB::table('shared_incident_reads')->insertOrIgnore(array_map(fn (string $id): array => [
                    'user_share_id' => $share->id,
                    'incident_id' => $id,
                    'read_at' => $readAt,
                ], $chunk));
            }
        });
    }
}
