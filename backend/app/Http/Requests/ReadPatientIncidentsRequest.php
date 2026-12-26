<?php

namespace App\Http\Requests;

use Illuminate\Support\Str;

class ReadPatientIncidentsRequest extends SharedPatientsRequest
{
    /** @return array<string, array<int, mixed>> */
    public function rules(): array
    {
        return [
            'incident_ids' => ['present', 'list'],
            'incident_ids.*' => ['required', 'uuid', 'distinct'],
        ];
    }

    protected function prepareForValidation(): void
    {
        $ids = $this->input('incident_ids');
        if (is_array($ids)) {
            $this->merge(['incident_ids' => array_map(fn ($id) => is_string($id) ? Str::lower($id) : $id, $ids)]);
        }
    }

    /** @return list<string> */
    public function incidentIds(): array
    {
        return $this->validated('incident_ids');
    }
}
