<?php

namespace App\Http\Requests;

use App\ValueObjects\PatientExport;
use Illuminate\Http\UploadedFile;
use Illuminate\Validation\ValidationException;
use InvalidArgumentException;

class ImportOfflinePatientRequest extends SharedPatientsRequest
{
    public function rules(): array
    {
        return [
            'file' => ['required', 'file', 'max:5120'],
            'offline_confirmed' => ['accepted'],
        ];
    }

    public function report(): PatientExport
    {
        $file = $this->file('file');
        try {
            if ($file instanceof UploadedFile && ($contents = $file->get()) !== false) {
                return PatientExport::fromJson($contents);
            }
        } catch (InvalidArgumentException) {
            // Validation errors must not include input from a medical report.
        }

        throw ValidationException::withMessages(['file' => 'Expected a complete My Prosthetic App JSON report (version 1).']);
    }
}
