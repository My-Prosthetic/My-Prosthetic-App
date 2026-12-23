<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

/**
 * An optional, inclusive range of UTC calendar dates for filtering a list.
 */
class DateRangeRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /**
     * @return array<string, array<int, mixed>>
     */
    public function rules(): array
    {
        return [
            'from' => ['sometimes', 'bail', 'required', 'date_format:Y-m-d'],
            'to' => ['sometimes', 'bail', 'required', 'date_format:Y-m-d', 'after_or_equal:from'],
        ];
    }
}
