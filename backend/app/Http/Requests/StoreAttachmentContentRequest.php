<?php

namespace App\Http\Requests;

class StoreAttachmentContentRequest extends PatientRequest
{
    /**
     * @return array<string, array<int, mixed>>
     */
    public function rules(): array
    {
        return [
            'file' => ['required', 'file', 'max:'.(int) config('attachments.max_size_mb') * 1024],
        ];
    }
}
