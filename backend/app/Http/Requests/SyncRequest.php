<?php

namespace App\Http\Requests;

use App\Enums\AttachmentCategory;
use App\Enums\AttachmentKind;
use App\Enums\ComponentType;
use App\Enums\KLevel;
use App\Enums\LimbType;
use App\Enums\ProsthesisSide;
use App\Enums\SocketView;
use App\Sync\Collections\SyncCollection;
use Closure;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

/**
 * Every rule that needs no database. Ownership and references are checked inside the Sync's transaction.
 */
class SyncRequest extends PatientRequest
{
    private const MOMENT = 'date_format:'.SyncCollection::MOMENT_FORMAT;

    private const DATE = 'date_format:Y-m-d';

    private const LISTS = ['prostheses', 'components', 'incidents', 'attachments', 'conditions', 'medications', 'measurements'];

    private const PROFILE_PRESENT = 'required_unless:changes.medical_profile,null';

    /**
     * @return array<string, array<int, mixed>>
     */
    public function rules(): array
    {
        return [
            'cursor' => ['nullable', 'integer', 'min:0'],
            'changes' => ['present', 'array:medical_profile,'.implode(',', self::LISTS)],
            ...$this->records('prostheses', [
                'name' => ['required', 'string', 'max:255'],
                'side' => ['required', Rule::enum(ProsthesisSide::class)],
                'limb_type' => ['required', Rule::enum(LimbType::class)],
                'amputation_level' => ['required', 'string', 'max:64'],
                'description' => ['nullable', 'string', 'max:10000'],
                'image_ref' => [
                    'nullable',
                    'string',
                    'max:255',
                    'regex:/^(icon:[a-z0-9_-]+|attachment:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})$/',
                ],
                'start_date' => ['nullable', self::DATE],
                'replacement_date' => ['nullable', self::DATE],
            ]),
            ...$this->records('components', [
                'prosthesis_id' => ['required', 'uuid'],
                'type' => ['required', Rule::enum(ComponentType::class)],
                'name' => ['nullable', 'string', 'max:255'],
                'manufacturer' => ['required', 'string', 'max:255'],
                'model' => ['required', 'string', 'max:255'],
                'serial_number' => ['nullable', 'string', 'max:255'],
                'is_test_socket' => ['nullable', 'boolean', 'prohibited_unless:changes.components.*.type,socket'],
                'is_historical' => ['required', 'boolean'],
                'installed_at' => ['required', self::MOMENT],
                'replacement_at' => ['nullable', self::MOMENT],
                'warranty_until' => ['nullable', self::MOMENT],
                'description' => ['nullable', 'string', 'max:10000'],
                'remind_exchange_email' => ['nullable', 'boolean'],
                'remind_exchange_app' => ['nullable', 'boolean'],
                'remind_exchange_push' => ['nullable', 'boolean'],
                'remind_warranty_email' => ['nullable', 'boolean'],
                'remind_warranty_app' => ['nullable', 'boolean'],
                'remind_warranty_push' => ['nullable', 'boolean'],
            ]),
            ...$this->records('incidents', [
                'prosthesis_id' => ['required', 'uuid'],
                'component_id' => ['nullable', 'uuid'],
                'type' => ['required', 'string', 'max:255'],
                'activity' => ['nullable', 'string', 'max:255'],
                'intensity' => ['nullable', 'integer', 'between:1,10', 'prohibited_if:changes.incidents.*.type,mechanical_failure'],
                'description' => ['nullable', 'string', 'max:500'],
                'pain_point' => [
                    'nullable',
                    'array:x,y,view',
                    'required_array_keys:x,y,view',
                    'prohibited_if:changes.incidents.*.type,phantom_pain,mechanical_failure',
                ],
                'pain_point.x' => ['required_with:changes.incidents.*.pain_point', 'numeric', 'between:0,1'],
                'pain_point.y' => ['required_with:changes.incidents.*.pain_point', 'numeric', 'between:0,1'],
                'pain_point.view' => ['required_with:changes.incidents.*.pain_point', Rule::enum(SocketView::class)],
                'occurred_at' => ['required', self::MOMENT],
            ]),
            ...$this->records('attachments', [
                'kind' => ['required', Rule::enum(AttachmentKind::class)],
                'name' => ['required', 'string', 'max:120'],
                'extension' => ['nullable', 'string', 'regex:/^(\.[A-Za-z0-9]{1,12})?$/'],
                'category' => [
                    'nullable',
                    'required_if:changes.attachments.*.kind,file',
                    'prohibited_if:changes.attachments.*.kind,folder',
                    Rule::enum(AttachmentCategory::class),
                ],
                'mime_type' => ['nullable', 'string', 'max:255'],
                'size' => ['nullable', 'integer', 'min:0'],
                'prosthesis_id' => [
                    'nullable',
                    'uuid',
                    'required_with:changes.attachments.*.component_id,changes.attachments.*.incident_id',
                ],
                'component_id' => ['nullable', 'uuid', 'prohibits:changes.attachments.*.incident_id'],
                'incident_id' => ['nullable', 'uuid'],
                'parent_id' => ['nullable', 'uuid', 'different:changes.attachments.*.id'],
            ]),
            'changes.medical_profile' => ['nullable', 'array'],
            'changes.medical_profile.id' => [self::PROFILE_PRESENT, 'uuid'],
            'changes.medical_profile.k_level' => ['nullable', Rule::enum(KLevel::class)],
            'changes.medical_profile.created_at' => [self::PROFILE_PRESENT, self::MOMENT],
            'changes.medical_profile.updated_at' => [self::PROFILE_PRESENT, self::MOMENT],
            ...$this->records('conditions', [
                'medical_profile_id' => ['required', 'uuid'],
                'name' => ['required', 'string', 'max:100'],
            ]),
            ...$this->records('medications', [
                'medical_profile_id' => ['required', 'uuid'],
                'name' => ['required', 'string', 'max:100'],
                'usage' => ['required', 'string', 'max:160'],
            ]),
            ...$this->records('measurements', [
                'side' => ['required', Rule::enum(ProsthesisSide::class)],
                'limb_type' => ['required', Rule::enum(LimbType::class)],
                'measured_at' => ['required', self::MOMENT],
                'levels' => [
                    'bail',
                    'nullable',
                    'required_without:changes.measurements.*.deleted_at',
                    'list',
                    'max:5',
                    $this->distinctLevels(...),
                ],
                'levels.*' => ['array'],
                'levels.*.level' => ['required', 'integer', 'between:1,5'],
                'levels.*.distance_cm' => ['required', 'integer', 'between:1,100'],
                'levels.*.circumference_cm' => ['required', 'numeric', 'gt:0', 'max:300', 'decimal:0,2'],
            ], withCreatedAt: false),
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
                    ->sum(fn (string $key): int => is_array($changes[$key] ?? null) ? count($changes[$key]) : 0)
                    + (is_array($changes['medical_profile'] ?? null) ? 1 : 0);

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
     * The distinct rule would compare levels across all Measurements of the request, not within one.
     *
     * @param  list<mixed>  $levels
     */
    private function distinctLevels(string $attribute, array $levels, Closure $fail): void
    {
        foreach (['level', 'distance_cm'] as $field) {
            $values = array_column(array_filter($levels, is_array(...)), $field);

            if (count($values) !== count(array_unique($values))) {
                $fail("The {$attribute} must not repeat a {$field}.");
            }
        }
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
