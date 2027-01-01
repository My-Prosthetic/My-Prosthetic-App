<?php

namespace App\Http\Requests;

use Illuminate\Support\Str;

class ReadPatientIncidentsRequest extends SharedPatientsRequest
{
    private const MAX_INCIDENT_IDS = 1000;

    /** @return array<string, array<int, mixed>> */
    public function rules(): array
    {
        $rules = ['incident_ids' => ['bail', 'present', 'list', 'max:'.self::MAX_INCIDENT_IDS]];

        if ($this->boundedIncidentIds() !== null) {
            $rules['incident_ids.*'] = ['required', 'uuid', 'distinct'];
        }

        return $rules;
    }

    protected function prepareForValidation(): void
    {
        $ids = $this->boundedIncidentIds();
        if ($ids !== null) {
            $this->merge(['incident_ids' => array_map(fn ($id) => is_string($id) ? Str::lower($id) : $id, $ids)]);
        }
    }

    /** @return array<array-key, mixed>|null */
    private function boundedIncidentIds(): ?array
    {
        $ids = $this->input('incident_ids');

        return is_array($ids) && count($ids) <= self::MAX_INCIDENT_IDS ? $ids : null;
    }

    /** @return list<string> */
    public function incidentIds(): array
    {
        return $this->validated('incident_ids');
    }
}
