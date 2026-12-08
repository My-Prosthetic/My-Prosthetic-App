<?php

namespace App\Http\Requests;

use App\Enums\LimbType;
use App\Enums\ProsthesisSide;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

/**
 * Every rule that needs no database. Ownership and references are checked inside the Sync's transaction.
 */
class SyncRequest extends PatientRequest
{
    private const MOMENT = 'date_format:Y-m-d\TH:i:s.v\Z';

    private const DATE = 'date_format:Y-m-d';

    private const LISTS = ['prostheses'];

    /**
     * @return array<string, array<int, mixed>>
     */
    public function rules(): array
    {
        return [
            'cursor' => ['nullable', 'integer', 'min:0'],
            'changes' => ['present', 'array:'.implode(',', self::LISTS)],
            ...$this->records('prostheses', [
                'name' => ['required', 'string', 'max:255'],
                'side' => ['required', Rule::enum(ProsthesisSide::class)],
                'limb_type' => ['required', Rule::enum(LimbType::class)],
                'amputation_level' => ['required', 'string', 'max:64'],
                'description' => ['nullable', 'string', 'max:10000'],
                'start_date' => ['nullable', self::DATE],
                'replacement_date' => ['nullable', self::DATE],
            ]),
        ];
    }

    /**
     * @return array<int, callable(Validator): void>
     */
    public function after(): array
    {
        return [
            function (Validator $validator): void {
                $changes = $this->input('changes');

                if (! is_array($changes)) {
                    return;
                }

                $count = collect(self::LISTS)
                    ->sum(fn (string $key): int => is_array($changes[$key] ?? null) ? count($changes[$key]) : 0);

                if ($count > (int) config('sync.max_records')) {
                    $validator->errors()->add('changes', 'A Sync may carry at most '.config('sync.max_records').' records.');
                }
            },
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

    /**
     * Rules for one Collection list, with the fields every Synced Record carries.
     *
     * @param  array<string, array<int, mixed>>  $fields
     * @return array<string, array<int, mixed>>
     */
    private function records(string $collection, array $fields, bool $withCreatedAt = true): array
    {
        $rules = [
            "changes.{$collection}" => ['sometimes', 'list'],
            "changes.{$collection}.*" => ['array'],
            "changes.{$collection}.*.id" => ['required', 'uuid', 'distinct'],
            "changes.{$collection}.*.updated_at" => ['required', self::MOMENT],
            "changes.{$collection}.*.deleted_at" => ['nullable', self::MOMENT],
        ];

        if ($withCreatedAt) {
            $rules["changes.{$collection}.*.created_at"] = ['required', self::MOMENT];
        }

        foreach ($fields as $field => $fieldRules) {
            $rules["changes.{$collection}.*.{$field}"] = $fieldRules;
        }

        return $rules;
    }
}
