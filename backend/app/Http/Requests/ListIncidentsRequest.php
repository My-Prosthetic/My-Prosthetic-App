<?php

namespace App\Http\Requests;

/**
 * Filters for a list of incidents. The type is free text, as in the Sync, so an
 * unknown one matches nothing instead of being rejected.
 */
class ListIncidentsRequest extends DateRangeRequest
{
    /**
     * @return array<string, array<int, mixed>>
     */
    public function rules(): array
    {
        return [
            ...parent::rules(),
            'type' => ['sometimes', 'bail', 'required', 'string', 'max:255'],
        ];
    }
}
