<?php

namespace App\Http\Requests;

class SyncRequest extends PatientRequest
{
    /**
     * @return array<string, array<int, mixed>>
     */
    public function rules(): array
    {
        return [
            'cursor' => ['nullable', 'integer', 'min:0'],
            'changes' => ['present', 'array:prostheses'],
        ];
    }

    public function cursor(): ?int
    {
        $cursor = $this->validated('cursor');

        return $cursor === null ? null : (int) $cursor;
    }

    /**
     * @return array<string, mixed>
     */
    public function changes(): array
    {
        return $this->validated('changes');
    }
}
